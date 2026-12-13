import { createHash } from 'node:crypto'
import { createHeadroomMonitor } from './gpu-headroom.mjs'
import { prepareCheckpoint } from './checkpoint.mjs'
import { probeServer } from './probe.mjs'
import { countInputTokens } from './count.mjs'
import { createPngCompatibility } from './png-compatibility.mjs'
import { createMemoryPolicy } from './memory-policy.mjs'
import { readConfig } from './config.mjs'
import { currentMemoryReport } from './current-memory.mjs'

export {Config} from './config.mjs'

export const name = 'model-backend-llama-cpp'
export const descriptor = Object.freeze({ id: 'llama.cpp', label: 'llama.cpp', capabilities: { context: true, tokenCount: true, imagePricing: true, cudaGraphs: true, pngCompatibility: true, mtp: true } })

/** Backend protocol v1. Registration is an effect and owns no model process. */
export function createLlamaCppBackend(config = {},dependencies={}) {
  const backendConfig=config
  const memoryPolicy=createMemoryPolicy(config,dependencies)
  const headroom = createHeadroomMonitor(dependencies)
  const counts=new Map();let identity
  const cacheLimit=config.tokenCountCacheEntries ?? 128
  const updateIdentity=props=>{
    const next=props?JSON.stringify([props.model_path,props.build_info,props.media_marker,props.chat_template,props.default_generation_settings?.n_ctx??props.n_ctx]):undefined
    if(identity!==next){counts.clear();identity=next}
    return next
  }
  const png = createPngCompatibility()
  const driver = {
    ...descriptor, protocolVersion: 1,
    prepareCheckpoint,
    prepareModelRequest:memoryPolicy.prepare,
    prepareLaunch: headroom.prepareLaunch,
    state() {
      const state = memoryPolicy.state()
      return { ...state, plans: state.plans.map(headroom.report) }
    },
    dispose() { headroom.dispose(); memoryPolicy.dispose() },
    // llama.cpp closes the thinking block at this limit when the template
    // supports it. Caller-specified reasoning controls always take precedence.
    setReasoningBudget(payload, tokens) {
      if (payload.chat_template_kwargs?.enable_thinking === false
        || ['none', 'off'].includes(payload.reasoning_effort)
        || payload.reasoning_budget_tokens != null || payload.thinking_budget_tokens != null
        || payload.reasoning_control === true) return false
      payload.reasoning_budget_tokens = tokens
      return true
    },
    async probe(config) {
      const result=await probeServer(config,updateIdentity)
      if (result.running) headroom.observe(config)
      if(!result.running){counts.clear();identity=undefined}
      return result
    },
    async countInputTokens(body,target,timeout,signal) {
      const key=createHash('sha256').update(JSON.stringify([identity,target.protocol,target.host,target.port,target.headers])).update(body).digest('hex')
      if(identity&&counts.has(key)){const count=counts.get(key);counts.delete(key);counts.set(key,count);signal?.throwIfAborted();return count}
      const version=identity
      const count=await countInputTokens(body,target,timeout,signal)
      if(version&&version===identity&&cacheLimit>0){counts.set(key,count);while(counts.size>cacheLimit)counts.delete(counts.keys().next().value)}
      return count
    },
    async identity(config, signal) {
      const url = new URL(`${config.targetProtocol || 'http:'}//${config.targetHost.includes(':') ? `[${config.targetHost}]` : config.targetHost}:${config.targetPort}/props`)
      const response = await fetch(url, { headers: config.targetApiKey ? { authorization: `Bearer ${config.targetApiKey}` } : {}, signal })
      if (!response.ok) throw new Error(`Backend identity returned HTTP ${response.status}`)
      const props = await response.json()
      return updateIdentity(props)
    },
    launchEnvironment(config, environment) {
      const env = { ...environment }
      const option = config.disableCudaGraphs
      const disabled = typeof option?.get === 'function' ? option.get() : option
      const launch=config.backendLaunch
      if(!launch&&readConfig(backendConfig).enableMtp===true)throw new Error('Managed MTP requires a manager with backend context planning support')
      if(launch?.owner==='llama.cpp'&&launch.mode!=='passthrough'){
        env.LLAMA_ARG_SPEC_TYPE=launch.mode
        if(launch.mode==='draft-mtp')env.LLAMA_ARG_SPEC_DRAFT_N_MAX=String(launch.draftTokens)
        else delete env.LLAMA_ARG_SPEC_DRAFT_N_MAX
      }
      if (config.acceleration === 'cuda') {
        if (disabled) env.GGML_CUDA_DISABLE_GRAPHS = '1'
        else delete env.GGML_CUDA_DISABLE_GRAPHS
      }
      return env
    },
    prepareBody(body, signal, config, log) {
      return png.body(body, signal, config.maxBodyBytes, log)
    },
  }
  return driver
}

export function apply(ctx, config = {}) {
  const driver=createLlamaCppBackend(config)
  ctx.on('model-manager/backends', ({add})=>add(driver))
  ctx.effect(()=>()=>driver.dispose())
  ctx.inject?.(['settings'],child=>{child.effect(()=>child.settings.configure({auto:false},ctx.fiber))})
  ctx.inject?.(['webServer','connection'],child=>{
    child.effect(()=>child.webServer.register({kind:'exact',path:'/api/model-backend-llama-cpp/memory',handler:async(request,response)=>{
      const rejection=child.connection.requestRejection(request)
      if(rejection!==undefined){response.writeHead(rejection);response.end();return}
      if(request.method!=='GET'){response.writeHead(405);response.end();return}
      const running = {}
      child.emit('model-manager/running-memory', running)
      const report = currentMemoryReport(driver.state(), await running.result)
      response.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});response.end(JSON.stringify(report))
    }}))
  })
}
