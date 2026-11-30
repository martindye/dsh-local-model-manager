/** Fit a summary's output ceiling to the counted request without dropping history.
 * Keep a useful minimum so recovery cannot replace history with a starved summary.
 */
export function fitCompactionOutput(body, capacity, promptTokens, requested, minimum = 4096) {
  if (![capacity, promptTokens, requested, minimum].every(Number.isSafeInteger)
    || capacity < 1 || promptTokens < 0 || requested < 1 || minimum < 1) {
    throw new Error('Invalid counted compaction budget')
  }
  const maxTokens = Math.min(requested, capacity - promptTokens)
  const floor = Math.min(requested, minimum)
  if (maxTokens < floor) {
    throw new Error(`context window exceeded: compaction prompt ${promptTokens} leaves ${capacity - promptTokens} output tokens in ${capacity}; needs at least ${floor} for a useful summary`)
  }
  if (maxTokens === requested) return { body, maxTokens }
  const payload = JSON.parse(body.toString('utf8'))
  if (Object.hasOwn(payload, 'max_completion_tokens')) payload.max_completion_tokens = maxTokens
  if (Object.hasOwn(payload, 'max_tokens') || !Object.hasOwn(payload, 'max_completion_tokens')) payload.max_tokens = maxTokens
  if (Object.hasOwn(payload, 'n_predict')) payload.n_predict = maxTokens
  return { body: Buffer.from(JSON.stringify(payload)), maxTokens }
}
