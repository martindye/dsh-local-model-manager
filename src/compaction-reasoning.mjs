function enabled(config, key) {
  const setting = config[key]
  return (typeof setting?.get === 'function' ? setting.get() : setting) === true
}

/** Apply independent output-budget and reasoning policies to compaction only. */
export function installCompactionReasoning(ctx, config, log, budgets) {
  let disposed = false
  const forwarded = new WeakSet()
  ctx.effect(() => () => { disposed = true }, 'local-model-manager: compaction reasoning cleanup')
  ctx.on('llm/stream', (options, next) => {
    if (disposed || options.purpose !== 'compaction' || forwarded.has(options)) return next()
    const tenPercent = enabled(config, 'compactionTenPercent')
    const withoutThinking = enabled(config, 'compactWithoutThinking') && options.reasoningEffort !== 'off'
    if (!tenPercent && !withoutThinking) return next()
    return (async function* () {
      if (disposed) { yield* next(); return }
      const info = await ctx.llm.resolveModelInfo(options.provider, options.model, options.signal)
      // A previously captured waterfall may resume after this plugin reloads.
      if (disposed) { yield* next(); return }
      const rewrite = { ...options }
      if (withoutThinking && !info.reasoning?.efforts.some(effort => effort.id === 'off')) {
        log(`compaction reasoning unchanged: ${options.provider}/${options.model} does not advertise an off effort`)
      } else if (withoutThinking) {
        rewrite.reasoningEffort = 'off'
        log(`compaction reasoning off: ${options.provider}/${options.model}; output cap ${options.maxTokens ?? '(default)'}`)
      }
      let release
      if (tenPercent) {
        const context = info.context?.contextWindow
        if (Number.isSafeInteger(context) && context >= 10) {
          rewrite.maxTokens = Math.floor(context / 10)
          release = budgets?.register(rewrite, context)
          if (!release) {
            rewrite.maxTokens = options.maxTokens
            log('compaction 10% fallback: no wire-request correlation available; preserving summary cap')
          } else log(`compaction 10%: ${options.provider}/${options.model}; context=${context} output=${rewrite.maxTokens}; normal reserve and ceiling exempt; reasoning=${rewrite.reasoningEffort ?? 'inherited'}`)
        } else log('compaction 10% fallback: model context is unavailable; preserving summary cap')
      }
      if (rewrite.maxTokens === options.maxTokens && rewrite.reasoningEffort === options.reasoningEffort) {
        if (!release) { yield* next(); return }
      }
      // Compaction owns a standalone, non-loop call. Re-enter with a detached
      // config; keep its route, inputs, purpose and cancellation unchanged.
      forwarded.add(rewrite)
      try { yield* ctx.llm.stream(rewrite) } finally { release?.() }
    })()
  })
}
