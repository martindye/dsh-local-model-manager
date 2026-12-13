import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import { createLlamaCppBackend, Config } from '../backends/llama-cpp/src/index.mjs'
import { parseGpuMemory, selectLaunch, createHeadroomMonitor } from '../backends/llama-cpp/src/gpu-headroom.mjs'
import { prepareCheckpoint } from '../backends/llama-cpp/src/checkpoint.mjs'
import { createCompactionBudgetRegistry } from '../src/compaction-budget.mjs'

const MiB = 1048576
const row = (mb, id='CUDA0') => ({ id, modelBytes: 20000*MiB, contextBytes: (mb-20000)*MiB, computeBytes: 0 })
const guard = { key:'test', reserveMiB: 2048, overheadMiB: 2560, mtp: row(24656), plain: row(23356) }
const launch = { owner:'llama.cpp', mode:'draft-mtp', guard, draftTokens:2 }

test('single GPU query rejects missing, ambiguous and impossible readings', () => {
  assert.deepEqual(parseGpuMemory('32607, 1288\n'), {totalMiB:32607,freeMiB:1288})
  for (const sample of ['N/A, 1288', '0, 0', '10, 50', '32607, 1288\n32607, 6000', '20, -3']) {
    assert.throws(() => parseGpuMemory(sample))
  }
  assert.equal(Config({}).gpuReserveMiB.get(),0)
  assert.throws(() => Config({gpuReserveMiB:-1}))
})

test('at the exact target keep MTP, below it prefer a measured smaller allocation without reducing context', () => {
  const exact = 24656+2560+2048
  assert.equal(selectLaunch(guard,exact).mode,'draft-mtp')
  assert.equal(selectLaunch(guard,exact-1).mode,'none')
  assert.equal(selectLaunch(guard,exact-1).projectedMiB,2047+1300)
  assert.equal(selectLaunch(guard,exact-1301).targetMet,false)
  for (const plain of [undefined, row(22300,'CUDA1'),row(24700)]) {
    assert.equal(selectLaunch({...guard,plain},exact-1).mode,'draft-mtp')
  }
})

test('live changes report pressure with bounded polling, no change to an active launch', async t => {
  let freeMiB=30000, time=0, calls=0
  const monitor = createHeadroomMonitor({readGpuMemory:async()=>{calls++;return {totalMiB:32607,freeMiB}}, now:()=>time})
  t.after(()=>monitor.dispose())
  const approved = await monitor.prepareLaunch(launch)
  assert.equal(approved.mode,'draft-mtp')
  freeMiB=1288
  for(let n=0;n<20;n++)monitor.observe({backendLaunch:approved})
  await setImmediate()
  assert.equal(calls,2)
  assert.equal(monitor.report({launchKey:'test'}).headroom.live.low,true)
  assert.equal(monitor.report({launchKey:'other'}).headroom,undefined)
  time=16000; freeMiB=3000
  monitor.observe({backendLaunch:approved});await setImmediate()
  assert.equal(monitor.report({launchKey:'test'}).headroom.live.low,false)
  assert.equal(approved.mode,'draft-mtp')
})

test('unavailable telemetry preserves mode and explicit opt-out avoids the probe', async t=>{
  let calls=0
  const monitor=createHeadroomMonitor({readGpuMemory:async()=>{calls++;throw new Error('no GPU')}})
  t.after(()=>monitor.dispose())
  const manual={mode:'passthrough'}
  assert.equal(await monitor.prepareLaunch(manual),manual)
  assert.equal(calls,0)
  assert.equal(await monitor.prepareLaunch(launch),launch)
  assert.equal(calls,1)
})

