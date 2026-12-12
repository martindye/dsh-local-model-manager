import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { test as nodeTest } from 'node:test'
import { installAutomaticImages, retainedImages } from '../src/automatic-images.mjs'
import { installCompactionReasoning } from '../src/compaction-reasoning.mjs'
import { createCompactionBudgetRegistry } from '../src/compaction-budget.mjs'
import { installCompactionPressure } from '../src/compaction-pressure.mjs'
import http from 'node:http'
import { once } from 'node:events'
import { createModelProxy } from './backend-fixture.mjs'

// Import the built harness without changing its files or starting an application.
const harness = process.env.DSH_HARNESS_ROOT || fileURLToPath(new URL('../../deepseek-harness/', import.meta.url))
const hasHarness = existsSync(resolve(harness, 'packages/compaction/compaction-basic/lib/index.js'))
if (process.env.DSH_HARNESS_ROOT && !hasHarness) throw new Error('DSH_HARNESS_ROOT must point to a built DSH checkout')
const test = (name, run) => nodeTest(name, {
  skip: !hasHarness && 'Built DSH checkout unavailable; set DSH_HARNESS_ROOT to run integration tests',
}, run)
const requireHarness = createRequire(resolve(harness, 'packages/compaction/compaction-basic/package.json'))
const load = name => hasHarness ? import(pathToFileURL(requireHarness.resolve(name))) : {}
const [
  { Context }, { default: LlmRuntime, LlmAdapter, createUserMessage, createMessage },
  { default: BasicCompactionEngine }, { default: SessionStore, SessionId },
  { default: SessionProjectionRegistry }, { default: TokenMeter },
  { imageOffloadProjection },
] = await Promise.all([
  load('@deepseek-ai/cordis'), load('@deepseek-ai/dsh-llm'),
  load('@deepseek-ai/dsh-compaction-basic'), load('@deepseek-ai/dsh-session'),
  load('@deepseek-ai/dsh-session-projection'), load('@deepseek-ai/dsh-token-meter'),
  load('@deepseek-ai/dsh-compaction-image-offload/projection'),
])

