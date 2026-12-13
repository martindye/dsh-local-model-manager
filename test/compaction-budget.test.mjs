import assert from 'node:assert/strict'
import { test } from 'node:test'
import http from 'node:http'
import { once } from 'node:events'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createCompactionBudgetRegistry } from '../src/compaction-budget.mjs'
import { installCompactionReasoning } from '../src/compaction-reasoning.mjs'
import { createModelProxy } from './backend-fixture.mjs'

const messages = [{ role: 'user', content: [{ type: 'text', text: 'fixture summary instruction' }] }]
const base = { provider: 'fixture', model: 'fixture', purpose: 'compaction', reasoningEffort: 'low', maxTokens: 8192, messages, tools: [] }
const wire = cap => Buffer.from(JSON.stringify({ model: 'fixture', messages: [{ role: 'user', content: 'fixture summary instruction' }], max_tokens: cap, chat_template_kwargs: { enable_thinking: true } }))
const collect = async it => { const chunks = []; for await (const x of it) chunks.push(x); return chunks }

function fixture(config = {}, contextWindow = 225000) {
  let hook, dispose, resolutions = 0
  const budgets = createCompactionBudgetRegistry(), sent = []
  const ctx = {
    effect(fn) { dispose = fn() }, on(_event, fn) { hook = fn },
    llm: {
      async resolveModelInfo() { resolutions++; return { context: { contextWindow }, reasoning: { efforts: [{ id: 'off' }, { id: 'low' }] } } },
      stream(opts) { sent.push(opts); return hook(opts, async function* () { yield budgets.match(wire(opts.maxTokens)) }) },
    },
  }
  installCompactionReasoning(ctx, { compactionTenPercent: true, ...config }, () => {}, budgets)
  return { budgets, sent, run: opts => collect(hook(opts, async function* () { yield 'original' })), dispose: () => dispose(), resolutions: () => resolutions }
}

test('10% of each selected context replaces 8192 and preserves reasoning, route, inputs and cancellation', async () => {
  for (const [context, cap] of [[75000,7500],[225000,22500],[350000,35000]]) {
    const f = fixture({}, context), controller = new AbortController()
    const source = Object.freeze({ ...base, signal: controller.signal })
    assert.deepEqual(await f.run(source), [{ contextWindow: context, maxTokens: cap }])
    assert.deepEqual(f.sent, [{ ...source, maxTokens: cap }])
    assert.equal(f.sent[0].messages, source.messages)
    assert.equal(source.maxTokens, 8192)
    assert.equal(f.budgets.match(wire(cap)), null, 'reservation must be released after completion')
  }
})

test('OFF, ordinary/title requests and disposed hooks preserve original calls', async () => {
  const off = fixture({ compactionTenPercent: false })
  assert.deepEqual(await off.run(base), ['original'])
  const f = fixture()
  for (const purpose of [undefined, 'session-title']) assert.deepEqual(await f.run({ ...base, purpose }), ['original'])
  f.dispose(); assert.deepEqual(await f.run(base), ['original'])
  assert.equal(f.resolutions(), 0)
})

test('unknown context or unmappable tail preserves the summary cap; reasoning OFF remains independent', async () => {
  const unsupported = fixture()
  const invalid = fixture({}, NaN)
  assert.deepEqual(await invalid.run(base), ['original'])
  assert.deepEqual(await unsupported.run({ ...base, messages: [] }), ['original'])
  const f = fixture({ compactWithoutThinking: true })
  await f.run(base)
  assert.equal(f.sent[0].maxTokens, 22500)
  assert.equal(f.sent[0].reasoningEffort, 'off')
})

test('budget iterators captured before disposal never touch disposed services', async () => {
  let hook, dispose
  const ctx = { effect(fn) { dispose = fn() }, on(_event, fn) { hook = fn },
    get llm() { assert.fail('disposed context read') },
  }
  installCompactionReasoning(ctx, { compactionTenPercent: true }, () => {}, createCompactionBudgetRegistry())
  const iterator = hook(base, async function* () { yield 'original' })
  dispose()
  assert.deepEqual(await collect(iterator), ['original'])
})

