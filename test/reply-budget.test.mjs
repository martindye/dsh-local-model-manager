import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createLlamaCppBackend } from '../backends/llama-cpp/src/index.mjs'
import { replyBudget } from '../src/reply-budget.mjs'
import { compactionPlan } from '../src/compaction-pressure.mjs'
import { dynamicOutputBody } from '../src/dynamic-output.mjs'

const settings = { enabled: true, reserve: 8192, ceiling: 65536, timeout: 1000, minimumReply: 4096 }

test('request allowance, model defaults and explicit ceiling share the same reply reservation', () => {
  assert.equal(replyBudget(4096, 65536, 20000), 20000)
  assert.equal(replyBudget(4096, 65536, undefined, 20000), 20000)
  assert.equal(replyBudget(4096, 65536, 30000, 20000), 30000)
  assert.equal(replyBudget(4096, 65536, 1000, 20000), 4096)
  assert.equal(replyBudget(4096, 12000, 20000), 12000)
  assert.equal(replyBudget(4096, 65536), 4096)
  for (const [floor, ceiling] of [[4096, 1024], [0, 65536], [NaN, 65536], [4096, Infinity]]) {
    assert.throws(() => replyBudget(floor, ceiling, 20000), /Invalid reply budget/)
  }
})

test('the recorded Qwen request cannot be forwarded with a 5062-token reasoning budget', async () => {
  const body = Buffer.from(JSON.stringify({ model: 'qwen', messages: [{ role: 'user', content: 'retained task history' }],
    max_tokens: 20000, chat_template_kwargs: { enable_thinking: true } }))
  let counts = 0
  await assert.rejects(dynamicOutputBody(body, settings, 128512, {}, undefined, () => {}, async () => {
    counts++; return 115258
  }, 20000), /reply budget 20000/)
  assert.equal(counts, 1)
  assert.equal(JSON.parse(body).max_tokens, 20000, 'no saved setting or request is mutated')
  const plan = compactionPlan(128512, replyBudget(4096, 65536, 20000), 8192, 12851)
  assert.equal(plan.thresholdTokens, 100320)
  assert.equal(Number(plan.thresholdPercent.toFixed(2)), 78.06)
})

test('across capacities and tool-result jumps, admitted requests keep their required reply and fit the context', async () => {
  let admitted = 0, rejected = 0
  for (const context of [75000, 128512, 225024]) for (const requested of [4096, 15000, 20000, 32768]) {
    const required = replyBudget(settings.minimumReply, settings.ceiling, requested)
    const boundary = context - required - settings.reserve
    const prompts = [...new Set([0, 5000, boundary - 1, boundary, boundary + 1,
      context - settings.reserve - 5062, context - 1, context + 20000])].filter(n => n >= 0)
    for (const prompt of prompts) {
      const body = Buffer.from(JSON.stringify({ model: 'fixture', messages: [], max_tokens: requested }))
      const operation = dynamicOutputBody(body, settings, context, {}, undefined, () => {}, async () => prompt, requested)
      if (prompt > boundary) {
        await assert.rejects(operation, /context window exceeded/); rejected++
      } else {
        const output = JSON.parse(await operation).max_tokens
        assert.ok(output >= required)
        assert.ok(output + prompt + settings.reserve <= context)
        admitted++
      }
    }
  }
  assert.ok(admitted >= 40 && rejected >= 35)
})

test('auxiliary budgets remain independent; aliases, missing caps and a lower explicit ceiling are respected', async () => {
  for (const cap of [64, 2048, 12851]) {
    const body = Buffer.from(JSON.stringify({ messages: [], max_tokens: cap }))
    assert.equal(await dynamicOutputBody(body, settings, 128512, {}, undefined, () => {},
      () => assert.fail('explicit auxiliary cap must not be repriced'), 20000), body)
  }
  for (const fields of [{ max_tokens: 20000 }, { max_completion_tokens: 20000 },
    { max_tokens: 20000, max_completion_tokens: 20000, n_predict: 20000 }, {}]) {
    const body = Buffer.from(JSON.stringify({ messages: [], ...fields }))
    await assert.rejects(dynamicOutputBody(body, settings, 128512, {}, undefined, () => {}, async () => 115258, 20000), /reply budget 20000/)
  }
  const body = Buffer.from('{"messages":[],"max_tokens":20000}')
  const result = await dynamicOutputBody(body, { ...settings, ceiling: 12000 }, 128512, {}, undefined, () => {}, async () => 108320, 20000)
  assert.equal(JSON.parse(result).max_tokens, 12000)
  await assert.rejects(dynamicOutputBody(body, { ...settings, ceiling: 1024 }, 128512, {}, undefined,
    () => {}, () => assert.fail('invalid preferences must fail before counting'), 20000), /Invalid reply budget/)
})

test('precise llama.cpp replies leave room for a tool call inside the total, including the narrowest admitted request', async t => {
  const driver = createLlamaCppBackend()
  t.after(() => driver.dispose())
  const apply = async (fields, prompt = 100320, prefs = settings, backend = driver) => {
    const payload = { messages: [], stream: true, max_tokens: 20000, ...fields }
    const result = await dynamicOutputBody(Buffer.from(JSON.stringify(payload)), prefs, 128512, {},
      undefined, () => {}, async () => prompt, 20000, backend)
    return JSON.parse(result)
  }
  for (const [prompt, total, answer] of [[100320, 20000, 4096], [72588, 47732, 4096], [30000, 65536, 4096]]) {
    const result = await apply({ chat_template_kwargs: { enable_thinking: true }, tools: [] }, prompt)
    assert.equal(result.max_tokens, total)
    assert.equal(result.reasoning_budget_tokens, total - answer)
    assert.equal(result.chat_template_kwargs.enable_thinking, true)
  }
  const small = await apply({}, 112320, { ...settings, ceiling: 8000 })
  assert.equal(small.max_tokens, 8000)
  assert.equal(small.reasoning_budget_tokens, 6000)
  for (const fields of [{ reasoning_budget_tokens: 0 }, { reasoning_budget_tokens: -1 },
    { thinking_budget_tokens: 700 }, { reasoning_control: true }, { reasoning_effort: 'none' },
    { chat_template_kwargs: { enable_thinking: false } }, { max_tokens: 64 }]) {
    const result = await apply(fields)
    assert.deepEqual(result, { messages: [], stream: true, max_tokens: 20000, ...fields })
  }
  assert.equal((await apply({}, 100320, settings, {})).reasoning_budget_tokens, undefined)
  assert.equal((await apply({}, 100320, { ...settings, minimumReply: null })).reasoning_budget_tokens, undefined)
})
