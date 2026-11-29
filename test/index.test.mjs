import assert from 'node:assert/strict'
import {test} from 'node:test'
import {apply} from '../src/index.mjs'

test('full entry mounts accounting without returning an invalid Cordis plugin effect',async t=>{
  const cleanup=[],events=new Map(),tools=new Map()
  const original=()=>undefined
  const llm={imageRequestPricing:original}
  const ctx={parallel:async()=>{},llm,attachments:{},sessions:{},
    tools:{register(tool){tools.set(tool.name,tool);return()=>tools.delete(tool.name)}},
    on:(name,callback)=>{events.set(name,callback)},
    effect(factory){const dispose=factory();if(dispose)cleanup.push(dispose)},
    inject(deps,callback){
      if(deps.includes('settings'))return
      const effect=callback(ctx)
      assert.ok(effect===undefined||typeof effect==='function','Cordis rejects plain object return values and rolls their hooks back')
    },
  }
  t.after(async()=>{for(const dispose of cleanup.reverse())await dispose()})
  apply(ctx,{proxyPort:0,targetPort:65530,logPath:'',settingsPath:'',offloadDescribedImages:true,manageServer:false})
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(llm.imageRequestPricing.name,'pricing')
  assert.ok(events.has('local-model-manager/prepare-images'))
  assert.ok(tools.has('offload_described_images'))
})
