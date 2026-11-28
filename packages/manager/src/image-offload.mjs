/** Optional, provider-independent image release after a durable description. */
export const IMAGE_OFFLOAD_TOOL = 'offload_described_images'

function enabled(config) {
  const option = config.offloadDescribedImages
  return (typeof option?.get === 'function' ? option.get() : option) === true
}

/** Current input occurrences; each index follows DSH's image/offload projection. */
function occurrences(session) {
  const found = []
  for (const seq of session.surface.nodes) {
    const event = session.eventAt(seq)
    if (event.type !== 'user/message' && event.type !== 'tool/result') continue
    let imageIndex = 0
    for (const block of session.deriveEventMessage(event).content) {
      if (block.type !== 'image') continue
      if (block.offloaded !== true) found.push({ seq, imageIndex, attachmentId: block.attachment.attachmentId })
      imageIndex += 1
    }
  }
  return found
}

export function canonicalImageId(value) {
  if (typeof value !== 'string' || !/^(?:sha256:)?[a-f0-9]{64}$/i.test(value.trim())) {
    throw new Error('Invalid image attachmentId: use the complete 64-character hexadecimal hash, optionally prefixed with "sha256:". Copy it from the image handle; a filename or abbreviated hash is not an attachmentId.')
  }
  return `sha256:${value.trim().replace(/^sha256:/i, '').toLowerCase()}`
}

function validateDescriptions(args) {
  if (!args || Object.keys(args).some(key => key !== 'images') || !Array.isArray(args.images) || args.images.length === 0 || args.images.length > 20) {
    throw new Error('Provide 1–20 images with an attachmentId and a useful description.')
  }
  const ids = new Set()
  return args.images.map(image => {
    if (!image || Object.keys(image).some(key => key !== 'attachmentId' && key !== 'description')) {
      throw new Error('Each image must contain only attachmentId and description.')
    }
    const attachmentId = canonicalImageId(image.attachmentId)
    if (typeof image.description !== 'string' || !image.description.trim() || image.description.length > 16000) {
      throw new Error(`Image ${attachmentId} needs a nonempty description of at most 16000 characters.`)
    }
    if (ids.has(attachmentId)) throw new Error('List each attachmentId once; bare and prefixed hashes identify the same image.')
    ids.add(attachmentId)
    return { attachmentId, description: image.description.trim() }
  })
}

/** Install a live option without changing the proxy or model process. */
export function installImageOffload(ctx, config, log = message => ctx.logger?.info?.(message)) {
  const pending = new WeakMap()
  let disposeTool
  let disposed = false
  const sync = () => {
    if (disposed) return
    if (!enabled(config)) {
      disposeTool?.()
      disposeTool = undefined
      return
    }
    if (disposeTool) return
    disposeTool = ctx.tools.register({
      name: IMAGE_OFFLOAD_TOOL,
      description: 'After inspecting an image, use this action to record its useful description and release its visual data from later requests. Do this promptly once its details are captured, including after recording frame findings to a file. Both the bare 64-character image hash and sha256: followed by that hash are accepted. Keep an image when further visual comparison is still needed. The file stays on disk and can be read again. In code mode, print the returned descriptions so they remain in the conversation.',
      parameters: {
        type: 'object', additionalProperties: false, required: ['images'], properties: {
          images: { type: 'array', items: {
            type: 'object', additionalProperties: false, required: ['attachmentId', 'description'], properties: {
              attachmentId: { type: 'string', description: 'The complete image attachment hash: 64 hexadecimal characters, with or without the sha256: prefix.' },
              description: { type: 'string', description: 'Useful details already observed, including findings needed to continue the task after the image is released.' },
            },
          } },
        },
      },
      output: {
        schema: { type: 'object', additionalProperties: false, required: ['descriptions'], properties: {
          descriptions: { type: 'string' },
        } },
        render: (_args, value) => [{ type: 'text', text: value.descriptions }],
      },
      presentCall: () => ({ card: 'generic', title: 'Describe and release images', kind: 'other' }),
      async execute(args, exec) {
        exec.signal.throwIfAborted()
        if (disposed) throw new Error('Image offload instance was disposed; retry with the current tool.')
        if (!enabled(config)) throw new Error('Image offload after description is disabled.')
        const agent = exec.agent
        if (!agent) throw new Error('This action requires a conversation.')
        const descriptions = validateDescriptions(args)
        const session = agent.session
        const callId = exec.rootCallId ?? exec.callId
        const assistant = [...session.surface.nodes].reverse().map(seq => session.eventAt(seq)).find(event => (
          event.type === 'assistant/message' && event.data.message.content.some(block => block.type === 'tool-call' && block.id === callId)
        ))
        if (!assistant) throw new Error('The describing tool call has not been recorded in this conversation.')
        const retained = occurrences(session)
        const selected = []
        for (const image of descriptions) {
          const matches = retained.filter(item => item.attachmentId === image.attachmentId && item.seq < assistant.seq)
          if (!matches.length) throw new Error(`Image ${image.attachmentId} is not a retained image seen by this request. Copy its full attachmentId from the image handle, or read the file again before describing it. No images in this batch were released.`)
          selected.push(...matches)
        }
        const text = descriptions.map(image => `Image ${image.attachmentId}\n${image.description}`).join('\n\n')
        const transactions = pending.get(agent) ?? []
        transactions.push({ callId, text, selected })
        pending.set(agent, transactions)
        return { descriptions: text }
      },
    })
    log('Described-image release enabled; descriptions must be recorded before visual data is omitted.')
  }
  ctx.effect(() => () => { disposed = true; disposeTool?.(); disposeTool = undefined }, 'local-model-manager: image tool cleanup')
  ctx.on('settings/document-updated', ns => { if (ns === 'local-model-manager') sync() })
  ctx.on('agent/pre-step', ({ agent, signal }, next) => {
    // A waterfall may have captured this callback before a long compaction.
    // After disposal, delegate without services, history edits or registration.
    if (disposed) return next()
    sync()
    const transactions = pending.get(agent)
    pending.delete(agent)
    if (enabled(config) && transactions?.length && !signal.aborted) {
      const session = agent.session
      const retained = occurrences(session)
      const targets = new Map()
      for (const transaction of transactions) {
        // Only a successful, durable model-visible result authorises omission.
        // Native calls always render the description; code calls must print it.
        const result = [...session.surface.nodes].reverse().map(seq => session.eventAt(seq)).find(event => (
          event.type === 'tool/result' && event.data.message.toolCallId === transaction.callId
        ))
        if (!result || result.data.message.isError === true
          || !result.data.message.content.some(block => block.type === 'text' && block.text.includes(transaction.text))) continue
        for (const item of transaction.selected) {
          if (!retained.some(current => current.seq === item.seq && current.imageIndex === item.imageIndex && current.attachmentId === item.attachmentId)) continue
          const indexes = targets.get(item.seq) ?? new Set()
          indexes.add(item.imageIndex)
          targets.set(item.seq, indexes)
        }
      }
      if (targets.size) session.append('image/offload', {
        targets: [...targets].map(([seq, indexes]) => ({ seq, imageIndexes: [...indexes].sort((a, b) => a - b) })),
      })
    }
    return next()
  })
  sync()
}
