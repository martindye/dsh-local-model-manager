import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compactionPlan, installCompactionPressure } from '../src/compaction-pressure.mjs'

test('the trigger shares one reserve and useful reply budget across actual context sizes', () => {
  const small = compactionPlan(128512, 4096, 8192)
  assert.equal(small.thresholdTokens, 116224)
  assert.equal(Number(small.thresholdPercent.toFixed(2)), 90.44)
  assert.equal(compactionPlan(75000, 4096, 8192).thresholdTokens, 62712)
  assert.equal(compactionPlan(225024, 4096, 8192).thresholdTokens, 212736)
  assert.throws(() => compactionPlan(8192, 4096, 8192), /fit inside/)
})

test('pressure leaves room for the summary as well as ordinary replies without adding reserves twice', () => {
  const plan = compactionPlan(128512, 4096, 8192, 12851)
  assert.equal(plan.headroomTokens, 12851)
  assert.equal(plan.thresholdTokens, 115661)
  assert.equal(Number(plan.thresholdPercent.toFixed(2)), 90)
  assert.equal(compactionPlan(225024, 4096, 8192, 22502).thresholdTokens, 202522)
  assert.equal(compactionPlan(75000, 4096, 8192, 7500).thresholdTokens, 62712)
})

test('74% pressure waits; the planned boundary delegates once; overflow and disposal keep core recovery', async () => {
  let hook, dispose, tokens = 94724, calls = 0
  const engine = { compactIfNeeded: async () => { calls++; return { compacted: true } } }
  const original = engine.compactIfNeeded
  const meter = { measure: () => ({ totalTokens: tokens }) }
  const agent = { session: { requestHeader: () => ({ config: { provider: 'local', model: 'vision' } }) },
    ctx: { get: key => key === 'compaction' ? engine : meter } }
  const plans = []
  installCompactionPressure({
    llm: { resolveModelInfo: async () => ({ context: { contextWindow: 128512 } }) },
    on: (_name, callback) => { hook = callback }, effect: callback => { dispose = callback() },
  }, { preciseCompactionBudget: true, dynamicOutputTokens: true }, () => {},
  { setPlan: (_provider, _model, plan) => plans.push(plan) }, { routeFor: () => true })
  await hook({ agent }, async () => undefined)
  assert.equal(await engine.compactIfNeeded(agent, 'pressure', new AbortController().signal), null)
  assert.equal(calls, 0)
  assert.equal(plans.at(-1).thresholdTokens, 116224)
  tokens = 116224
  assert.deepEqual(await engine.compactIfNeeded(agent, 'pressure'), { compacted: true })
  tokens = 1
  await engine.compactIfNeeded(agent, 'context-overflow')
  assert.equal(calls, 2)
  dispose()
  assert.equal(engine.compactIfNeeded, original)
})


test('the enabled 10% policy reaches core pressure before the old reply-only boundary', async () => {
  let hook, calls = 0
  const engine = { compactIfNeeded: async () => { calls++; return { compacted: true } } }
  const agent = { session: { requestHeader: () => ({ config: { provider: 'local', model: 'qwen' } }) },
    ctx: { get: key => key === 'compaction' ? engine : { measure: () => ({ totalTokens: 115800 }) } } }
  const plans = []
  installCompactionPressure({ llm: { resolveModelInfo: async () => ({ context: { contextWindow: 128512 } }) },
    on: (_name, callback) => { hook = callback }, effect: callback => callback(),
  }, { preciseCompactionBudget: true, dynamicOutputTokens: true, compactionTenPercent: true }, () => {},
    { setPlan: (_provider, _model, plan) => plans.push(plan) }, { routeFor: () => true })
  await hook({ agent }, async () => undefined)
  await engine.compactIfNeeded(agent, 'pressure')
  assert.equal(calls, 1)
  assert.equal(plans[0].thresholdTokens, 115661)
})


test('scoped pressure and native admission reserve the request or model reply allowance, bounded by the ceiling', async () => {
  for (const [requested, modelDefault, ceiling, expected] of [
    [20000, 20000, 65536, 20000], [undefined, 20000, 65536, 20000],
    [30000, 20000, 65536, 30000], [20000, 20000, 12000, 12000],
  ]) {
    let hook, calls = 0
    const engine = { compactIfNeeded: async () => { calls++; return { compacted: true } } }
    const plans = []
    const agent = { session: { requestHeader: () => ({ config: { provider: 'local', model: 'qwen', maxTokens: requested } }) },
      ctx: { get: key => key === 'compaction' ? engine : { measure: () => ({ totalTokens: 115258 }) } } }
    installCompactionPressure({ llm: { resolveModelInfo: async () => ({ context: { contextWindow: 128512 }, defaultMaxTokens: modelDefault }) },
      on: (_name, callback) => { hook = callback }, effect: callback => callback(),
    }, { preciseCompactionBudget: true, dynamicOutputTokens: true, compactionTenPercent: true, outputTokenCeiling: ceiling },
    () => {}, { setPlan: (_provider, _model, plan) => plans.push(plan) }, { routeFor: () => true })
    await hook({ agent }, async () => undefined)
    await engine.compactIfNeeded(agent, 'pressure')
    assert.equal(calls, 1)
    assert.equal(plans[0].replyTokens, expected)
    assert.equal(plans[0].thresholdTokens, 128512 - Math.max(expected + 8192, 12851))
  }
})
