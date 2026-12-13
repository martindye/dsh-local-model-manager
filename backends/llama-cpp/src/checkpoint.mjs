/** Only invoked for a request matched to a live DSH checkpoint registration. */
export function prepareCheckpoint(body, entry) {
  if (entry.kind !== 'image-description' && !entry.withoutThinking) return body
  const payload = JSON.parse(body.toString('utf8'))
  if (entry.kind === 'image-description') {
    const count = entry.imageCount
    if (!Number.isSafeInteger(count) || count < 1) throw new Error('Missing checkpoint image count')
    const schema = {
      type: 'object', additionalProperties: false, required: ['images'],
      properties: { images: {
        type: 'array', minItems: count, maxItems: count,
        items: {
          type: 'object', additionalProperties: false, required: ['index', 'description'],
          properties: {
            index: count === 1 ? { type: 'integer', const: 1 } : { type: 'integer', minimum: 1, maximum: count },
            description: { type: 'string', minLength: 1 },
          },
        },
      } },
    }
    payload.response_format = { type: 'json_schema', json_schema: { name: 'image_descriptions', strict: true, schema } }
  }
  if (entry.withoutThinking) {
    payload.chat_template_kwargs = { ...payload.chat_template_kwargs, enable_thinking: false }
    // The template setting is authoritative on Qwen. Do not inherit a conflicting effort.
    delete payload.reasoning_effort
  }
  return Buffer.from(JSON.stringify(payload))
}
