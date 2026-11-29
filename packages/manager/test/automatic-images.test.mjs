import assert from 'node:assert/strict'
import {test} from 'node:test'
import {installAutomaticImages,parseDescriptions} from '../src/automatic-images.mjs'

function fixture(extra={},behaviour={}) {
  const rows=[{seq:0,type:'user/message',data:{id:'input',role:'user',source:{kind:'user'},content:Array.from({length:2},(_,i)=>({type:'image',attachment:{attachmentId:`sha256:${String(i).repeat(64)}`,mediaType:'image/png',width:10,height:10,bytes:100}}))}}]
  const session={id:'session-fixture',surface:{nodes:[0]},eventAt:seq=>rows[seq],deriveEventMessage:e=>e.data.message||e.data,
    append(type,data){if(behaviour.saveFails&&type==='user/message')throw new Error('save refused');const event={seq:rows.length,type,data};rows.push(event);if(type==='user/message')this.surface.nodes.push(event.seq)
      if(type==='image/offload')for(const target of data.targets){let index=0;for(const block of this.deriveEventMessage(rows[target.seq]).content)if(block.type==='image'){if(target.imageIndexes.includes(index))block.offloaded=true;index++}}
      return event},
  }
  const calls=[],handlers=new Map(),cleanup=[],logs=[]
  const config={automaticImageDescriptions:true,imageReleaseTiming:'immediate',imageDescriptionBatchSize:4,...extra}
  const agent={session},controller=new AbortController()
  const request={provider:'another-provider',model:'non-qwen-vision',sessionId:session.id,messages:[structuredClone(rows[0].data)],maxTokens:20000,signal:controller.signal,tools:[{name:'work'}]}
  let releaseBudget=0
  const ctx={on(name,fn){handlers.set(name,fn)},effect(fn){cleanup.push(fn())},llm:{
    resolveModelInfo:async()=>({inputModalities:['text','image'],context:{contextWindow:100000},...behaviour.modelInfo}),
    stream(options){return handlers.get('llm/stream')(options,async function*(){
      calls.push(options)
      if(options.messages.at(-1)?.content[0]?.text?.startsWith('[DSH image checkpoint ')) {
        behaviour.beforeAnswer?.({rows,session,config,controller,options})
        if(behaviour.delayMs)await new Promise(resolve=>setTimeout(resolve,behaviour.delayMs))
        const text=behaviour.text??JSON.stringify({images:[{index:1,description:'First observed image.'},{index:2,description:'Second observed image.'}].slice(0,extra.imageRetentionCount?1:2)})
        yield {type:'text-delta',index:0,text:text.slice(0,5)}
        yield {type:'block-end',index:0,block:{type:'text',text}}
        if(behaviour.abort)controller.abort()
        if(!behaviour.noFinish)yield {type:'finish',reason:{kind:behaviour.finish||'stop'}}
      }else {yield {type:'text-delta',index:0,text:'main response'};yield {type:'finish',reason:{kind:'stop'}}}
    })},
  }}
  installAutomaticImages(ctx,config,s=>logs.push(s),{protect:()=>()=>releaseBudget++})
  const run=async()=>{await handlers.get('agent/pre-step')({agent},()=>{});const chunks=[];for await(const x of ctx.llm.stream(request))chunks.push(x);return chunks}
  return{rows,calls,run,request,config,session,logs,cleanup,handlers,get releaseBudget(){return releaseBudget}}
}

test('automatic OFF and compaction-only timing preserve ordinary calls byte-for-byte',async()=>{
  for(const extra of [{automaticImageDescriptions:false},{imageReleaseTiming:'compaction'}]){
    const f=fixture(extra);await f.run();assert.equal(f.calls.length,1);assert.equal(f.calls[0],f.request);assert.equal(f.rows.length,1)
  }
})