async function fixture(t, { imageCount = 6, behaviour = {}, config = {}, tenPercent = false, isolated = false,
  contextWindow = 6000, maxTokens, automatic = false } = {}) {
  const ctx = new Context()
  t.after(() => ctx.fiber.dispose())
  new LlmRuntime(ctx)
  new SessionStore(ctx)
  new SessionProjectionRegistry(ctx)
  new TokenMeter(ctx)
  ctx.sessions.registerMessageProjection(imageOffloadProjection)
  const calls = [], logs = []
  let session, imageFiber, descriptionCount = 0, summaryCount = 0
  const budgets = createCompactionBudgetRegistry()
  const settings = {
    automaticImageDescriptions: true, imageReleaseTiming: 'compaction',
    imageDescriptionBatchSize: 4, ...config,
  }

  class ScriptedVisionAdapter extends LlmAdapter {
    async resolveModel(provider, model) {
      return { provider, id: model, name: model, inputModalities: ['text', 'image'], context: { contextWindow },
        ...maxTokens === undefined ? {} : { defaultMaxTokens: maxTokens },
        reasoning: { efforts: [{ id: 'off', name: 'Off' }, { id: 'low', name: 'Low' }] } }
    }
    async * stream(options) {
      options.signal?.throwIfAborted()
      calls.push(options)
      const lastText = options.messages.at(-1)?.content[0]?.text || ''
      let text
      if (lastText.startsWith('[DSH image checkpoint ')) {
        descriptionCount++
        const indexes = [...lastText.matchAll(/(\d+) = sha256:[a-f0-9]{64}/g)].map(match => Number(match[1]))
        assert.ok(indexes.length)
        text = JSON.stringify({ images: indexes.map(index => ({ index, description: `Observed frame ${index}: a red object is visible beside a blue wall.` })) })
        const response = await behaviour.description?.({ session, options, descriptionCount, settings, controller, disposePlugin: () => imageFiber.dispose() })
        text = response?.text ?? text
      } else {
        summaryCount++
        const response = await behaviour.summary?.({ session, options, summaryCount })
        text = response?.text ?? 'Checkpoint: continue the requested frame analysis; preserve the saved visual observations.'
      }
      yield { type: 'block-start', index: 0, blockType: 'text' }
      yield { type: 'block-end', index: 0, block: { type: 'text', text } }
      yield { type: 'finish', reason: { kind: 'stop' } }
    }
  }
  ctx.llm.registerAdapter(['fixture'], new ScriptedVisionAdapter())
  let compact
  const makeEngine = child => { compact = new BasicCompactionEngine(child, {
    auto: automatic, thresholdRatio: 0.5, headroomTokens: 0, maxTokens: 1000,
    retainTokens: 500, compactionRetries: 0,
  }) }
  if (isolated) await ctx.isolate('compaction').plugin(makeEngine)
  else makeEngine(ctx)
  const controller = new AbortController()
  session = ctx.sessions.create(SessionId('image-compaction-fixture'))
  for (let turn = 1; turn <= 6; turn++) {
    session.append('turn/start', { turn })
    const images = Array.from({ length: imageCount }, (_, index) => ({
      type: 'image', attachment: {
        attachmentId: `sha256:${index.toString(16).padStart(64, '0')}`,
        mediaType: 'image/png', width: 100, height: 100, bytes: 100,
      },
    }))
    session.append('user/message', createUserMessage({
      source: { kind: 'user' }, content: [
        { type: 'text', text: 'Retain these frame findings and continue the requested analysis. '.repeat(30) },
        ...turn === 6 ? images : [],
      ],
    }), { surfaceOp: 'append' })
    session.append('step/start', { turn, step: 1 })
    if (turn === 1) session.append('request/header', {
      reason: 'initial', header: { config: { provider: 'fixture', model: 'vision', ...maxTokens === undefined ? {} : { maxTokens } } },
    })
    session.append('assistant/message', {
      turn, step: 1, stream: [], message: createMessage({
        role: 'assistant', source: { kind: 'model', provider: 'fixture', model: 'vision' },
        content: [{ type: 'text', text: 'Recorded task findings and relevant implementation details. '.repeat(30) }],
      }),
    }, { surfaceOp: 'append' })
    session.append('step/end', { turn, step: 1 })
    session.append('turn/end', { turn, reason: { kind: 'completed' } })
  }
  session.append('turn/start', { turn: 7 })
  const agent = { ctx, session, options: { provider: 'fixture', model: 'vision' } }
  if (tenPercent) installCompactionReasoning(ctx, { compactionTenPercent: true }, message => logs.push(message), budgets)
  imageFiber = await ctx.plugin(child => {
    installAutomaticImages(child, settings, message => logs.push(message), budgets)
  })
  await ctx.waterfall('agent/pre-step', { agent, signal: controller.signal }, async () => undefined)
  return {
    ctx, session, agent, compact, controller, calls, logs, budgets,
    run: (trigger = 'pressure') => compact.compactIfNeeded(agent, trigger, controller.signal),
    get descriptionCount() { return descriptionCount },
    get summaryCount() { return summaryCount },
  }
}

