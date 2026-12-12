import { DEFAULTS, readConfig } from './config.mjs'
import { createImageRoutes } from './image-accounting.mjs'
import { replyBudget } from './reply-budget.mjs'

/** One shared reserve for pressure planning and native request admission. */
export function compactionPlan(contextWindow, replyTokens, reserveTokens, summaryTokens = 0) {
  if (![contextWindow, replyTokens, reserveTokens, summaryTokens].every(Number.isSafeInteger)
    || contextWindow < 1 || replyTokens < 1 || reserveTokens < 0 || summaryTokens < 0
    || Math.max(replyTokens + reserveTokens, summaryTokens) >= contextWindow) {
    throw new Error('Compaction reply budget and safety reserve must fit inside the live context window')
  }
  const headroomTokens = Math.max(replyTokens + reserveTokens, summaryTokens)
  const thresholdTokens = contextWindow - headroomTokens
  return { contextWindow, replyTokens, reserveTokens, summaryTokens, headroomTokens, thresholdTokens, thresholdPercent: 100 * thresholdTokens / contextWindow }
}

/** Delay legacy fixed-headroom pressure until the configured useful reply no longer fits.
 * The original engine still owns pruning, retention, transactions and overflow recovery.
 */
export function installCompactionPressure(ctx, config, log = () => {}, budgets, dependencies = {}) {
  const wrappers = new Map()
  const routeFor = dependencies.routeFor || createImageRoutes(readConfig({ ...DEFAULTS, ...config }))
  let disposed = false
  ctx.on('agent/pre-step', async ({ agent }, next) => {
    if (disposed) return next()
    const settings = readConfig({ ...DEFAULTS, ...config })
    if (!settings.preciseCompactionBudget || !settings.dynamicOutputTokens) return next()
    // Presets can isolate compaction in a child group. The agent's parent
    // context cannot resolve that service, although its scoped listener runs.
    const services = new Set([agent.ctx?.get?.('compaction')])
    for (const runtime of ctx.registry?.values?.() || []) {
      for (const fiber of runtime.fibers || []) services.add(fiber.ctx?.get?.('compaction'))
    }
    for (const service of services) {
      const engine = service?.[Symbol.for('cordis.original')] || service
      if (!engine || wrappers.has(engine) || typeof engine.compactIfNeeded !== 'function') continue
      const original = engine.compactIfNeeded
      const descriptor = Object.getOwnPropertyDescriptor(engine, 'compactIfNeeded')
      const wrapped = async function (owner, trigger, signal) {
        const settings = readConfig({ ...DEFAULTS, ...config })
        const target = owner.session.requestHeader()?.config
        if (disposed || trigger !== 'pressure' || !settings.preciseCompactionBudget || !settings.dynamicOutputTokens
          || !target || !routeFor(target.provider, target.model)) return original.call(this, owner, trigger, signal)
        if (dependencies.getBackend && typeof (await dependencies.getBackend(settings)).countInputTokens !== 'function') {
          return original.call(this, owner, trigger, signal)
        }
        const info = await ctx.llm.resolveModelInfo(target.provider, target.model, signal)
        signal?.throwIfAborted()
        if (disposed || !info.context?.contextWindow) return original.call(this, owner, trigger, signal)
        const summaryTokens = settings.compactionTenPercent ? Math.floor(info.context.contextWindow / 10) : 0
        const replyTokens = replyBudget(settings.compactionReplyTokens, settings.outputTokenCeiling,
          target.maxTokens, info.defaultMaxTokens)
        const plan = compactionPlan(info.context.contextWindow, replyTokens, settings.outputTokenReserve, summaryTokens)
        const meter = owner.ctx?.get?.('tokenMeter')
        if (!meter) return original.call(this, owner, trigger, signal)
        const promptTokens = meter.measure(owner.session).totalTokens
        budgets?.setPlan?.(target.provider, target.model, { ...plan, promptTokens })
        if (promptTokens < plan.thresholdTokens) return null
        log(`Compaction pressure: ${target.provider}/${target.model}; prompt=${promptTokens} trigger=${plan.thresholdTokens} (${plan.thresholdPercent.toFixed(2)}%); reply=${plan.replyTokens} reserve=${plan.reserveTokens} summary=${plan.summaryTokens} context=${plan.contextWindow}`)
        return original.call(this, owner, trigger, signal)
      }
      engine.compactIfNeeded = wrapped
      wrappers.set(engine, { original, descriptor, wrapped })
    }
    return next()
  }, { prepend: true })
  ctx.effect(() => () => {
    disposed = true
    for (const [engine, entry] of wrappers) if (engine.compactIfNeeded === entry.wrapped) {
      if (entry.descriptor) Object.defineProperty(engine, 'compactIfNeeded', entry.descriptor)
      else delete engine.compactIfNeeded
    }
    wrappers.clear()
  }, 'model-manager: compaction pressure cleanup')
}
