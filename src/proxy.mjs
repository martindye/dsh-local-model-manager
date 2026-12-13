import http from 'node:http'
import { appendFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { once } from 'node:events'
import { DEFAULTS, readConfig } from './config.mjs'
import { forwardRequest } from './forward.mjs'
import { ModelLifecycle } from './lifecycle.mjs'
import { outputLimitFromSettings } from './models.mjs'
import { backendRequest } from './backend-request.mjs'
import { dynamicOutputBody, outputPreferences } from './dynamic-output.mjs'
import { createCompactionBudgetRegistry } from './compaction-budget.mjs'
import { fitCompactionOutput } from './compaction-output.mjs'
import { EXTERNAL_BACKEND } from './backends.mjs'
const pngCompatibilityEnabled = cfg => (typeof cfg.pngImageCompatibility?.get === 'function' ? cfg.pngImageCompatibility.get() : cfg.pngImageCompatibility) === true

function readBody(request, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    request.on('data', chunk => {
      size += chunk.length
      if (size > limit) { reject(new Error('request body too large')); request.destroy(); return }
      chunks.push(chunk)
    })
    request.on('end', () => resolve(Buffer.concat(chunks)))
    request.on('error', reject)
    request.on('aborted', () => reject(new Error('request aborted')))
  })
}

function parseBody(body) {
  try {
    const json = JSON.parse(body.toString('utf8'))
    return { model: typeof json.model === 'string' ? json.model : null, stream: json.stream === true }
  } catch (error) { return { model: null, stream: false } }
}

function sendError(response, earlySse, message) {
  if (response.destroyed) return
  const overflow = /context window exceeded/i.test(message)
  const error = { error: { message, type: overflow ? 'invalid_request_error' : 'server_error',
    ...overflow ? { code: 'context_length_exceeded' } : {} } }
  if (earlySse) response.end(`data: ${JSON.stringify(error)}\n\n`)
  else if (!response.headersSent) {
    response.writeHead(overflow ? 400 : 504, { 'content-type': 'application/json' })
    response.end(JSON.stringify(error))
  } else response.end()
}

function upstreamBody(body, servedModel) {
  if (!servedModel || !body.length) return body
  try {
    const json = JSON.parse(body.toString('utf8'))
    if (!json || typeof json !== 'object' || Array.isArray(json) || !Object.hasOwn(json, 'model')) return body
    return Buffer.from(JSON.stringify({ ...json, model: servedModel }))
  } catch (error) { return body }
}

