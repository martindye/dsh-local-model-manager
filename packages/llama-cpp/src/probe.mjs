import http from 'node:http'
import https from 'node:https'

function probePath(config, path) {
  return new Promise(resolve => {
    let settled = false
    let deadline
    const finish = (value) => { if (!settled) { settled = true; clearTimeout(deadline); resolve(value) } }
    const request = (config.targetProtocol === 'https:' ? https : http).get({
      host: config.targetHost, port: config.targetPort, path,
      timeout: config.probeTimeoutMs,
      headers: config.targetApiKey ? { authorization: `Bearer ${config.targetApiKey}` } : {},
    }, response => {
      const chunks = []
      let size = 0
      response.on('data', chunk => {
        size += chunk.length
        if (size > 4 * 1024 * 1024) { request.destroy(); finish({ ok: false, json: null }); return }
        chunks.push(chunk)
      })
      response.on('error', () => finish({ ok: false, json: null }))
      response.on('aborted', () => finish({ ok: false, json: null }))
      response.on('end', () => {
        let json = null
        try { json = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch (error) { /* readiness may be a non-JSON response */ }
        finish({ ok: response.statusCode === 200, json })
      })
    })
    request.on('timeout', () => request.destroy())
    request.on('error', () => finish({ ok: false, json: null }))
    deadline = setTimeout(() => { request.destroy(); finish({ ok: false, json: null }) }, config.probeTimeoutMs)
  })
}

/** Read llama.cpp readiness, context and advertised model ids without inference. */
export async function probeServer(config, onProps) {
  const models = await probePath(config, '/v1/models')
  if (!models.ok) return { running: false, nCtx: null, modelIds: [] }
  const props = await probePath(config, '/props')
  onProps?.(props.ok ? props.json : null)
  const rawContext = props.ok ? props.json?.default_generation_settings?.n_ctx ?? props.json?.n_ctx : null
  return {
    running: true,
    nCtx: Number.isSafeInteger(rawContext) && rawContext > 0 ? rawContext : null,
    modelIds: Array.isArray(models.json?.data) ? models.json.data.map(model => model.id).filter(id => typeof id === 'string') : [],
    // /props constructs fresh sampling defaults, so its speculative.types can
    // say "none" even after an MTP context loaded. Managed launch identities
    // track mode changes; this endpoint only authoritatively reports capacity.
  }
}

