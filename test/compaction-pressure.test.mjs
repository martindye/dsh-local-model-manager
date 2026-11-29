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
