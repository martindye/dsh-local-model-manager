import { countInputTokens } from '../backends/llama-cpp/src/count.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import http from 'node:http'
import { once } from 'node:events'
import { dynamicOutputBody, outputPreferences } from '../src/dynamic-output.mjs'
import { createModelProxy } from './backend-fixture.mjs'

const prefs = { enabled: true, reserve: 8192, ceiling: 65536, timeout: 1000 }
const body = Buffer.from(JSON.stringify({ model: 'fixture', messages: [{ role: 'user', content: 'hello' }], max_tokens: 20000 }))
const apply = (p = prefs, tokens = 126000, context = 225000, input = body) => dynamicOutputBody(input, p, context, {}, undefined, () => {}, async () => tokens)

test('OFF preserves exact request bytes and does not count tokens', async () => {
  const original = Buffer.from(' { "messages":[], "max_tokens":20000 } ')
  assert.equal(await dynamicOutputBody(original, { enabled: false }, null, {}, undefined, () => {}, () => assert.fail('count called')), original)
})

test('allowance expands beyond the saved cap, shrinks near capacity, and respects its ceiling', async () => {
  assert.equal(JSON.parse(await apply()).max_tokens, 65536)
  assert.equal(JSON.parse(await apply(prefs, 205000)).max_tokens, 11808)
  assert.equal(JSON.parse(await apply({ ...prefs, reserve: 0 }, 224999)).max_tokens, 1)
  assert.equal(JSON.parse(body).max_tokens, 20000)
  await assert.rejects(apply(prefs, 220000), /context window exceeded/)
})

test('both cap spellings and n_predict stay consistent; all other payload fields survive', async () => {
  for (const fields of [{ max_completion_tokens: 20000 }, { max_tokens: 20000, max_completion_tokens: 123, n_predict: -1 }, {}]) {
    const source = { messages: [], tools: [{ name: 'inspect' }], stream: true, temperature: 0.7, ...fields }
    const result = JSON.parse(await apply(prefs, 126000, 225000, Buffer.from(JSON.stringify(source))))
    for (const key of ['max_tokens', 'max_completion_tokens', 'n_predict']) if (key in result) assert.equal(result[key], 65536)
    const strip = p => Object.fromEntries(Object.entries(p).filter(([key]) => !['max_tokens', 'max_completion_tokens', 'n_predict'].includes(key)))
    assert.deepEqual(strip(result), strip(source))
  }
})

test('precise admission preserves the saved reply allowance at the exact capacity boundary', async () => {
  const precise = { ...prefs, minimumReply: 4096 }
  assert.equal(JSON.parse(await apply(precise, 100320, 128512)).max_tokens, 20000)
  await assert.rejects(apply(precise, 100321, 128512), /context window exceeded/)
  await assert.rejects(apply(precise, 115258, 128512), /reply budget 20000/)
})

test('unsupported counting and unknown backend capacity preserve the configured limit', async () => {
  const logs = []
  const fail = () => { throw new Error('unsupported') }
  assert.equal(await dynamicOutputBody(body, prefs, 225000, {}, undefined, line => logs.push(line), fail), body)
  assert.equal(await dynamicOutputBody(body, prefs, null, {}, undefined, line => logs.push(line), () => assert.fail('unknown capacity counted')), body)
  assert.equal(logs.length, 2)
  assert.ok(logs.every(line => line.includes('fallback')))
})

test('cancellation is never converted into a fallback generation', async () => {
  const controller = new AbortController()
  await assert.rejects(dynamicOutputBody(body, prefs, 225000, {}, controller.signal, () => {}, async () => {
    controller.abort(); throw new Error('cancelled')
  }), /cancelled/)
})

test('live preferences are detached for each request', () => {
  let enabled = true
  const config = { dynamicOutputTokens: { get: () => enabled }, outputTokenReserve: { get: () => 8192 }, outputTokenCeiling: 65536, tokenCountTimeoutMs: 1000 }
  const captured = outputPreferences(config)
  enabled = false
  assert.equal(captured.enabled, true)
  assert.equal(outputPreferences(config).enabled, false)
})

test('explicit auxiliary caps survive when the configured model default is known', async () => {
  const auxiliary = Buffer.from(JSON.stringify({ messages: [], max_tokens: 64 }))
  assert.equal(await dynamicOutputBody(auxiliary, prefs, 225000, {}, undefined, () => {}, () => assert.fail('auxiliary counted'), 20000), auxiliary)
  const adjusted = await dynamicOutputBody(body, prefs, 225000, {}, undefined, () => {}, async () => 126000, 20000)
  assert.equal(JSON.parse(adjusted).max_tokens, 65536)
})

test('real proxy counts the full image/tool payload, uses actual backend capacity, and switches live', async t => {
  let on = false
  let counted = 0
  const generated = []
  const backend = http.createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const payload = JSON.parse(Buffer.concat(chunks).toString())
    res.setHeader('content-type', 'application/json')
    if (req.url.endsWith('/input_tokens')) {
      counted++
      assert.equal(req.headers.authorization, 'Bearer fixture-key')
      assert.deepEqual(payload.messages, imageBody.messages)
      assert.deepEqual(payload.tools, imageBody.tools)
      res.end(JSON.stringify({ input_tokens: 126000 }))
    } else { generated.push(payload); res.end('{}') }
  })
  backend.listen(0, '127.0.0.1'); await once(backend, 'listening')
  const proxy = createModelProxy({ proxyPort: 0, targetPort: backend.address().port, targetApiKey: 'fixture-key', manageServer: false, logPath: '',
    dynamicOutputTokens: { get: () => on }, outputTokenReserve: 8192, outputTokenCeiling: 65536,
  }, { log: () => {}, probe: async () => ({ running: true, nCtx: 150000, modelIds: [] }) })
  t.after(async () => { await proxy.close(); backend.closeAllConnections(); await new Promise(resolve => backend.close(resolve)) })
  await proxy.listen()
  const url = `http://127.0.0.1:${proxy.server.address().port}/v1/chat/completions`
  const imageBody = { ...JSON.parse(body), tools: [{ type: 'function', function: { name: 'inspect', parameters: { type: 'object' } } }], messages: [{ role: 'user', content: [{ type: 'text', text: 'describe' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,fixture' } }] }] }
  const send = () => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(imageBody) }).then(r => r.text())
  await send(); assert.equal(counted, 0); assert.equal(generated[0].max_tokens, 20000)
  on = true
  await send(); assert.equal(counted, 1); assert.equal(generated[1].max_tokens, 15808)
  on = false
  await send(); assert.equal(counted, 1); assert.equal(generated[2].max_tokens, 20000)
})

test('count HTTP failures, malformed replies, deadlines and aborts reject without inference', async t => {
  const server = http.createServer(async (req, res) => {
    for await (const chunk of req) { /* consume fixture body */ }
    if (mode === 'hang') return
    if (mode === 'http') res.statusCode = 404
    res.end(mode === 'bad' ? '{' : JSON.stringify({ input_tokens: -1 }))
  })
  let mode = 'http'
  server.listen(0, '127.0.0.1'); await once(server, 'listening')
  t.after(() => { server.closeAllConnections(); server.close() })
  const target = { host: '127.0.0.1', port: server.address().port }
  for (mode of ['http', 'bad', 'negative', 'hang']) await assert.rejects(countInputTokens(body, target, 40))
  const controller = new AbortController(); controller.abort()
  await assert.rejects(countInputTokens(body, target, 40, controller.signal))
})