test('non-Qwen route saves linked descriptions before exact image occurrences are released',async()=>{
  const f=fixture();await f.run()
  assert.deepEqual(f.rows.map(e=>e.type),['user/message','user/message','image/offload'])
  assert.equal(f.calls.length,2);assert.equal(f.calls[0].provider,'another-provider');assert.equal(f.releaseBudget,1)
  assert.equal(f.calls[0].tools,undefined,'description requests cannot execute tools')
  assert.equal(f.calls[0].messages.length,1,'the full conversation and compaction instructions are not replayed')
  assert.equal(f.calls[0].messages[0].content.filter(b=>b.type==='image').length,2,'each selected image is attached exactly once')
  assert.equal(f.calls[1].messages.at(-1).source.kind,'model-manager-image-description')
  assert.match(f.calls[1].messages.at(-1).content[0].text,/First observed image/)
  assert.ok(f.calls[1].messages[0].content.every(b=>b.offloaded))
  assert.equal(f.rows[1].data.source.images.length,2)
})

test('incomplete, malformed, failed-to-save or missing-finish checkpoints never release images',async()=>{
  for(const behaviour of [{finish:'max-tokens'},{finish:'error'},{noFinish:true},{text:'bad JSON'},{saveFails:true},{text:'{"images":[]}'}]){
    const f=fixture({},behaviour);await f.run()
    assert.equal(f.rows.filter(e=>e.type==='image/offload').length,0)
    assert.ok(f.rows[0].data.content.every(b=>!b.offloaded))
    assert.equal(f.calls.length,2,'main request continues with images retained')
  }
})

test('cancellation prevents saving a description and prevents dispatching the main request',async()=>{
  const f=fixture({},{abort:true});await assert.rejects(f.run());assert.equal(f.rows.length,1);assert.equal(f.calls.length,1)
})

test('comparison retention and later rereads preserve separate occurrences',async()=>{
  const f=fixture({imageRetentionCount:1});await f.run()
  assert.equal(f.rows[0].data.content[0].offloaded,true);assert.equal(f.rows[0].data.content[1].offloaded,undefined)
  const later=fixture({},{beforeAnswer:({rows,session})=>{
    const row={seq:rows.length,type:'user/message',data:{id:'later',role:'user',content:[structuredClone(rows[0].data.content[0])]}};rows.push(row);session.surface.nodes.push(row.seq)
  }})
  await later.run();assert.equal(later.rows[1].data.content[0].offloaded,undefined)
})

test('strict descriptions reject duplicates and checkpoint disposal delegates unchanged',async()=>{
  assert.throws(()=>parseDescriptions('{"images":[{"index":1,"description":"x"},{"index":1,"description":"y"}]}',2,100))
  const f=fixture();for(const dispose of f.cleanup)dispose();await f.run();assert.equal(f.calls.length,1);assert.equal(f.rows.length,1)
})


test('short isolated image requests disable supported reasoning and bound task context',async()=>{
  const f=fixture({imageDescriptionContextChars:40},{modelInfo:{reasoning:{efforts:[{id:'off'},{id:'low'}]}}})
  f.request.reasoningEffort='low'
  f.request.system='Long privileged conversation instructions must not be replayed'
  f.request.messages.push({role:'user',source:{kind:'user'},content:[{type:'text',text:'Visible task hint '.repeat(100)}]})
  await f.run()
  const call=f.calls[0]
  assert.equal(call.reasoningEffort,'off')
  assert.equal(call.maxTokens,2048)
  assert.equal(call.messages.length,1)
  assert.ok(!JSON.stringify(call).includes('privileged conversation'))
  const hint=call.messages[0].content[0].text.split('Task context: ')[1].split('\nSelected image mapping:')[0]
  assert.equal(hint.length,40)
})

test('description timeout retains all images and suppresses repeated failed auxiliary requests',async()=>{
  const f=fixture({imageDescriptionTimeoutMs:10},{delayMs:30})
  await f.run()
  assert.equal(f.rows.filter(e=>e.type==='image/offload').length,0)
  assert.ok(f.logs.some(line=>/abort|timeout/i.test(line)))
  await f.run()
  assert.equal(f.calls.length,3,'one timed-out descriptor and two ordinary calls')
})
