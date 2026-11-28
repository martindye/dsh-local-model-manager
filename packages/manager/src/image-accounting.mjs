import { readFileSync, statSync } from 'node:fs'
import { parse } from 'yaml'
import { readConfig } from './config.mjs'
import { modelRequest } from './models.mjs'

const value = (config, key) => typeof config[key]?.get === 'function' ? config[key].get() : config[key]
const enabled = config => value(config, 'imageAwareRetention') === true

/** Read only explicitly configured pi-ai routes pointing at this manager.
 * Expression tags stay opaque; credentials and expressions are never evaluated.
 */
export function createImageRoutes(config) {
  let stamp, routes = new Map()
  return (provider, model) => {
    try {
      const info = statSync(config.settingsPath), next = `${info.mtimeMs}:${info.size}`
      if (next !== stamp) {
        const document = parse(readFileSync(config.settingsPath, 'utf8'), { logLevel: 'silent', maxAliasCount: 100,
          customTags: [{ tag: 'tag:yaml.org,2002:js', resolve: source => ({ expression: source }) }] })
        const found = new Map(), seen = new Set()
        const visit = node => {
          if (!node || typeof node !== 'object' || seen.has(node)) return
          seen.add(node)
          if (node.providers && typeof node.providers === 'object') for (const [id, profile] of Object.entries(node.providers)) {
            if (!profile || typeof profile.baseURL !== 'string' || !Array.isArray(profile.models)) continue
            let url
            try { url = new URL(profile.baseURL) } catch { continue }
            const host = config.proxyHost ?? '127.0.0.1'
            const aliases = new Set([host, ...(host === '127.0.0.1' || host === 'localhost' ? ['127.0.0.1', 'localhost'] : [])])
            if (!['http:','https:'].includes(url.protocol) || !aliases.has(url.hostname) || Number(url.port || 80) !== (config.proxyPort ?? 8081)
              || !['/v1', '/v1/'].includes(url.pathname)) continue
            const maxPixels = profile.requestImagePixelBudget ?? 2048 * 2048
            const maxBytes = profile.requestImageMaxBytes ?? 1024 * 1024
            if (![maxPixels, maxBytes].every(n => Number.isSafeInteger(n) && n > 0)) continue
            found.set(id, { models: new Set(profile.models.map(m => m.id)), maxPixels, maxBytes })
          }
          for (const child of Object.values(node)) visit(child)
        }
        visit(document); routes = found; stamp = next
      }
      const route = routes.get(provider)
      return route?.models.has(model) ? route : undefined
    } catch { return undefined }
  }
}

export function imageTarget(ref, policy) {
  const scale = Math.min(1, Math.sqrt(policy.maxPixels / (ref.width * ref.height)))
  if (scale === 1) return { width: ref.width, height: ref.height, maxBytes: policy.maxBytes }
  // Match DSH attachment requestImageDimensions: round the short edge, then
  // round inward if necessary to respect the exact total-pixel cap.
  const landscape = ref.width >= ref.height
  const long = landscape ? ref.width : ref.height, short = landscape ? ref.height : ref.width
  let edge = Math.max(1, Math.floor(long * scale)), other = Math.max(1, Math.round(edge * short / long))
  while (edge * other > policy.maxPixels && edge > 1) { edge--; other = Math.max(1, Math.round(edge * short / long)) }
  return { width: landscape ? edge : other, height: landscape ? other : edge, maxBytes: policy.maxBytes }
}

function occurrences(session) {
  const found = new Map()
  for (const seq of session.surface.nodes) {
    const message = session.deriveEventMessage(session.eventAt(seq))
    for (const block of message?.content ?? []) if (block.type === 'image' && block.offloaded !== true) {
      found.set(block.attachment.attachmentId, block.attachment)
    }
  }
  return [...found.values()]
}

// The text remains an estimate, as it is for every other surface block. Native
// token counts supply the much larger visual component; no pixels are changed.
function imageText(ref, dimensions, offloaded) {
  const identity = ref.name === undefined ? ref.attachmentId : `${JSON.stringify(ref.name)} (${ref.attachmentId})`
  return offloaded
    ? `[image omitted to fit request image limits; ${identity}. The original image remains available on disk.]`
    : `Image ${identity}; request preview ${dimensions.width}x${dimensions.height}px. It may be resized or re-encoded; source dimensions, format, and byte size may differ.`
}

/** Optional bridge into the existing, synchronous provider-image pricing seam.
 * Prime asynchronously before compaction; priceImages itself performs no I/O.
 * Wrapping only this instance leaves DSH sources and other providers unchanged.
 */
