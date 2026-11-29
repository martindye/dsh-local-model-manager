import assert from 'node:assert/strict'
import { test } from 'node:test'
import { IMAGE_OFFLOAD_TOOL, installImageOffload, canonicalImageId } from '../src/image-offload.mjs'

const ID = `sha256:${'a'.repeat(64)}`
const SECOND = `sha256:${'b'.repeat(64)}`
const IMAGE = { type: 'image', attachment: { attachmentId: ID, mediaType: 'image/png', width: 10, height: 10, bytes: 100 } }

function fixture(on = true) {
  const events = new Map()
  const tools = new Map()
  const cleanup = []
  const rows = [{ seq: 0, type: 'user/message', data: { role: 'user', content: [IMAGE, { ...IMAGE, attachment: { ...IMAGE.attachment, attachmentId: SECOND } }] } },
    { seq: 1, type: 'assistant/message', data: { message: { role: 'assistant', content: [{ type: 'tool-call', id: 'call', name: IMAGE_OFFLOAD_TOOL, arguments: '{}' }] } } }]
  const appended = []
  const session = {
    surface: { nodes: [0, 1] }, eventAt: seq => rows[seq],
    deriveEventMessage: event => event.type === 'user/message' ? event.data : event.data.message,
    append(type, data) { appended.push({ type, data }) },
  }
  const agent = { session }
  const config = { offloadDescribedImages: { get: () => on } }
  const ctx = {
    tools: { register(tool) { tools.set(tool.name, tool); return () => tools.delete(tool.name) } },
    effect(fn) { cleanup.push(fn()) }, on(name, fn) { events.set(name, fn) },
  }
  installImageOffload(ctx, config)
  const controller = new AbortController()
  const signal = controller.signal
  const execute = args => tools.get(IMAGE_OFFLOAD_TOOL).execute(args, { agent, signal, callId: 'call', rootCallId: 'call' })
  const commit = (value, isError = false) => {
    rows.push({ seq: rows.length, type: 'tool/result', data: { message: { role: 'tool', toolCallId: 'call', isError, content: [{ type: 'text', text: value.descriptions }] } } })
    session.surface.nodes.push(rows.length - 1)
  }
  const step = () => events.get('agent/pre-step')({ agent, signal }, () => 'continued')
  return { tools, rows, session, appended, execute, commit, step, cleanup, abort: () => controller.abort(), set(onValue) { on = onValue; events.get('settings/document-updated')('local-model-manager') } }
}

test('OFF registers no tool, changes no history, and delegates the step unchanged', () => {
  const f = fixture(false)
  assert.equal(f.tools.size, 0)
  assert.equal(f.step(), 'continued')
  assert.deepEqual(f.appended, [])
})

test('only explicitly described images are released after their successful result is durable', async () => {
  const f = fixture()
  const value = await f.execute({ images: [{ attachmentId: ID, description: 'A red square.' }] })
  assert.deepEqual(f.appended, [])
  f.commit(value)
  f.step()
  assert.deepEqual(f.appended, [{ type: 'image/offload', data: { targets: [{ seq: 0, imageIndexes: [0] }] } }])
  f.step()
  assert.equal(f.appended.length, 1)
})

test('failed, cancelled or rewritten results never drop visual data', async () => {
  for (const mode of ['failed', 'missing', 'rewritten', 'aborted']) {
    const f = fixture()
    const value = await f.execute({ images: [{ attachmentId: ID, description: 'A red square.' }] })
    if (mode !== 'missing') f.commit(mode === 'rewritten' ? { descriptions: 'Removed by policy' } : value, mode === 'failed')
    if (mode === 'aborted') f.abort()
    f.step()
    assert.deepEqual(f.appended, [])
  }
})

test('unknown images and empty descriptions fail atomically', async () => {
  const f = fixture()
  await assert.rejects(f.execute({ images: [{ attachmentId: ID, description: 'ok' }, { attachmentId: `sha256:${'c'.repeat(64)}`, description: 'unknown' }] }), /not a retained image/)
  await assert.rejects(f.execute({ images: [{ attachmentId: ID, description: ' ' }] }), /nonempty/)
  f.step()
  assert.deepEqual(f.appended, [])
})

test('a newly read image from the same tool-call batch has not been inspected yet', async () => {
  const f = fixture()
  f.rows[0].data.content = []
  f.rows.push({ seq: 2, type: 'tool/result', data: { message: { role: 'tool', content: [IMAGE] } } })
  // Current surface order includes the read result after the describing assistant call.
  f.session.surface.nodes.push(2)
  await assert.rejects(f.execute({ images: [{ attachmentId: ID, description: 'not seen' }] }), /not a retained image/)
})

test('live disable unregisters the action and prevents a pending release; disposal unregisters', async () => {
  const f = fixture()
  const value = await f.execute({ images: [{ attachmentId: ID, description: 'A red square.' }] })
  f.commit(value)
  f.set(false)
  assert.equal(f.tools.size, 0)
  f.step()
  assert.deepEqual(f.appended, [])
  f.set(true)
  assert.equal(f.tools.size, 1)
  for (const dispose of f.cleanup) dispose()
  assert.equal(f.tools.size, 0)
})

test('a pre-step callback captured before compaction delegates after disposal without service access', async () => {
  const f = fixture()
  const value = await f.execute({ images: [{ attachmentId: ID, description: 'A red square.' }] })
  f.commit(value)
  // The dispatch retains a callback even though unregistration removes it
  // from future dispatches; Cordis can resume that older chain after await.
  for (const dispose of f.cleanup) dispose()
  assert.equal(f.step(), 'continued')
  assert.equal(f.tools.size, 0)
  assert.deepEqual(f.appended, [])
  f.set(true)
  assert.equal(f.tools.size, 0)
})

test('a tool body captured before reload refuses execution after disposal', async () => {
  const f = fixture()
  const tool = f.tools.get(IMAGE_OFFLOAD_TOOL)
  for (const dispose of f.cleanup) dispose()
  await assert.rejects(tool.execute({ images: [{ attachmentId: ID, description: 'A red square.' }] }, {
    signal: new AbortController().signal,
  }), /instance was disposed/)
  assert.deepEqual(f.appended, [])
})

test('the bare digest used by Qwen releases only its described image after a durable result', async () => {
  const f = fixture()
  const value = await f.execute({ images: [{ attachmentId: 'a'.repeat(64), description: 'The observed frame has a red square.' }] })
  assert.match(value.descriptions, new RegExp(ID))
  assert.deepEqual(f.appended, [])
  f.commit(value);f.step()
  assert.deepEqual(f.appended, [{ type: 'image/offload', data: { targets: [{ seq: 0, imageIndexes: [0] }] } }])
})

test('hash canonicalisation accepts case and surrounding whitespace without guessing an identity', async () => {
  assert.equal(canonicalImageId(` SHA256:${'A'.repeat(64)} `), ID)
  assert.equal(canonicalImageId('B'.repeat(64)), SECOND)
  for (const invalid of ['a'.repeat(63), 'a'.repeat(65), 'frame.png', `sha256:${'g'.repeat(64)}`, null]) {
    assert.throws(() => canonicalImageId(invalid), /complete 64-character hexadecimal hash/)
  }
  const f=fixture()
  await assert.rejects(f.execute({images:[{attachmentId:ID,description:'one'},{attachmentId:'a'.repeat(64),description:'duplicate'}]}), /same image/)
  assert.deepEqual(f.appended, [])
})
