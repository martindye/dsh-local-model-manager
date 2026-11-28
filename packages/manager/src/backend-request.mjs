import { modelRequest } from './models.mjs'

/** Ask an optional engine policy for a context limit and opaque launch settings. */
export async function backendRequest(config, model, driver, options = {}) {
  const base=modelRequest(config,model)
  const request={...base,baseContextSize:base.contextSize}
  if(!driver.prepareModelRequest)return request
  const plan=await driver.prepareModelRequest(request,options)
  if(!plan||!Number.isSafeInteger(plan.contextSize)||plan.contextSize<1||plan.contextSize>base.contextSize)throw new Error('Backend returned an invalid context limit')
  for(const key of ['configurationKey','launchKey'])if(plan[key]!==undefined&&(typeof plan[key]!=='string'||!plan[key]))throw new Error('Backend returned an invalid configuration identity')
  return {...request,contextSize:plan.contextSize,configurationKey:plan.configurationKey,launchKey:plan.launchKey,
    requireManagedLaunch:plan.requireManagedLaunch===true,config:{...base.config,backendLaunch:plan.launch}}
}
