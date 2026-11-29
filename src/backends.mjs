import { readConfig } from './config.mjs'
import http from 'node:http'
import https from 'node:https'

export const EXTERNAL_BACKEND = Object.freeze({ id: 'external', label: 'External OpenAI-compatible server', protocolVersion: 1, capabilities: {},
  probe(config) {
    return new Promise(resolve => {
      const transport = config.targetProtocol === 'https:' ? https : http
      const request = transport.get({ host: config.targetHost, port: config.targetPort, path: '/v1/models', headers: config.targetApiKey ? { authorization: `Bearer ${config.targetApiKey}` } : {} }, response => {
        const chunks=[]; let size=0
        response.on('data', chunk => { size+=chunk.length; if(size>4*1024*1024) request.destroy(new Error('Probe response too large')); else chunks.push(chunk) })
        response.on('error', () => finish(false))
        response.on('aborted', () => finish(false))
        response.on('end', () => { try { const data=JSON.parse(Buffer.concat(chunks)); finish(response.statusCode===200, data.data?.map(x=>x.id)) } catch { finish(false) } })
      })
      const deadline=setTimeout(()=>request.destroy(new Error('Probe deadline')),config.probeTimeoutMs)
      let done=false
      function finish(running, modelIds=[]) { if(done)return;done=true;clearTimeout(deadline);resolve({running,nCtx:null,modelIds}) }
      request.on('error',()=>finish(false))
    })
  },
})

/** Discover installed backend effects. No backend package is imported by the manager. */
export function createBackendResolver(ctx, config) {
  return async (snapshot = readConfig(config)) => {
    const drivers=new Map([[EXTERNAL_BACKEND.id,EXTERNAL_BACKEND]])
    await ctx.parallel('model-manager/backends', { add(driver) {
      if(driver.protocolVersion!==1 || typeof driver.probe!=='function' || !driver.id) throw new Error('Invalid model-manager backend protocol')
      if(drivers.has(driver.id)) throw new Error(`Duplicate model backend: ${driver.id}`)
      drivers.set(driver.id,driver)
    } })
    const driver=drivers.get(snapshot.backend || 'external')
    if(!driver) throw new Error(`Model backend "${snapshot.backend}" is not installed; install its plugin before serving requests`)
    return driver
  }
}
