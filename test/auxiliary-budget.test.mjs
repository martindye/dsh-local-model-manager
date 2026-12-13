import {test} from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import {once} from 'node:events'
import {createModelProxy} from './backend-fixture.mjs'

test('description budget survives dynamic output and refuses inference when context room is insufficient',async t=>{
  let generated=0,tokens=5000
  const server=http.createServer((req,res)=>{
    const chunks=[];req.on('data',c=>chunks.push(c));req.on('end',()=>{
      if(req.url==='/v1/models')return res.end(JSON.stringify({data:[{id:'vision'}]}))
      if(req.url==='/props')return res.end(JSON.stringify({default_generation_settings:{n_ctx:100000}}))
      generated++;const body=JSON.parse(Buffer.concat(chunks));assert.equal(body.max_tokens,8192)
      assert.equal(body.response_format.json_schema.schema.properties.images.minItems,1)
      assert.equal(body.response_format.json_schema.schema.properties.images.items.properties.index.const,1)
      assert.equal(body.chat_template_kwargs.enable_thinking,false)
      res.end('{"ok":true}')
    })
  });server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.closeAllConnections();return new Promise(r=>server.close(r))})
  const proxy=createModelProxy({proxyPort:0,targetPort:server.address().port,manageServer:false,dynamicOutputTokens:true,defaultContextSize:100000,logPath:''},{log:()=>{},countInputTokens:async()=>tokens})
  await proxy.listen();t.after(()=>proxy.close())
  const options={model:'vision',maxTokens:8192,reasoningEffort:'off',messages:[{role:'user',content:[{type:'text',text:'[DSH image checkpoint unique-test] Record observations.'},{type:'image',attachment:{attachmentId:'fixture'}}]}]}
  const release=proxy.compactionBudgets.protect(options,100000)
  const post=()=>fetch(`http://127.0.0.1:${proxy.server.address().port}/v1/chat/completions`,{method:'POST',body:JSON.stringify({model:options.model,max_tokens:options.maxTokens,messages:options.messages}),headers:{'content-type':'application/json'}})
  const first=await post();assert.equal(first.status,200);await first.text();assert.equal(generated,1)
  tokens=99000;const rejected=await post();assert.equal(rejected.status,504);await rejected.text();assert.equal(generated,1)
  release();assert.equal(proxy.compactionBudgets.match(Buffer.from(JSON.stringify(options))),null)
})
