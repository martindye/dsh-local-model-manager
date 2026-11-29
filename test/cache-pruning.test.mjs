import {test} from 'node:test'
import assert from 'node:assert/strict'
import {installCacheAwarePruning} from '../src/cache-pruning.mjs'

function fixture(savings=100){
  const handlers={},cleanup=[];let calls=0
  const original=function(){calls++;return{pruned:[1],charsRemoved:savings}}
  const pruner={pruneSession:original,pruneContent:()=>[{type:'text',text:'short'}]}
  const meter={estimateMessage:m=>m.content[0].text.length}
  const session={surface:{nodes:[0]},eventAt:()=>({type:'tool/result'}),deriveEventMessage:()=>({content:[{type:'text',text:'x'.repeat(savings+5)}]})}
  const agent={session,ctx:{get:key=>key==='toolResultPruner'?pruner:meter}}
  const config={cacheAwarePruning:true,minimumPruneSavings:8192}
  installCacheAwarePruning({on:(name,fn)=>handlers[name]=fn,effect:fn=>cleanup.push(fn())},config)
  return{agent,pruner,original,config,cleanup,run:fn=>handlers['agent/pre-step']({agent},fn),get calls(){return calls}}
}
test('small pressure trims defer to compaction; explicit or overflow calls outside the pre-step chain delegate',async()=>{
  const f=fixture();await f.run(async()=>assert.deepEqual(f.pruner.pruneSession(f.agent.session),{pruned:[],charsRemoved:0}));assert.equal(f.calls,0)
  f.pruner.pruneSession(f.agent.session);assert.equal(f.calls,1)
  for(const dispose of f.cleanup)dispose();assert.equal(f.pruner.pruneSession,f.original)
})
test('large savings and disabled mode preserve original pruning; failures leave no active session mark',async()=>{
  const f=fixture(20000);await f.run(async()=>f.pruner.pruneSession(f.agent.session));assert.equal(f.calls,1)
  await assert.rejects(f.run(async()=>{throw new Error('chain failed')}));f.pruner.pruneSession(f.agent.session);assert.equal(f.calls,2)
  f.config.cacheAwarePruning=false;await f.run(async()=>f.pruner.pruneSession(f.agent.session));assert.equal(f.calls,3)
})
