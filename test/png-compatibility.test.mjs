import assert from 'node:assert/strict'
import { test } from 'node:test'
import http from 'node:http'
import { once } from 'node:events'
import sharp from 'sharp'
import { createPngCompatibility, pngCompatibilityEnabled } from '../backends/llama-cpp/src/png-compatibility.mjs'
import { createModelProxy } from './backend-fixture.mjs'

const limit = 50 * 1024 * 1024
const uri = (bytes, mime = 'image/webp') => `data:${mime};base64,${bytes.toString('base64')}`
const imagePart = url => ({ type: 'image_url', image_url: { url, detail: 'high' } })
const body = bytes => Buffer.from(JSON.stringify({ model: 'fixture', messages: [{ role: 'user', content: [{ type: 'text', text: 'Inspect this screenshot' }, imagePart(uri(bytes))] }], max_tokens: 20000, tools: [{ type: 'function', function: { name: 'fixture', parameters: {} } }] }))
const imageUrl = b => JSON.parse(b).messages[0].content[1].image_url.url
const convert = (c, b, signal, max = limit) => c.body(b, signal, max, () => {})
async function fixture(colour = '#c06030a0') {
  return sharp({ create: { width: 12, height: 7, channels: 4, background: colour } }).webp({ lossless: true }).toBuffer()
}

test('static WebP becomes real PNG with identical decoded dimensions, pixels and alpha', async () => {
  const input = await fixture(), source = body(input)
  const result = await convert(createPngCompatibility(), source)
  const url = imageUrl(result); assert.ok(url.startsWith('data:image/png;base64,'))
  const png = Buffer.from(url.split(',')[1], 'base64')
  const before = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const after = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  assert.equal((await sharp(png).metadata()).format, 'png')
  assert.deepEqual(after, before)
  const original = JSON.parse(source), rewritten = JSON.parse(result)
  rewritten.messages[0].content[1].image_url.url = original.messages[0].content[1].image_url.url
  assert.deepEqual(rewritten, original)
  assert.equal(imageUrl(source), uri(input), 'input bytes must remain unchanged')
})

test('non-WebP images, remote URLs, tools and unchanged requests are preserved without decoding', async () => {
  const c = createPngCompatibility({ decode: () => assert.fail('unexpected decode') })
  for (const source of [Buffer.from(' {"messages":[]} '), Buffer.from('{'), Buffer.from(JSON.stringify({ messages: [{ role: 'tool', content: [imagePart('https://example.invalid/image.webp'), imagePart('data:image/png;base64,iVBORw0KGgo=')] }], tools: [{ text: 'data:image/webp;base64,ignored' }] }))]) {
    assert.equal(await convert(c, source), source)
  }
})

test('magic bytes recognise mislabelled WebP; malformed and animated WebP fail clearly', async () => {
  const a = await fixture(), c = createPngCompatibility()
  const mislabelled = Buffer.from(body(a).toString().replace('image/webp;', 'image/jpeg;'))
  assert.ok(imageUrl(await convert(c, mislabelled)).startsWith('data:image/png;'))
  for (const url of ['data:image/webp;base64,!!!=', 'data:image/webp;base64,aGVsbG8=']) {
    const source = Buffer.from(JSON.stringify({ messages: [{ role: 'user', content: [imagePart(url)] }] }))
    await assert.rejects(convert(c, source), /invalid WebP base64|not a WebP image/)
  }
  const p = await sharp({ create: { width: 2, height: 2, channels: 3, background: 'red' } }).png().toBuffer()
  const q = await sharp({ create: { width: 2, height: 2, channels: 3, background: 'green' } }).png().toBuffer()
  const animation = await sharp([p, q], { join: { animated: true } }).webp({ loop: 0, delay: [50, 50] }).toBuffer()
  await assert.rejects(convert(c, body(animation)), /static WebP/)
})

test('conversion cache is bounded, deduplicates simultaneous work and respects cancellation', async () => {
  const a = await fixture(), b = await fixture('blue'), png = await sharp(a).png().toBuffer()
  let calls = 0, release
  const wait = new Promise(r => { release = r })
  const c = createPngCompatibility({ cacheBytes: png.length, decode: async () => { calls++; await wait; return png } })
  const controller = new AbortController()
  const first = convert(c, body(a), controller.signal), second = convert(c, body(a))
  controller.abort(); release()
  await assert.rejects(first, /abort/i); await second
  assert.equal(calls, 1)
  await convert(c, body(a)); assert.equal(calls, 1)
  await convert(c, body(b)); await convert(c, body(a)); assert.equal(calls, 3)
  await assert.rejects(convert(c, body(a), undefined, 1), /converted request exceeds/)
})

test('live option is captured as a boolean independently of other model controls', () => {
  let on = false
  const config = { pngImageCompatibility: { get: () => on } }
  const captured = pngCompatibilityEnabled(config); on = true
  assert.equal(captured, false); assert.equal(pngCompatibilityEnabled(config), true)
})

test('real HTTP proxy sends the same PNG to counting and generation, including compaction and direct counts', async t => {
  const input = await fixture(), source = body(input), counted = [], generated = []
  const backend = http.createServer(async (req, res) => {
    const chunks = []; for await (const chunk of req) chunks.push(chunk)
    const data = Buffer.concat(chunks)
    res.setHeader('content-type', 'application/json')
    if (req.url.endsWith('/input_tokens')) { counted.push(data); res.end('{"input_tokens":4000}') }
    else { generated.push(data); res.end('{}') }
  })
  backend.listen(0, '127.0.0.1'); await once(backend, 'listening')
  t.after(() => { backend.closeAllConnections(); backend.close() })
  let on = true, dynamic = true
  const proxy = createModelProxy({ proxyPort: 0, targetPort: backend.address().port, settingsPath: '', defaultContextSize: 225000, dynamicOutputTokens: { get: () => dynamic }, pngImageCompatibility: { get: () => on } }, { log: () => {} })
  proxy.lifecycle.ensure = async () => ({ nCtx: 225024 })
  await proxy.listen(); t.after(() => proxy.close())
  const send = async (payload, path = '/v1/chat/completions') => {
    const r = await fetch(`http://127.0.0.1:${proxy.server.address().port}${path}`, { method: 'POST', body: payload })
    assert.equal(r.status, 200, await r.text())
  }
  await send(source)
  assert.equal(imageUrl(counted[0]), imageUrl(generated[0]))
  assert.ok(imageUrl(generated[0]).startsWith('data:image/png;'))
  assert.equal(JSON.parse(generated[0]).max_tokens, 65536)
  const summary = { ...JSON.parse(source), max_tokens: 22500 }
  summary.messages.push({ role: 'user', content: 'summarise fixture' })
  const release = proxy.compactionBudgets.register({ model: 'fixture', maxTokens: 22500, messages: summary.messages }, 225000)
  await send(JSON.stringify(summary)); release()
  assert.equal(imageUrl(counted[1]), imageUrl(generated[1]))
  assert.equal(JSON.parse(generated[1]).max_tokens, 22500)
  await send(source, '/v1/chat/completions/input_tokens')
  assert.equal(counted.length, 3); assert.equal(generated.length, 2)
  assert.ok(imageUrl(counted[2]).startsWith('data:image/png;'))
  on = false; dynamic = false
  await send(source)
  assert.ok(generated[2].equals(source), 'OFF must forward original bytes with no conversion/count')
  assert.equal(counted.length, 3)
})
