import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createModelProxy} from '../src/proxy.mjs'
test('disposal waits for an in-flight listen and leaves no listening socket',async()=>{
  const proxy=createModelProxy({proxyPort:0,logPath:''},{log:()=>{}})
  const opening=proxy.listen();await proxy.close();await opening;assert.equal(proxy.server.listening,false)
})