export function installImageAccounting(ctx, config, log = () => {}, dependencies = {}) {
  // Cordis returns fresh traced proxies for services and methods. Use its
  // public original-object symbol for identity/descriptor restoration, while
  // pricing() still forwards the active caller's `this` to the original method.
  const service = ctx.llm
  const llm = service?.[Symbol.for('cordis.original')] ?? service
  if (typeof llm?.imageRequestPricing !== 'function') { log('Image accounting unavailable: this DSH version has no image-pricing seam'); return }
  const original = llm.imageRequestPricing
  const own = Object.getOwnPropertyDescriptor(llm, 'imageRequestPricing')
  const routeFor = dependencies.routeFor ?? createImageRoutes(config)

  const caches = new Map()
  let disposed = false
  const routeKey = (provider, model, policy) => JSON.stringify([provider, model, policy.maxPixels, policy.maxBytes])

  const pricing = function(provider, model) {
    const declared = original.call(this, provider, model)
    if (disposed || !enabled(config) || declared !== undefined) return declared
    const policy = routeFor(provider, model)
    const cache = policy && caches.get(routeKey(provider, model, policy))
    if (!cache?.ready) return declared
    return {
      priceImages(images) {
        // Old provider anchors can include an image compacted before this
        // plugin was loaded. A labelled fallback prevents pricing it as free;
        // current retained images are all measured in prepare() below.
        const fallback = cache.maxVisual
        return images.map(block => {
          const entry = cache.images.get(block.attachment.attachmentId)
          const dimensions = entry?.dimensions ?? imageTarget(block.attachment, policy)
          return { visualTokens: block.offloaded === true ? 0 : entry?.tokens ?? fallback,
            text: imageText(block.attachment, dimensions, block.offloaded === true) }
        })
      },
    }
  }

  async function prepare(agent, signal) {
    if (disposed || !enabled(config)) return null
    const header = agent.session.requestHeader?.()?.config
    const provider = header?.provider ?? agent.options?.provider, model = header?.model ?? agent.options?.model
    if (!provider || !model || original.call(llm, provider, model) !== undefined) return null
    const policy = routeFor(provider, model)
    if (!policy) return null
    const refs = occurrences(agent.session)
    if (!refs.length) return null
    signal?.throwIfAborted()
    const runtime=readConfig(config)
    const selected = modelRequest(runtime, model)
    const driver = await dependencies.getBackend?.(runtime)
    const count = dependencies.count ?? driver?.countInputTokens
    if (!count) return null
    const target = { host: runtime.targetHost ?? '127.0.0.1', port: runtime.targetPort ?? 8080, protocol: runtime.targetProtocol,
      headers: runtime.targetApiKey ? { authorization: `Bearer ${runtime.targetApiKey}` } : {} }
    const timeout = value(config, 'tokenCountTimeoutMs') ?? 10000
    const identity = dependencies.props ? JSON.stringify(await dependencies.props(signal))
      : await driver.identity(runtime, signal ? AbortSignal.any([signal, AbortSignal.timeout(timeout)]) : AbortSignal.timeout(timeout))
    if (disposed || !enabled(config)) return null
    signal?.throwIfAborted()
    const key = routeKey(provider, model, policy)
    let cache = caches.get(key)
    if (!cache || cache.identity !== identity) {
      cache = { identity, images: new Map(), maxVisual: 0, ready: false, baseline: undefined }
      caches.set(key, cache)
      while (caches.size > 8) caches.delete(caches.keys().next().value)
    }
    const wireModel = selected.servedModel || model
    if (refs.some(ref => !cache.images.has(ref.attachmentId))) cache.ready = false
    const payload = content => Buffer.from(JSON.stringify({ model: wireModel, messages: [{ role: 'user', content }],
      max_tokens: 1 }))
    const text = { type: 'text', text: 'Image token accounting.' }
    const countBody = async body => {
      const png = value(config, 'pngImageCompatibility') === true
      const bytes = png && driver?.prepareBody ? await driver.prepareBody(body, signal, runtime, () => {}) : body
      return count(bytes, target, timeout, signal)
    }
    if (cache.baseline === undefined) cache.baseline = await countBody(payload([text]))
    let measured = 0
    for (const ref of refs) {
      signal?.throwIfAborted()
      if (disposed || !enabled(config)) return null
      if (cache.images.has(ref.attachmentId)) continue
      const dimensions = imageTarget(ref, policy)
      const image = await ctx.attachments.readImageRequest(ref, dimensions, signal)
      signal?.throwIfAborted()
      if (disposed || !enabled(config)) return null
      const url = `data:${image.mediaType};base64,${Buffer.from(image.data).toString('base64')}`
      const total = await countBody(payload([text, { type: 'image_url', image_url: { url } }]))
      signal?.throwIfAborted()
      if (disposed || !enabled(config)) return null
      const tokens = total - cache.baseline
      if (!Number.isSafeInteger(tokens) || tokens < 1) throw new Error('Image token counter did not account for visual input')
      cache.images.set(ref.attachmentId, { tokens, dimensions: { width: image.width, height: image.height } })
      cache.maxVisual = Math.max(cache.maxVisual, tokens); measured++
    }
    cache.ready = true
    // Keep anchor prices and all current images; bound old, unreachable entries.
    const current = new Set(refs.map(ref => ref.attachmentId))
    for (const id of cache.images.keys()) if (cache.images.size > Math.max(512, current.size) && !current.has(id)) cache.images.delete(id)
    const result = { provider, model, retainedImages: refs.length, measured, minVisual: Math.min(...refs.map(ref => cache.images.get(ref.attachmentId).tokens)),
      maxVisual: cache.maxVisual, measuredVisual: refs.reduce((n, ref) => n + cache.images.get(ref.attachmentId).tokens, 0) }
    if (measured) log(`Image-aware retention: ${provider}/${model}; ${refs.length} retained images, ${measured} newly counted, visual tokens=${result.measuredVisual}; no inference`)
    return result
  }

  // Explicitly prepend: priming must precede automatic compaction even when
  // this plugin is hot-reloaded after the compaction listener was registered.
  llm.imageRequestPricing = pricing
  ctx.on('agent/pre-step', async ({ agent, signal }, next) => {
    if (disposed || !enabled(config)) return next()
    try { await prepare(agent, signal) }
    catch (error) { if (signal?.aborted) throw error; log(`Image accounting fallback: ${error.message}; no visual data removed`) }
    return next()
  }, { prepend: true })
  ctx.on('local-model-manager/prepare-images', async request => {
    request.result = await prepare(request.agent, request.signal)
  })
  ctx.effect(() => () => {
    disposed = true; caches.clear()
    if (llm.imageRequestPricing === pricing) {
      if (own) Object.defineProperty(llm, 'imageRequestPricing', own)
      else delete llm.imageRequestPricing
    }
  }, 'local-model-manager: image accounting cleanup')
  return { prepare }
}
