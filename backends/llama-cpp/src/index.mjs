import Schema from '@deepseek-ai/schemastery'
import { createHash } from 'node:crypto'
import { probeServer } from './probe.mjs'
import { countInputTokens } from './count.mjs'
import { createPngCompatibility } from './png-compatibility.mjs'

export const Config=Schema.object({tokenCountCacheEntries:Schema.number().min(0).max(4096).step(1).default(128)})

export const name = 'model-backend-llama-cpp'
export const descriptor = Object.freeze({ id: 'llama.cpp', label: 'llama.cpp', capabilities: { context: true, tokenCount: true, imagePricing: true, cudaGraphs: true, pngCompatibility: true } })

/** Backend protocol v1. Registration is an effect and owns no model process. */
export function createLlamaCppBackend(config = {}) {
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
    async probe(config) {
      const result=await probeServer(config,updateIdentity)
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
}