test('same-context baseline is natively sized and cached. Metadata never polls the GPU or re-enables draft mode', async t=>{
  const probes=[],sizes=[]
  const driver=createLlamaCppBackend({enableMtp:true,mtpDraftTokens:2,gpuReserveMiB:2048,gpuOverheadMiB:2560,
    memoryEstimatorCommand:'fixture',memoryLibraryDirectory:'fixture',
    memoryProfile:{cacheTypeK:'turbo2',cacheTypeV:'turbo2',batchSize:512,uBatchSize:256,parallelSlots:1,
      gpuLayers:99,flashAttention:'on',splitMode:'none',modelPath:'fixture'}},
    {readGpuMemory:async()=>{probes.push(1);return {freeMiB:28200,totalMiB:32607}},
    estimate:async({args})=>{
      const base=Number(args[args.indexOf('--context')+1]);sizes.push(base)
      const selected=base===225000?128512:63488
      const baseline=base===225000?24656:23356
      const usage=mb=>[{id:'CUDA0',weightsBytes:20000*MiB,cacheBytes:(mb-20000)*MiB,draftCacheBytes:0,computeBytes:0,draftComputeBytes:0}]
      return {protocolVersion:1,method:'llama.cpp-no-alloc',baseContextTokens:base,contextTokens:selected,
        actualContextTokens:selected,tensorBytes:123,extraBytesAtFullContext:1000*MiB,baseline:[row(baseline)],
        mtpAtFullContext:[row(baseline+1000)],mtpAtSelectedContext:[row(baseline)],
        usage:{baseline:usage(baseline),full:usage(baseline+1000),selected:usage(baseline)}}
    }})
  t.after(()=>driver.dispose())
  const req={modelId:'vision',contextSize:225000,config:{manageServer:true,acceleration:'cuda'}}
  const plan=await driver.prepareModelRequest(req)
  assert.equal(plan.contextSize,128512)
  assert.equal(probes.length,0)
  const actual=await driver.prepareLaunch(plan.launch)
  assert.equal(actual.mode,'none')
  const env=driver.launchEnvironment({backendLaunch:actual},{LLAMA_ARG_SPEC_DRAFT_N_MAX:'2'})
  assert.equal(env.LLAMA_ARG_SPEC_TYPE,'none')
  assert.equal(env.LLAMA_ARG_SPEC_DRAFT_N_MAX,undefined)
  assert.equal((await driver.prepareModelRequest(req)).launchKey,plan.launchKey)
  assert.deepEqual(sizes,[225000,128512])
  assert.equal(probes.length,1)
  const report=driver.state().plans[0]
  assert.equal(report.contextTokens,128512)
  assert.equal(report.headroom.mode,'none')
  assert.equal(report.usage.selected[0].cacheBytes,3356*MiB)
})

test('only registered image calls get an exact JSON schema. Summary has no schema or thinking when disabled',()=>{
  const registry=createCompactionBudgetRegistry()
  const options={model:'fixture',maxTokens:2048,reasoningEffort:'off',messages:[{role:'user',content:[
    {type:'text',text:'[DSH image checkpoint unique]'}, {type:'image'}, {type:'image'}]}]}
  const wire=Buffer.from(JSON.stringify({model:options.model,max_tokens:2048,messages:options.messages,
    reasoning_effort:'low',chat_template_kwargs:{enable_thinking:true,keep:42}}))
  assert.equal(registry.match(wire),null)
  const done=registry.protect(options,128512)
  const formatted=JSON.parse(prepareCheckpoint(wire,registry.match(wire)))
  const list=formatted.response_format.json_schema.schema.properties.images
  assert.equal(list.minItems,2);assert.equal(list.maxItems,2)
  assert.deepEqual(formatted.chat_template_kwargs,{enable_thinking:false,keep:42})
  assert.equal(formatted.reasoning_effort,undefined)
  done();assert.equal(registry.match(wire),null)
  const summary=JSON.parse(prepareCheckpoint(wire,{withoutThinking:true}))
  assert.equal(summary.response_format,undefined)
  assert.equal(summary.chat_template_kwargs.enable_thinking,false)
  assert.equal(JSON.parse(wire).chat_template_kwargs.enable_thinking,true)
})
