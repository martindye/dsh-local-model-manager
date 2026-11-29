import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createBackendResolver,EXTERNAL_BACKEND} from '../src/backends.mjs'
import {createLlamaCppBackend} from '../backends/llama-cpp/src/index.mjs'
import {Config,readConfig} from '../src/config.mjs'

test('external mode works without a backend plugin; missing and duplicate drivers fail explicitly',async()=>{
  assert.equal(await createBackendResolver({parallel:async()=>{}},{backend:'external'})(),EXTERNAL_BACKEND)
  await assert.rejects(createBackendResolver({parallel:async()=>{}},{backend:'missing'})(),/not installed/)
  await assert.rejects(createBackendResolver({parallel:async(_event,r)=>{r.add(EXTERNAL_BACKEND)}},{backend:'external'})(),/Duplicate/)
})
test('backend registration accepts a non-llama driver without requiring native counting',async()=>{
  const other={id:'another-engine',protocolVersion:1,probe:async()=>({running:true,nCtx:4096,modelIds:['other']}),capabilities:{}}
  assert.equal(await createBackendResolver({parallel:async(_,r)=>r.add(other)},{backend:'another-engine'})(),other)
})
test('CUDA environment changes belong to the backend and require explicit CUDA acceleration',()=>{
  const driver=createLlamaCppBackend(),env={GGML_CUDA_DISABLE_GRAPHS:'1',KEEP:'yes'}
  assert.equal(driver.launchEnvironment({acceleration:'cuda',disableCudaGraphs:false},env).GGML_CUDA_DISABLE_GRAPHS,undefined)
  assert.equal(driver.launchEnvironment({acceleration:'cpu',disableCudaGraphs:false},env).GGML_CUDA_DISABLE_GRAPHS,'1')
  assert.equal(env.GGML_CUDA_DISABLE_GRAPHS,'1')
})
test('launch settings are volatile, neutral and snapshot to ordinary values',()=>{
  const config=Config({startScript:'fixture.ps1',backend:'llama.cpp'})
  assert.equal(readConfig(config).startScript,'fixture.ps1');assert.equal(readConfig(config).backend,'llama.cpp')
  const defaults=readConfig(Config({}));assert.equal(defaults.defaultContextSize,8192);assert.equal(defaults.startScript,'');assert.equal(defaults.manageServer,false)
  for(const key of ['backend','startScript','stopScript','modelProfiles','automaticImageDescriptions'])assert.equal(Config.dict[key].meta.volatile,true)
  assert.equal(defaults.automaticImageDescriptions,false);assert.equal(defaults.imageAwareRetention,false)
})
