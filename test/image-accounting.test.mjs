import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {installImageAccounting,createImageRoutes,imageTarget} from '../src/image-accounting.mjs'

function fixture({on=true,number=2,declared,broken=false}={}) {
  let version='backend-one',counts=0,reads=0
  const events=new Map(),cleanups=[],logs=[]
  const original=(_provider,_model)=>declared
  const llm={imageRequestPricing:original}
  const refs=Array.from({length:number},(_,n)=>({attachmentId:'sha256:'+n.toString(16).padStart(64,'0'),mediaType:'image/png',width:1920,height:1080,bytes:100,name:`frame-${n}.png`}))
  const rows=refs.map((attachment,seq)=>({seq,type:'tool/result',data:{message:{role:'tool',content:[{type:'image',attachment}]}}}))
  const agent={options:{provider:'local',model:'vision'},session:{surface:{nodes:rows.map(r=>r.seq)},eventAt:n=>rows[n],deriveEventMessage:e=>e.data.message,requestHeader:()=>({config:{provider:'local',model:'vision'}})}}
  const config={imageAwareRetention:{get:()=>on},targetHost:'127.0.0.1',targetPort:8080,settingsPath:'',defaultContextSize:225000}
  const ctx={llm,attachments:{async readImageRequest(ref,target){reads++;if(broken)throw new Error('unreadable image');return{...target,mediaType:'image/png',data:Buffer.from(ref.attachmentId)}}},
    on:(event,callback)=>events.set(event,callback),effect:effect=>cleanups.push(effect())}
  const result=installImageAccounting(ctx,config,message=>logs.push(message),{
    routeFor:(provider,model)=>provider==='local'&&model==='vision'?{maxPixels:2048*2048,maxBytes:1024*1024}:undefined,
    props:async()=>({model_path:'model.gguf',build_info:'build',media_marker:version,default_generation_settings:{n_ctx:225024}}),
    count:async body=>{counts++;const p=JSON.parse(body);assert.equal(p.max_tokens,1);return 12+(p.messages[0].content.some(c=>c.type==='image_url')?2304:0)},
  })
  return{...result,llm,original,refs,agent,events,logs,rows,cleanup:()=>cleanups.forEach(f=>f()),setOn:n=>{on=n},restart:()=>{version='backend-two'},get counts(){return counts},get reads(){return reads}}
}

test('OFF and unrelated provider routes preserve original pricing without image reads or counter calls',async()=>{
  const f=fixture({on:false})
  assert.equal(await f.prepare(f.agent),null)
  assert.equal(f.llm.imageRequestPricing('local','vision'),undefined)
  assert.equal(f.counts,0);assert.equal(f.reads,0)
  f.setOn(true);assert.equal(f.llm.imageRequestPricing('cloud','vision'),undefined)
  const agent={...f.agent,options:{provider:'cloud',model:'vision'},session:{...f.agent.session,requestHeader:()=>({config:{provider:'cloud',model:'vision'}})}}
  assert.equal(await f.prepare(agent),null);assert.equal(f.counts,0)
})

test('62 retained frames receive measured visual prices before retention, with no inference',async()=>{
  const f=fixture({number:62})
  const result=await f.prepare(f.agent,new AbortController().signal)
  assert.equal(result.measured,62);assert.equal(result.measuredVisual,62*2304)
  assert.equal(f.counts,63)
  const pricer=f.llm.imageRequestPricing('local','vision')
  const images=f.refs.map(attachment=>({type:'image',attachment}))
  const priced=pricer.priceImages(images)
  assert.ok(Array.isArray(priced));assert.equal(priced.reduce((n,p)=>n+p.visualTokens,0),142848)
  assert.match(priced[0].text,/1920x1080/)
  await f.prepare(f.agent)
  assert.equal(f.counts,63,'cached images must not be retokenised every step')
  assert.equal(f.reads,62)
  const offloaded=pricer.priceImages([{...images[0],offloaded:true}])[0]
  assert.equal(offloaded.visualTokens,0);assert.match(offloaded.text,/omitted/)
})

test('backend restarts invalidate image prices even when the model alias is unchanged',async()=>{
  const f=fixture();await f.prepare(f.agent);assert.equal(f.counts,3)
  f.restart();await f.prepare(f.agent);assert.equal(f.counts,6)
})

test('existing adapter-owned image pricing wins and is restored unchanged',async()=>{
  const declared={priceImages:()=>[]},f=fixture({declared})
  assert.equal(f.llm.imageRequestPricing('local','vision'),declared)
  assert.equal(await f.prepare(f.agent),null);assert.equal(f.counts,0)
  f.cleanup();assert.equal(f.llm.imageRequestPricing,f.original)
})

test('unavailable image bytes do not invent a zero visual price or remove an image',async()=>{
  const f=fixture({broken:true})
  await assert.rejects(f.prepare(f.agent),/unreadable/)
  assert.equal(f.llm.imageRequestPricing('local','vision'),undefined)
  assert.equal(f.agent.session.surface.nodes.length,2)
  assert.equal(f.rows[0].data.message.content[0].offloaded,undefined)
})

test('live OFF and stale pre-step callbacks preserve history and delegate after disposal',async()=>{
  const f=fixture();await f.prepare(f.agent)
  const callback=f.events.get('agent/pre-step'),before=f.counts
  f.setOn(false)
  assert.equal(f.llm.imageRequestPricing('local','vision'),undefined)
  assert.equal(await callback({agent:f.agent},()=>42),42);assert.equal(f.counts,before)
  f.cleanup();f.setOn(true)
  assert.equal(await callback({agent:f.agent},()=>43),43);assert.equal(f.counts,before)
  assert.equal(f.llm.imageRequestPricing,f.original)
})

test('only explicitly configured routes on this loopback proxy receive the pricing bridge',()=>{
  const root=mkdtempSync(join(tmpdir(),'image-routes-'))
  try{
    const path=join(root,'profile.yml')
    writeFileSync(path,'- id: llm-pi-ai\n  config:\n    providers:\n      local:\n        baseURL: http://127.0.0.1:8081/v1\n        models: [{id: vision}]\n      cloud:\n        baseURL: https://other.invalid/v1\n        models: [{id: vision}]\n')
    const route=createImageRoutes({settingsPath:path,proxyHost:'127.0.0.1',proxyPort:8081})
    assert.deepEqual(route('local','vision').maxPixels,4194304)
    assert.equal(route('cloud','vision'),undefined);assert.equal(route('local','unknown'),undefined)
    assert.deepEqual(imageTarget({width:1920,height:1080},route('local','vision')),{width:1920,height:1080,maxBytes:1048576})
  }finally{rmSync(root,{recursive:true})}
})