nodeTest('live Qwen: two visual checkpoints release in order and one real summary completes', {
  skip: !process.env.DSH_LIVE_IMAGE && 'Set DSH_LIVE_IMAGE after deliberately starting an idle local server',
}, async t => {
  const image = 'data:image/png;base64,' + readFileSync(process.env.DSH_LIVE_IMAGE).toString('base64')
  const timings = []
  const generate = async ({ options }) => {
    const start = Date.now()
    const description = options.messages.at(-1)?.content[0]?.text?.startsWith('[DSH image checkpoint ')
    if (description) assert.equal(options.reasoningEffort, 'off')
    const messages = options.messages.map(message => ({ role: message.role, content: message.content.flatMap(block =>
      block.type === 'text' ? [{ type: 'text', text: block.text }]
        : block.type === 'image' && !block.offloaded ? [{ type: 'image_url', image_url: { url: image } }] : []) }))
    if (options.system) messages.unshift({ role: 'system', content: options.system })
    const response = await fetch('http://127.0.0.1:8081/v1/chat/completions', {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal: options.signal,
      body: JSON.stringify({ model: 'qwen3.8-27B-Q6-small', messages, max_tokens: options.maxTokens,
        stream: false, temperature: 0, chat_template_kwargs: { enable_thinking: false } }),
    })
    assert.equal(response.status, 200)
    const result = await response.json()
    assert.equal(result.choices[0].finish_reason, 'stop')
    timings.push({ stage: description ? 'image-description' : 'summary', ms: Date.now() - start,
      promptTokens: result.usage.prompt_tokens, outputTokens: result.usage.completion_tokens })
    return { text: result.choices[0].message.content }
  }
  const f = await fixture(t, { imageCount: 2, config: { imageDescriptionBatchSize: 1 }, behaviour: {
    description: async payload => {
      assert.equal(retainedImages(payload.session).length, 3 - payload.descriptionCount)
      return generate(payload)
    }, summary: generate,
  } })
  assert.ok(await f.run())
  assert.equal(f.descriptionCount, 2)
  assert.equal(f.summaryCount, 1)
  assert.equal(retainedImages(f.session).length, 0)
  const ends = f.session.snapshotEvents().filter(e => e.type === 'compaction/end')
  assert.equal(ends.length, 1)
  assert.equal(ends[0].data.error, undefined)
  t.diagnostic(JSON.stringify(timings))
})

test('each successful single-image checkpoint is offloaded before the next image is described', async t => {
  let starts = 0
  const f = await fixture(t, { imageCount: 6, config: { imageDescriptionBatchSize: 1 }, behaviour: {
    description: ({ session }) => {
      assert.equal(retainedImages(session).length, 6 - starts++)
      const events = session.snapshotEvents()
      assert.equal(events.filter(e => e.type === 'image/offload').length, starts - 1)
    },
  } })
  assert.ok(await f.run())
  assert.equal(f.descriptionCount, 6)
  assert.equal(f.summaryCount, 1)
  assert.equal(retainedImages(f.session).length, 0)
  assert.equal(f.session.snapshotEvents().filter(e => e.type === 'compaction/start').length, 1)
})

test('precise pressure mounts on the real scoped core service and bypasses old early pressure', async t => {
  const f = await fixture(t, { imageCount: 0, isolated: true })
  assert.equal(f.ctx.get('compaction'), undefined, 'preset isolates compaction below the agent context')
  await f.ctx.plugin(child => installCompactionPressure(child, {
    preciseCompactionBudget: true, dynamicOutputTokens: true, compactionReplyTokens: 512, outputTokenReserve: 256,
  }, () => {}, f.budgets, { routeFor: () => true }))
  await f.ctx.waterfall('agent/pre-step', { agent: f.agent, signal: f.controller.signal }, async () => undefined)
  const originalMeter = f.ctx.tokenMeter.measure.bind(f.ctx.tokenMeter)
  f.ctx.tokenMeter.measure = (...args) => ({ ...originalMeter(...args), totalTokens: 4500 })
  assert.equal(await f.run(), null)
  assert.equal(f.summaryCount, 0)
  assert.equal(f.budgets.status().plans[0].thresholdTokens, 5232)
  f.ctx.tokenMeter.measure = originalMeter
})

test('manual compaction also refreshes its selected span before producing one summary', async t => {
  const f = await fixture(t, { imageCount: 2 })
  f.session.append('turn/end', { turn: 7, reason: { kind: 'completed' } })
  // Isolate the compaction transaction; there is no running loop in this fixture.
  f.agent.runMaintenance = operation => operation(new AbortController().signal)
  assert.ok(await f.compact.compactNow(f.agent, f.controller.signal))
  assert.equal(f.descriptionCount, 1)
  assert.equal(f.summaryCount, 1)
  assert.equal(retainedImages(f.session).length, 0)
  const end = f.session.snapshotEvents().find(event => event.type === 'compaction/end')
  assert.equal(end.data.turn, null)
  assert.equal(end.data.error, undefined)
})

test('pinned recent images stay available for comparison while older images are released', async t => {
  const f = await fixture(t, { config: { imageRetentionCount: 2 } })
  assert.ok(await f.run())
  assert.equal(f.descriptionCount, 1)
  assert.equal(f.summaryCount, 1)
  assert.deepEqual(retainedImages(f.session).map(image => image.ref.attachmentId), [4, 5].map(index => `sha256:${index.toString(16).padStart(64, '0')}`))
})

