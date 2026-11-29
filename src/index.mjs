/** DSH model policies and configurable backend management. */
import { createBackendResolver } from './backends.mjs'
import { installAutomaticImages } from './automatic-images.mjs'
import { installCacheAwarePruning } from './cache-pruning.mjs'
import { createModelProxy } from './proxy.mjs'
import { installImageOffload } from './image-offload.mjs'
import { installCompactionReasoning } from './compaction-reasoning.mjs'
import { installImageAccounting } from './image-accounting.mjs'
import { installBackendContext } from './backend-context.mjs'
import { installCompactionPressure } from './compaction-pressure.mjs'

export { Config } from './config.mjs'
export const name = 'local-model-manager'

/** Mount the proxy; live launch settings do not remount it or restart a model. */
export function apply(ctx, config = {}) {
  const getBackend = createBackendResolver(ctx, config)
  const proxy = createModelProxy(config, { getBackend })
  ctx?.inject?.(['llm', 'agents'], child => { installCompactionPressure(child, config, proxy.log, proxy.compactionBudgets, { getBackend }) })
  ctx.on('model-manager/running-memory', request => { request.result = proxy.runningMemory() })
  ctx?.inject?.(['llm'],child=>{installBackendContext(child,config,{getBackend})})
  ctx?.inject?.(['tools', 'sessions'], child => installImageOffload(child, config, proxy.log))
  ctx?.inject?.(['llm'], child => installCompactionReasoning(child, config, proxy.log, proxy.compactionBudgets))
  ctx?.inject?.(['llm', 'attachments'], child => { installImageAccounting(child, config, proxy.log, { getBackend }) })
  ctx?.inject?.(['llm', 'sessions'], child => { installAutomaticImages(child, config, proxy.log, proxy.compactionBudgets) })
  ctx?.inject?.(['agents'], child => { installCacheAwarePruning(child, config, proxy.log) })
  ctx?.inject?.(['settings'], child => {
    child.effect(() => child.settings.configure({ auto: false }, ctx.fiber))
  })
  const start = () => {
    proxy.listen().catch(error => proxy.log(`FATAL proxy server error: ${error.message}`))
    return () => proxy.close()
  }
  if (ctx?.effect) ctx.effect(start, 'local-model-manager: proxy')
  else start()
}