/** Create an isolated manager/proxy; its cleanup never stops the backend. */
export function createModelProxy(config = {}, dependencies = {}) {
  const cfg = { ...DEFAULTS, ...config }
  const log = dependencies.log ?? (message => {
    const line = `[local-model-manager] ${new Date().toISOString()} ${message}`
    try { process.stderr.write(`${line}\n`) } catch (error) { /* stderr may have closed */ }
    if (!cfg.logPath) return
    try {
      mkdirSync(dirname(cfg.logPath), { recursive: true })
      appendFileSync(cfg.logPath, `${line}\n`)
    } catch (error) { /* diagnostics must not break serving */ }
  })
  const getBackend = dependencies.getBackend ?? (async () => EXTERNAL_BACKEND)
  const lifecycle = new ModelLifecycle(cfg, log, { ...dependencies, getBackend })
  const compactionBudgets = createCompactionBudgetRegistry()

  async function handle(request, response) {
    const cfg = readConfig({ ...DEFAULTS, ...config })
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    if (url.pathname === '/health') {
      // What the manager is doing right now, for the model dial and probes:
      // 'starting' means a launch is in flight and any request will be held.
      response.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
      let backendPolicy
      try{backendPolicy=(await getBackend(cfg)).state?.()}catch(error){backendPolicy={error:error.message}}
      response.end(JSON.stringify({ ok: true, version: '0.7.6', backend: cfg.backend, features: { automaticImageDescriptions: cfg.automaticImageDescriptions, imageAwareRetention: cfg.imageAwareRetention, cacheAwarePruning: cfg.cacheAwarePruning }, auxiliary: compactionBudgets.status(), backendPolicy, ...lifecycle.health, outputTokens: outputPreferences(cfg), pngImageCompatibility: pngCompatibilityEnabled(cfg) }))
      return
    }
    if (url.pathname !== '/v1' && !url.pathname.startsWith('/v1/')) {
      response.writeHead(404, { 'content-type': 'application/json' })
      response.end(JSON.stringify({ error: { message: '@martindye/dsh-local-model-manager only fronts /v1/*', type: 'invalid_request_error' } }))
      return
    }
    const driver = await getBackend(cfg)
    const count = dependencies.countInputTokens ?? driver.countInputTokens
    const body = await readBody(request, cfg.maxBodyBytes)
    const { model, stream } = parseBody(body)
    const selected = await backendRequest(cfg, model, driver, {log})
    const output = outputPreferences(cfg)
    const pngEnabled = pngCompatibilityEnabled(cfg)
    const chat = request.method === 'POST' && url.pathname === '/v1/chat/completions'
    const imageRequest = chat || (request.method === 'POST' && url.pathname === '/v1/chat/completions/input_tokens')
    const compaction = compactionBudgets.match(body)
    const configuredOutputLimit = output.enabled ? outputLimitFromSettings(cfg.settingsPath, model) : null
    log(`${request.method} ${url.pathname} model=${model ?? '-'} requested_context=${selected.contextSize}`)
    let keepAliveTimer = null
    let earlySse = false
    try {
      if (stream) {
        response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' })
        response.write(': waiting for local model server\n\n')
        earlySse = true
        keepAliveTimer = setInterval(() => { if (!response.destroyed) response.write(': keep-alive\n\n') }, cfg.keepAliveMs)
        response.once('close', () => { if (keepAliveTimer) clearInterval(keepAliveTimer) })
      }
      const probe = await lifecycle.ensure(selected)
      if (response.destroyed || request.aborted) return
      let forwarded = upstreamBody(body, selected.servedModel)
      if (imageRequest && (pngEnabled || (chat && (output.enabled || compaction)))) {
        const controller = new AbortController()
        const cancel = () => { if (!response.writableFinished) controller.abort() }
        response.on('close', cancel)
        try {
          if (pngEnabled && driver.prepareBody) forwarded = await driver.prepareBody(forwarded, controller.signal, cfg, log)
          const target = {
            host: cfg.targetHost, port: cfg.targetPort, protocol: cfg.targetProtocol,
            headers: cfg.targetApiKey ? { authorization: `Bearer ${cfg.targetApiKey}` }
              : request.headers.authorization ? { authorization: request.headers.authorization } : {},
          }
          if (chat && compaction && driver.prepareCheckpoint) {
            forwarded = driver.prepareCheckpoint(forwarded, compaction)
            log(`checkpoint: kind=${compaction.kind ?? 'summary'} images=${compaction.imageCount ?? 0} thinking=${compaction.withoutThinking ? 'off' : 'inherited'}`)
          }
          if (chat && compaction?.kind === 'image-description') {
            // An explicit description cap is never expanded by the normal dynamic policy.
            if (count && probe.nCtx) {
              const tokens = await count(forwarded, target, output.timeout, controller.signal)
              const remaining = Math.min(selected.contextSize, probe.nCtx, compaction.contextWindow || probe.nCtx) - tokens - output.reserve
              if (remaining < compaction.maxTokens) throw new Error('Image description has insufficient context room; retained visual data')
            }
          } else if (chat && compaction) {
            const capacity = Math.min(selected.contextSize, probe.nCtx ?? selected.contextSize, compaction.contextWindow)
            let tokens
            try { tokens = count ? await count(forwarded, target, output.timeout, controller.signal) : undefined }
            catch (error) {
              if (controller.signal.aborted) throw error
              log(`compaction 10% count fallback: ${error.message}; backend will enforce context capacity`)
            }
            controller.signal.throwIfAborted()
            let effectiveMaxTokens = compaction.maxTokens
            if (tokens !== undefined) {
              const fitted = fitCompactionOutput(forwarded, capacity, tokens, compaction.maxTokens, cfg.compactionReplyTokens)
              forwarded = fitted.body
              effectiveMaxTokens = fitted.maxTokens
            }
            log(`compaction 10% forwarded: prompt=${tokens ?? 'unknown'} context=${capacity} output=${effectiveMaxTokens} requested_output=${compaction.maxTokens}; reserve=0 ceiling=exempt`)
          } else if (chat && output.enabled) forwarded = await dynamicOutputBody(forwarded, output,
            probe.nCtx == null ? null : Math.min(selected.contextSize, probe.nCtx), {
              host: cfg.targetHost, port: cfg.targetPort, protocol: cfg.targetProtocol,
              headers: cfg.targetApiKey ? { authorization: `Bearer ${cfg.targetApiKey}` }
                : request.headers.authorization ? { authorization: request.headers.authorization } : {},
            }, controller.signal, log, count, configuredOutputLimit, driver)
        } finally { response.off('close', cancel) }
      }
      if (keepAliveTimer) { clearInterval(keepAliveTimer); keepAliveTimer = null }
      if (response.destroyed || request.aborted) return
      await forwardRequest(request, response, forwarded, url, earlySse, {
        host: cfg.targetHost, port: cfg.targetPort, protocol: cfg.targetProtocol,
        ...(cfg.targetApiKey ? { headers: { authorization: `Bearer ${cfg.targetApiKey}` } } : {}),
      }, log)
    } catch (error) {
      log(`request error: ${error.message}`)
      sendError(response, earlySse, `local model server request failed: ${error.message}`)
    } finally {
      if (keepAliveTimer) clearInterval(keepAliveTimer)
    }
  }

  const server = http.createServer((request, response) => {
    handle(request, response).catch(error => {
      log(`unhandled handler error: ${error.message}`)
      sendError(response, response.headersSent, error.message)
    })
  })
  let listening, closing=false
  server.requestTimeout = 0
  server.keepAliveTimeout = 600000
  return {
    server, lifecycle, log, compactionBudgets, getBackend,
    async runningMemory() {
      const active = lifecycle.activeRequest
      if (!active || lifecycle.health.kind !== 'ready' || lifecycle.pending) return null
      const snapshot = readConfig(cfg)
      if (snapshot.backend !== active.config.backend) return null
      const probe = await lifecycle.probe(active.config)
      if (active !== lifecycle.activeRequest || lifecycle.pending || !probe.running || !lifecycle.matches(probe, active)) return null
      return { backend: snapshot.backend, modelId: active.modelId,
        contextTokens: active.contextSize, launchKey: active.launchKey }
    },
    async listen() {
      const runtime=readConfig(cfg)
      log(`starting: proxy ${cfg.proxyHost}:${cfg.proxyPort} -> ${runtime.targetHost}:${runtime.targetPort} (default context ${runtime.defaultContextSize})`)
      if(closing)throw new Error('Model manager disposed before listen')
      server.listen(cfg.proxyPort, cfg.proxyHost)
      listening=once(server, 'listening')
      await listening
      if(closing)return
      log(`proxy listening on http://${cfg.proxyHost}:${server.address().port}`)
    },
    async close() {
      closing=true
      lifecycle.dispose()
      if(listening)await listening.catch(()=>{})
      server.closeAllConnections()
      if (server.listening) await new Promise(resolve => server.close(resolve))
    },
  }
}
