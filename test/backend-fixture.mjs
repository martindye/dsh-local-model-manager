import { createModelProxy as createProxy } from '../src/proxy.mjs'
import { createLlamaCppBackend } from '../backends/llama-cpp/src/index.mjs'
export function createModelProxy(config={}, dependencies={}) {
  return createProxy({ backend:'llama.cpp',acceleration:'cuda',manageServer:true,defaultContextSize:225000,...config },{getBackend:async()=>createLlamaCppBackend(),...dependencies})
}
