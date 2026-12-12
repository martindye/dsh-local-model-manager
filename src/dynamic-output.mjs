import { replyBudget } from './reply-budget.mjs'
function value(config, key) {
  const setting = config[key]
  return typeof setting?.get === 'function' ? setting.get() : setting
}

/** Freeze live output preferences once, before a request waits for readiness. */
export function outputPreferences(config) {
  return {
    enabled: value(config, 'dynamicOutputTokens') === true,
    reserve: value(config, 'outputTokenReserve'),
    ceiling: value(config, 'outputTokenCeiling'),
    timeout: value(config, 'tokenCountTimeoutMs'),
    minimumReply: value(config, 'preciseCompactionBudget') === true ? value(config, 'compactionReplyTokens') : null,
  }
}

/** Override only the completion allowance; OFF preserves the original body. */
export async function dynamicOutputBody(body, preferences, contextSize, target, signal, log, count, configuredOutputLimit = null, driver) {
  if (!preferences.enabled) return body
  if (typeof count !== 'function') { log('dynamic output fallback: selected backend has no token counter; keeping configured output limit'); return body }
  const { reserve, ceiling, timeout } = preferences
  if (![reserve, ceiling, timeout].every(Number.isSafeInteger) || reserve < 0 || ceiling < 1 || timeout < 1) {
    throw new Error('Invalid dynamic output-token preferences')
  }
  let payload
  try { payload = JSON.parse(body.toString('utf8')) } catch (error) { return body }
  if (!payload || !Array.isArray(payload.messages)) return body
  const original = payload.max_completion_tokens ?? payload.max_tokens
  // Title generation and compaction deliberately request their own small caps.
  // When profile metadata is available, only override the model default.
  if (configuredOutputLimit !== null && original !== undefined && original !== configuredOutputLimit) return body
  const minimumReply = preferences.minimumReply == null ? null
    : replyBudget(preferences.minimumReply, ceiling, original, payload.n_predict, configuredOutputLimit)
  if (!Number.isSafeInteger(contextSize) || contextSize <= 0) {
    log('dynamic output fallback: backend context is unavailable; keeping configured output limit')
    return body
  }
  let promptTokens
  try {
    promptTokens = await count(body, target, timeout, signal)
  } catch (error) {
    if (signal?.aborted) throw error
    log(`dynamic output fallback: ${error.message}; keeping configured output limit`)
    return body
  }
  signal?.throwIfAborted()
  const allowance = Math.min(ceiling, contextSize - promptTokens - reserve)
  if (minimumReply !== null && allowance < minimumReply) {
    throw new Error(`context window exceeded: prompt ${promptTokens} plus reply budget ${minimumReply} and safety reserve ${reserve} exceeds ${contextSize} tokens; compact before inference instead of shrinking the reply`)
  }
  if (allowance < 1) {
    throw new Error(`context window exceeded: prompt ${promptTokens} plus safety reserve ${reserve} leaves no output room in ${contextSize} tokens`)
  }
  // Set both if a caller supplied both aliases, avoiding precedence ambiguity.
  if (Object.hasOwn(payload, 'max_completion_tokens')) payload.max_completion_tokens = allowance
  if (Object.hasOwn(payload, 'max_tokens') || !Object.hasOwn(payload, 'max_completion_tokens')) payload.max_tokens = allowance
  if (Object.hasOwn(payload, 'n_predict')) payload.n_predict = allowance
  // Leave room for an answer or a tool call *inside* the admitted output.
  // This must not reduce the total allowance or move the compaction boundary.
  const answerTokens = minimumReply === null ? 0 : Math.min(preferences.minimumReply, Math.floor(allowance / 4))
  const limited = answerTokens > 0 && driver?.setReasoningBudget?.(payload, allowance - answerTokens)
  const details = limited ? ` reasoning_budget=${allowance - answerTokens} answer_reserve=${answerTokens}` : ''
  log(`dynamic output: prompt=${promptTokens} context=${contextSize} reserve=${reserve} ceiling=${ceiling} configured=${original ?? '(unset)'} effective=${allowance}${details}`)
  return Buffer.from(JSON.stringify(payload))
}