test('malformed descriptions retain the images and still allow the summary to complete', async t => {
  const f = await fixture(t, { behaviour: { description: () => ({ text: 'invalid description JSON' }) } })
  assert.ok(await f.run())
  assert.equal(f.descriptionCount, 1)
  assert.equal(f.summaryCount, 1)
  assert.equal(retainedImages(f.session).length, 6)
  assert.ok(!f.session.snapshotEvents().some(event => event.type === 'image/offload'))
})

test('cancellation during image description saves nothing and dispatches no summary', async t => {
  const reason = new Error('cancelled by the user')
  const f = await fixture(t, { behaviour: { description: ({ controller }) => controller.abort(reason) } })
  await assert.rejects(f.run(), error => error === reason)
  assert.equal(f.descriptionCount, 1)
  assert.equal(f.summaryCount, 0)
  assert.equal(retainedImages(f.session).length, 6)
  assert.ok(!f.session.snapshotEvents().some(event => event.type === 'image/offload'))
})

test('an unrelated history edit still triggers the real compaction stability guard', async t => {
  const f = await fixture(t, { behaviour: { description: ({ session }) => {
    session.append('user/message', createUserMessage({
      source: { kind: 'user' }, content: [{ type: 'text', text: 'New independent context arrived.' }],
    }), { surfaceOp: 'append' })
  } } })
  await assert.rejects(f.run(), /session surface changed during summarization/)
  assert.equal(f.summaryCount, 0)
  assert.equal(retainedImages(f.session).length, 6)
  assert.ok(!f.session.snapshotEvents().some(event => event.type === 'image/offload'))
})

test('disabling automatic release while the description runs preserves all visual data', async t => {
  const f = await fixture(t, { behaviour: { description: ({ settings }) => { settings.automaticImageDescriptions = false } } })
  assert.ok(await f.run())
  assert.equal(f.descriptionCount, 1)
  assert.equal(f.summaryCount, 1)
  assert.equal(retainedImages(f.session).length, 6)
  assert.ok(!f.session.snapshotEvents().some(event => event.type === 'image/offload'))
})

test('the 10% compaction policy and protected image budget survive checkpoint recovery', async t => {
  const f = await fixture(t, { tenPercent: true, config: { imageDescriptionMaxTokens: 128 } })
  assert.ok(await f.run())
  assert.equal(f.descriptionCount, 2)
  assert.equal(f.summaryCount, 1)
  assert.deepEqual(f.calls.map(options => options.maxTokens), [128, 128, 600])
  for (const options of f.calls) {
    assert.equal(f.budgets.match(Buffer.from(JSON.stringify({
      model: options.model, max_tokens: options.maxTokens, messages: options.messages,
    }))), null, 'each completed or handed-off request releases its budget registration')
  }
})

test('disposing the plugin during description leaves the original summary and images intact', async t => {
  const f = await fixture(t, { behaviour: { description: async ({ disposePlugin }) => { await disposePlugin() } } })
  assert.ok(await f.run())
  assert.equal(f.descriptionCount, 1)
  assert.equal(f.summaryCount, 1)
  assert.equal(retainedImages(f.session).length, 6)
  assert.ok(!f.session.snapshotEvents().some(event => event.type === 'image/offload'))
})

test('a refused description save never releases images or spends a summary inference', async t => {
  const f = await fixture(t, { behaviour: { description: ({ session }) => {
    const append = session.append.bind(session)
    session.append = (type, data, ...options) => {
      if (type === 'user/message' && data.source?.kind === 'model-manager-image-description') throw new Error('description save refused')
      return append(type, data, ...options)
    }
  } } })
  await assert.rejects(f.run(), /description save refused/)
  assert.equal(f.descriptionCount, 1)
  assert.equal(f.summaryCount, 0)
  assert.equal(retainedImages(f.session).length, 6)
  assert.ok(!f.session.snapshotEvents().some(event => event.type === 'image/offload'))
})

