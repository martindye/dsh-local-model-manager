import { DEFAULTS,readConfig } from './config.mjs'
import { backendRequest } from './backend-request.mjs'
import { createImageRoutes } from './image-accounting.mjs'

/** Align DSH's context metadata with an engine-owned capacity policy. */
export function installBackendContext(ctx,config,{getBackend}) {
  const service=ctx.llm,llm=service?.[Symbol.for('cordis.original')]??service
  if(!llm)return
  const routeFor=createImageRoutes(readConfig({...DEFAULTS,...config}))
  const restore=[];let disposed=false
  const capacity=async(snapshot,provider,model,declared,signal)=>{
    if(disposed||!Number.isSafeInteger(declared)||!routeFor(provider,model))return declared
    const driver=await getBackend(snapshot)
    if(!driver.prepareModelRequest)return declared
    const selected=await backendRequest(snapshot,model,driver,{signal})
    return disposed?declared:Math.min(declared,selected.contextSize)
  }
  const contextual=async(result,provider,model,snapshot,signal)=>{
    const declared=result.context?.contextWindow,size=await capacity(snapshot,provider,model,declared,signal)
    return size===declared?result:Object.freeze({...result,context:Object.freeze({...result.context,contextWindow:size})})
  }
  const wrap=(name,convert)=>{
    const original=llm[name];if(typeof original!=='function')return
    const own=Object.getOwnPropertyDescriptor(llm,name)
    const replacement=async function(...args){const snapshot=readConfig({...DEFAULTS,...config});return convert(await original.apply(this,args),args,snapshot)}
    Object.defineProperty(llm,name,{configurable:true,writable:true,value:replacement})
    restore.push(()=>{if(llm[name]===replacement){if(own)Object.defineProperty(llm,name,own);else delete llm[name]}})
  }
  wrap('resolveModelInfo',(result,[provider,model,signal],snapshot)=>contextual(result,provider,model,snapshot,signal))
  wrap('prepareCall',(result,[call,signal],snapshot)=>contextual(result,call.provider,call.model,snapshot,signal))
  wrap('listModels',async(models,[provider],snapshot)=>{
    const result=[]
    for(const model of models){const size=await capacity(snapshot,provider,model.id,model.contextWindow);result.push(size===model.contextWindow?model:{...model,contextWindow:size})}
    return result
  })
  ctx.effect(()=>()=>{disposed=true;for(const undo of restore.reverse())undo()},'local-model-manager: backend context cleanup')
}
