import assert from 'node:assert/strict'
import { test } from 'node:test'
import { installCompactionReasoning } from '../src/compaction-reasoning.mjs'

const collect = async stream => { const chunks = []; for await (const chunk of stream) chunks.push(chunk); return chunks }
function fixture(on = true, offSupported = true) {
  let hook, dispose, resolutions = 0
  const sent = []
  const next = async function* () { yield 'unchanged' }
  const ctx = {
    effect(fn) { dispose = fn() }, on(_name, fn) { hook = fn },
    llm: {
      async resolveModelInfo() { resolutions++; return { reasoning: { efforts: offSupported ? [{ id: 'off' }, { id: 'low' }] : [{ id: 'low' }] } } },
      stream(options) { sent.push(options); return hook(options, async function* () { yield 'rewritten' }) },
    },
  }
  installCompactionReasoning(ctx, { compactWithoutThinking: { get: () => on } }, () => {})
  return { run: options => collect(hook(options, next)), sent, dispose: () => dispose(), resolutions: () => resolutions, set: value => { on = value } }
}
const options = { provider: 'fixture', model: 'fixture', purpose: 'compaction', maxTokens: 8192, messages: [], tools: [] }

test('OFF and ordinary requests delegate without resolving or changing model controls', async () => {
  const f = fixture(false)
  assert.deepEqual(await f.run(options), ['unchanged'])
  f.set(true)
  assert.deepEqual(await f.run({ ...options, purpose: undefined }), ['unchanged'])
  assert.equal(f.resolutions(), 0)
  assert.equal(f.sent.length, 0)
})

test('compaction selects OFF without changing the caller, budget, route or message objects', async () => {
  const f = fixture()
  assert.deepEqual(await f.run(Object.freeze(options)), ['rewritten'])
  assert.deepEqual(f.sent, [{ ...options, reasoningEffort: 'off' }])
  assert.equal(f.sent[0].messages, options.messages)
  assert.equal(options.reasoningEffort, undefined)
  assert.equal(f.resolutions(), 1)
})

test('unsupported OFF, already-OFF and disposed callbacks never rewrite or recurse', async () => {
  const f = fixture(true, false)
  assert.deepEqual(await f.run(options), ['unchanged'])
  assert.equal(f.sent.length, 0)
  const current = fixture()
  assert.deepEqual(await current.run({ ...options, reasoningEffort: 'off' }), ['unchanged'])
  current.dispose()
  assert.deepEqual(await current.run(options), ['unchanged'])
  assert.equal(current.resolutions(), 0)
})

test('disposal while capability resolution waits releases the original continuation', async () => {
  let hook, dispose, resolved
  const wait = new Promise(resolve => { resolved = resolve })
  const ctx = { effect(fn) { dispose = fn() }, on(_name, fn) { hook = fn }, llm: {
    resolveModelInfo: () => wait,
    stream: () => assert.fail('disposed callback dispatched'),
  } }
  installCompactionReasoning(ctx, { compactWithoutThinking: true }, () => {})
  const pending = collect(hook(options, async function* () { yield 'original' }))
  dispose(); resolved({ reasoning: { efforts: [{ id: 'off' }] } })
  assert.deepEqual(await pending, ['original'])
})

test('an iterator created before disposal can start afterwards without touching the old service', async () => {
  let hook, dispose
  const ctx = { effect(fn) { dispose = fn() }, on(_name, fn) { hook = fn },
    get llm() { assert.fail('disposed iterator accessed a service') },
  }
  installCompactionReasoning(ctx, { compactWithoutThinking: true }, () => {})
  const iterator = hook(options, async function* () { yield 'original' })
  dispose()
  assert.deepEqual(await collect(iterator), ['original'])
})