for (const trigger of ['pressure', 'context-overflow']) {
  test(`${trigger}: image batches and the summary complete in one compaction without discarded inference`, async t => {
    const f = await fixture(t)
    const result = await f.run(trigger)
    assert.ok(result)
    assert.equal(f.descriptionCount, 2, 'all 6 retained images are described in batches of at most 4')
    assert.equal(f.summaryCount, 1, 'no full summary is generated against an obsolete snapshot')
    assert.equal(retainedImages(f.session).length, 0)
    const events = f.session.snapshotEvents()
    assert.equal(events.filter(event => event.type === 'compaction/start').length, 1)
    assert.equal(events.filter(event => event.type === 'compaction/end').length, 1)
    assert.ok(!events.find(event => event.type === 'compaction/end').data.error)
    assert.equal(events.filter(event => event.type === 'compaction/summary').length, 1)
    const saved = f.session.surface.nodes.map(seq => f.session.deriveEventMessage(f.session.eventAt(seq)))
      .filter(message => message.source?.kind === 'model-manager-image-description')
    assert.equal(saved.flatMap(message => message.source.images).length, 6)
  })
}


test('recorded native overflow completes one real core compaction without changing its source input', async t => {
  const generated = []
  const backend = http.createServer(async (request, response) => {
    const chunks = []; for await (const chunk of request) chunks.push(chunk)
    const call = JSON.parse(Buffer.concat(chunks))
    generated.push(call)
    assert.equal(call.max_tokens, 12002)
    assert.equal(call.chat_template_kwargs.enable_thinking, true)
    response.setHeader('content-type', 'application/json')
    response.end(JSON.stringify({ text: 'Checkpoint: task completed; preserve the report and wait for the user.' }))
  })
  backend.listen(0, '127.0.0.1'); await once(backend, 'listening')
  t.after(() => { backend.closeAllConnections(); backend.close() })
  const proxy = createModelProxy({ proxyPort: 0, targetPort: backend.address().port,
    defaultContextSize: 128512, dynamicOutputTokens: true, preciseCompactionBudget: true }, {
    log: () => {}, countInputTokens: async () => 116510,
  })
  proxy.lifecycle.ensure = async () => ({ nCtx: 128512 })
  await proxy.listen(); t.after(() => proxy.close())
  const f = await fixture(t, { imageCount: 0, contextWindow: 128512, tenPercent: true, behaviour: {
    summary: async ({ options }) => {
      assert.equal(options.maxTokens, 12851)
      const original = structuredClone(options.messages)
      const release = proxy.compactionBudgets.register(options, 128512)
      try {
        const result = await fetch(`http://127.0.0.1:${proxy.server.address().port}/v1/chat/completions`, {
          method: 'POST', body: JSON.stringify({ model: options.model, messages: options.messages,
            max_tokens: options.maxTokens, stream: false, chat_template_kwargs: { enable_thinking: true } }),
        })
        assert.equal(result.status, 200)
        assert.deepEqual(generated[0].messages, original, 'all summary input survives the budget adjustment')
        return await result.json()
      } finally { release() }
    },
  } })
  assert.ok(await f.run('context-overflow'))
  assert.equal(generated.length, 1)
  assert.equal(f.summaryCount, 1)
  const ends = f.session.snapshotEvents().filter(event => event.type === 'compaction/end')
  assert.equal(ends.length, 1)
  assert.equal(ends[0].data.error, undefined)
  assert.equal(proxy.compactionBudgets.status().stage, null)
})