test('failed dispatch releases its reservation and concurrent registrations remain independent', async () => {
  let hook
  const budgets = createCompactionBudgetRegistry()
  const ctx = { effect(fn) { fn() }, on(_event, fn) { hook = fn }, llm: {
    resolveModelInfo: async () => ({ context: { contextWindow: 225000 } }),
    stream: () => (async function* () { assert.ok(budgets.match(wire(22500))); throw new Error('cancelled fixture') })(),
  } }
  installCompactionReasoning(ctx, { compactionTenPercent: true }, () => {}, budgets)
  await assert.rejects(collect(hook(base, async function* () {})), /cancelled fixture/)
  assert.equal(budgets.match(wire(22500)), null)
  const a = budgets.register({ ...base, maxTokens: 22500 }, 225000)
  const b = budgets.register({ ...base, maxTokens: 22500 }, 225000)
  a(); assert.ok(budgets.match(wire(22500)))
  b(); assert.equal(budgets.match(wire(22500)), null)
})

test('registry requires an active purpose-bound reservation, exact model, cap and instruction', () => {
  const r = createCompactionBudgetRegistry()
  assert.equal(r.match(wire(22500)), null)
  const release = r.register({ ...base, maxTokens: 22500 }, 225000)
  assert.ok(r.match(wire(22500)))
  for (const delta of [{ model: 'other' }, { max_tokens: 8192 }, { messages: [{ role: 'user', content: 'ordinary work' }] }]) {
    assert.equal(r.match(Buffer.from(JSON.stringify({ ...JSON.parse(wire(22500)), ...delta }))), null)
  }
  release(); assert.equal(r.match(wire(22500)), null)
})

test('real proxy: compaction bypasses reserve/ceiling even when cap equals normal default; ordinary work does not', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'compaction-policy-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const settingsPath = join(dir, 'settings.yml')
  writeFileSync(settingsPath, '- models:\n  - id: fixture\n    contextWindow: 200000\n    maxTokens: 20000\n')
  let tokens = 180000, dynamic = true, counts = 0
  const generated = [], logs = []
  const backend = http.createServer(async (req, res) => {
    const chunks = []; for await (const chunk of req) chunks.push(chunk)
    generated.push(JSON.parse(Buffer.concat(chunks)))
    res.setHeader('content-type', 'application/json'); res.end('{}')
  })
  backend.listen(0, '127.0.0.1'); await once(backend, 'listening')
  t.after(() => { backend.closeAllConnections(); backend.close() })
  const proxy = createModelProxy({ settingsPath, proxyPort: 0, targetPort: backend.address().port, defaultContextSize: 200000, dynamicOutputTokens: { get: () => dynamic }, outputTokenReserve: 9000, outputTokenCeiling: 12345 }, {
    log: line => logs.push(line), countInputTokens: async () => { counts++; return tokens },
  })
  proxy.lifecycle.ensure = async () => ({ nCtx: 200000 })
  await proxy.listen(); t.after(() => proxy.close())
  const send = async body => {
    const res = await fetch(`http://127.0.0.1:${proxy.server.address().port}/v1/chat/completions`, { method: 'POST', body })
    return { status: res.status, text: await res.text() }
  }
  const release = proxy.compactionBudgets.register({ ...base, maxTokens: 20000 }, 200000)
  assert.equal((await send(wire(20000))).status, 200)
  assert.equal(generated[0].max_tokens, 20000)
  assert.equal(generated[0].chat_template_kwargs.enable_thinking, true)
  const ordinary = Buffer.from(JSON.stringify({ ...JSON.parse(wire(20000)), messages: [{ role: 'user', content: 'ordinary work' }] }))
  await send(ordinary); assert.equal(generated[1].max_tokens, 11000)
  tokens = 180001
  assert.equal((await send(wire(20000))).status, 200)
  assert.equal(generated[2].max_tokens, 19999, 'the ceiling fits the full counted summary prompt')
  tokens = 196000
  const overflow = await send(wire(20000))
  assert.equal(overflow.status, 400); assert.match(overflow.text, /context window exceeded/)
  assert.equal(generated.length, 3, 'a starved summary must not generate')
  tokens = 180000; dynamic = false
  await send(wire(20000)); assert.equal(generated[3].max_tokens, 20000)
  release(); dynamic = true
  await send(wire(20000)); assert.equal(generated[4].max_tokens, 11000, 'no stale exception after release')
  const summaryOnly = proxy.compactionBudgets.register({ ...base, maxTokens: 20000, reasoningEffort: 'off' }, 200000)
  await send(wire(20000))
  assert.equal(generated[5].chat_template_kwargs.enable_thinking, false)
  assert.equal(generated[5].response_format, undefined)
  summaryOnly()
  await send(ordinary)
  assert.equal(generated[6].chat_template_kwargs.enable_thinking, true)
  assert.equal(counts, 8)
  assert.ok(logs.some(x => x.includes('reserve=0 ceiling=exempt')))
})
