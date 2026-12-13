import { createHash } from 'node:crypto'

function key(model, cap, messages, auxiliary = false) {
  const last = messages?.at(-1)
  if (last?.role !== 'user') return null
  const content = last.content
  const text = typeof content === 'string' ? content
    : Array.isArray(content) && (content.length === 1 || auxiliary) && content[0]?.type === 'text' ? content[0].text : null
  if (typeof text !== 'string' || !text.length || (auxiliary && !text.startsWith('[DSH image checkpoint '))) return null
  return JSON.stringify([model, cap, createHash('sha256').update(text).digest('hex')])
}

/** Correlate active, purpose-marked LLM calls with their adapter's wire request.
 * No instructions or credentials are stored; an unregistered request cannot
 * gain an exception just by choosing the same token cap or summary wording.
 */
export function createCompactionBudgetRegistry() {
  const active = new Map()
  const plans = new Map()
  return {
    setPlan(provider, model, plan) { plans.set(`${provider}/${model}`, { provider, model, ...plan }) },
    status() {
      const entries = [...active.values()].flatMap(values => [...values])
      const entry = entries.find(value => value.kind === 'image-description') || entries.at(-1)
      return { stage: entry ? entry.kind === 'image-description' ? 'image-description' : 'summary' : null,
        maxTokens: entry?.maxTokens ?? null, plans: [...plans.values()].map(value => ({ ...value })) }
    },
    register(options, contextWindow) {
      const id = key(options.model, options.maxTokens, options.messages)
      if (!id) return null
      const entry = { contextWindow, maxTokens: options.maxTokens,
        ...(options.reasoningEffort === 'off' ? { withoutThinking: true } : {}) }
      const entries = active.get(id) ?? new Set()
      entries.add(entry); active.set(id, entries)
      return () => { entries.delete(entry); if (!entries.size) active.delete(id) }
    },
    protect(options, contextWindow) {
      const id=key(options.model,options.maxTokens,options.messages,true)
      if(!id)return null
      const content = options.messages.at(-1).content
      const imageCount = Array.isArray(content) ? content.filter(block => block.type === 'image').length : 0
      const entry = { kind: 'image-description', contextWindow, maxTokens: options.maxTokens,
        imageCount, withoutThinking: options.reasoningEffort === 'off' }
      const entries=active.get(id)??new Set();entries.add(entry);active.set(id,entries)
      return ()=>{entries.delete(entry);if(!entries.size)active.delete(id)}
    },
    match(body) {
      let payload
      try { payload = JSON.parse(body.toString('utf8')) } catch { return null }
      const id = key(payload.model, payload.max_completion_tokens ?? payload.max_tokens, payload.messages)
      const aux=key(payload.model,payload.max_completion_tokens??payload.max_tokens,payload.messages,true)
      return (id&&active.get(id)?.values().next().value)||(aux&&active.get(aux)?.values().next().value)||null
    },
  }
}