for (const [prompt, stream] of [[115258, false], [112532, true]]) {
  test(`December truncation at ${prompt}: compact once, then retry with room for reasoning and an answer`, async t => {
    const generated = []
    let summarised = false
    const backend = http.createServer(async (request, response) => {
      const chunks = []; for await (const chunk of request) chunks.push(chunk)
      const call = JSON.parse(Buffer.concat(chunks))
      generated.push(call)
      response.setHeader('content-type', 'application/json')
      if (call.max_tokens === 12851) {
        summarised = true
        response.end(JSON.stringify({ text: 'Checkpoint: retain completed work, files and pending actions.' }))
      } else {
        assert.ok(call.max_tokens >= 20000, 'ordinary inference must never receive the reduced cap')
        response.end(JSON.stringify({ text: 'Enough output room for the pending work.' }))
      }
    })
    backend.listen(0, '127.0.0.1'); await once(backend, 'listening')
    t.after(() => { backend.closeAllConnections(); backend.close() })
    const proxy = createModelProxy({ proxyPort: 0, targetPort: backend.address().port,
      defaultContextSize: 128512, dynamicOutputTokens: true, preciseCompactionBudget: true }, {
      log: () => {}, countInputTokens: async body => JSON.parse(body).max_tokens === 12851 ? 83041 : summarised ? 30000 : prompt,
    })
    proxy.lifecycle.ensure = async () => ({ nCtx: 128512 })
    await proxy.listen(); t.after(() => proxy.close())
    const send = body => fetch(`http://127.0.0.1:${proxy.server.address().port}/v1/chat/completions`, {
      method: 'POST', body: JSON.stringify(body),
    })
    const f = await fixture(t, { imageCount: 0, contextWindow: 128512, maxTokens: 20000, tenPercent: true, automatic: true,
      behaviour: { summary: async ({ options }) => {
        const release = proxy.compactionBudgets.register(options, 128512)
        try {
          const response = await send({ model: options.model, messages: options.messages, max_tokens: options.maxTokens })
          assert.equal(response.status, 200)
          return await response.json()
        } finally { release() }
      } },
    })
    const ordinary = { model: 'vision', messages: [{ role: 'user', content: 'recorded task history' }], max_tokens: 20000 }
    const blocked = await send({ ...ordinary, stream })
    assert.equal(blocked.status, stream ? 200 : 400)
    const failure = stream
      ? JSON.parse((await blocked.text()).split('\n').find(line => line.startsWith('data: ')).slice(6)).error
      : (await blocked.json()).error
    assert.match(failure.message, new RegExp(`prompt ${prompt} plus reply budget 20000`))
    assert.equal(failure.code, 'context_length_exceeded')
    assert.equal(generated.length, 0, 'detect the shortfall before consuming any reasoning output')
    const recovery = await f.ctx.waterfall('agent/request-error', {
      agent: f.agent, failure: { code: 'CONTEXT_WINDOW_EXCEEDED', message: failure.message }, signal: f.controller.signal,
    }, () => ({ kind: 'fail' }))
    assert.equal(recovery.kind, 'retry', 'the installed core error handler must recover automatically')
    assert.equal(f.summaryCount, 1)
    const messages = f.session.surface.nodes.map(seq => f.session.deriveEventMessage(f.session.eventAt(seq)))
    assert.equal((await send({ ...ordinary, messages })).status, 200)
    assert.deepEqual(generated.map(call => call.max_tokens), [12851, 65536])
    assert.deepEqual(generated.map(call => call.reasoning_budget_tokens), [undefined, 61440])
    const ends = f.session.snapshotEvents().filter(event => event.type === 'compaction/end')
    assert.equal(ends.length, 1)
    assert.equal(ends[0].data.error, undefined)
    assert.equal(proxy.compactionBudgets.status().stage, null)
  })
}

test('the real isolated pressure engine compacts before the recorded reasoning shortfall', async t => {
  const f = await fixture(t, { imageCount: 0, contextWindow: 128512, maxTokens: 20000, tenPercent: true, isolated: true, automatic: true })
  const original = f.ctx.tokenMeter.measure.bind(f.ctx.tokenMeter)
  f.ctx.tokenMeter.measure = (...args) => {
    const measured = original(...args)
    return f.summaryCount ? measured : { ...measured, totalTokens: 110511 }
  }
  await f.ctx.plugin(child => installCompactionPressure(child, {
    preciseCompactionBudget: true, dynamicOutputTokens: true, compactionTenPercent: true,
  }, () => {}, f.budgets, { routeFor: () => true }))
  await f.ctx.waterfall('agent/pre-step', { agent: f.agent, signal: f.controller.signal }, async () => undefined)
  assert.equal(f.summaryCount, 1)
  assert.equal(f.budgets.status().plans[0].replyTokens, 20000)
  assert.equal(f.budgets.status().plans[0].thresholdTokens, 100320)
  assert.equal(f.session.snapshotEvents().filter(event => event.type === 'compaction/start').length, 1)
})
