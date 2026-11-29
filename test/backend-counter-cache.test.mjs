import {test} from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import {once} from 'node:events'
import {createLlamaCppBackend} from '../backends/llama-cpp/src/index.mjs'
test('only identical full counting requests reuse a bounded cache; template changes invalidate it',async t=>{
  let counts=0,template='first'
  const server=http.createServer((req,res)=>{
    req.resume();req.on('end',()=>{
      if(req.url==='/v1/models')return res.end('{"data":[{"id":"model"}]}')
      if(req.url==='/props')return res.end(JSON.stringify({chat_template:template,default_generation_settings:{n_ctx:8192}}))
      counts++;res.end('{"input_tokens":123}')
    })
  });server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.closeAllConnections();return new Promise(r=>server.close(r))})
  const config={targetHost:'127.0.0.1',targetPort:server.address().port,probeTimeoutMs:1000},driver=createLlamaCppBackend({tokenCountCacheEntries:1})
  await driver.probe(config);const target={host:config.targetHost,port:config.targetPort},body=Buffer.from('{"messages":[]}')
  assert.equal(await driver.countInputTokens(body,target,1000),123);await driver.countInputTokens(body,target,1000);assert.equal(counts,1)
  await driver.countInputTokens(Buffer.from('{"messages":[1]}'),target,1000);await driver.countInputTokens(body,target,1000);assert.equal(counts,3)
  template='changed';await driver.probe(config);await driver.countInputTokens(body,target,1000);assert.equal(counts,4)
})
