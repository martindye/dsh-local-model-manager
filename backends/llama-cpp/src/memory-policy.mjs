import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {readFile,stat} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {basename,dirname,isAbsolute,join} from 'node:path'
import {DEFAULT_PROFILE,readConfig} from './config.mjs'

const execute=promisify(execFile)
const total=row=>row.modelBytes+row.contextBytes+row.computeBytes
const integer=n=>Number.isSafeInteger(n)&&n>=0
const flagMap={'-ctk':'cacheTypeK','--cache-type-k':'cacheTypeK','-ctv':'cacheTypeV','--cache-type-v':'cacheTypeV','-b':'batchSize','--batch-size':'batchSize','-ub':'uBatchSize','--ubatch-size':'uBatchSize','-np':'parallelSlots','--parallel':'parallelSlots','-ngl':'gpuLayers','--n-gpu-layers':'gpuLayers','-fa':'flashAttention','--flash-attn':'flashAttention','-sm':'splitMode','--split-mode':'splitMode','-mg':'mainGpu','--main-gpu':'mainGpu','-ts':'tensorSplit','--tensor-split':'tensorSplit'}
const numeric=new Set(['batchSize','uBatchSize','parallelSlots','gpuLayers','mainGpu'])
const speculative=args=>args.some(arg=>/^--spec-(type|draft-n-max)(=|$)/.test(arg))

/** Validate the native report, including each GPU's original allocation budget. */
export function validateMemoryPlan(plan,base,{requireGpu=true}={}){
  if(!plan||plan.protocolVersion!==1||plan.method!=='llama.cpp-no-alloc'||plan.baseContextTokens!==base||!integer(plan.contextTokens)||plan.contextTokens<1||plan.contextTokens>base||!integer(plan.actualContextTokens)||plan.actualContextTokens<plan.contextTokens||!integer(plan.tensorBytes)||!integer(plan.extraBytesAtFullContext))throw new Error('Memory estimator returned an invalid context or byte count')
  const rows=key=>{
    if(!Array.isArray(plan[key])||(requireGpu&&plan[key].length===0))throw new Error('Memory estimator did not report the requested GPU allocation')
    const map=new Map()
    for(const row of plan[key]){
      if(!row||typeof row.id!=='string'||!row.id||map.has(row.id)||!['modelBytes','contextBytes','computeBytes'].every(key=>integer(row[key])))throw new Error('Memory estimator returned invalid device data')
      map.set(row.id,row)
    }
    return map
  }
  const baseline=rows('baseline'),full=rows('mtpAtFullContext'),chosen=rows('mtpAtSelectedContext')
  for(const [name,totals] of [['baseline',baseline],['full',full],['selected',chosen]]){
    const usage=plan.usage?.[name]
    if(!Array.isArray(usage)||usage.length!==totals.size)throw new Error('Memory estimator did not provide the usage breakdown')
    const ids=new Set()
    for(const row of usage){
      if(!row||ids.has(row.id)||!['weightsBytes','cacheBytes','draftCacheBytes','computeBytes','draftComputeBytes'].every(key=>integer(row[key])))throw new Error('Invalid memory usage breakdown')
      ids.add(row.id);const expected=totals.get(row.id)
      if(!expected||row.weightsBytes!==expected.modelBytes||row.cacheBytes+row.draftCacheBytes!==expected.contextBytes||row.computeBytes+row.draftComputeBytes!==expected.computeBytes)throw new Error('Memory usage breakdown does not match its totals')
    }
  }
  if([...full.keys()].some(id=>!baseline.has(id))||[...chosen].some(([id,row])=>!baseline.has(id)||total(row)>total(baseline.get(id))))throw new Error('Calculated MTP allocation exceeds an original per-device budget')
  const extra=[...full.values()].reduce((sum,row)=>sum+total(row),0)-[...baseline.values()].reduce((sum,row)=>sum+total(row),0)
  if(extra!==plan.extraBytesAtFullContext)throw new Error('Memory estimator totals do not agree')
  return plan
}

export function memoryProfile(settings,request){
  const override=settings.memoryProfiles?.[request.modelId]??{}
  if(!request.config.startCommand&&!Object.keys(settings.memoryProfile??{}).length&&!Object.keys(override).length)throw new Error('Set the backend memory profile to match your startup script before enabling MTP')
  const profile={...DEFAULT_PROFILE,...settings.memoryProfile,...override,environment:{...settings.memoryProfile?.environment,...override.environment}}
  const supplied=new Set(Object.keys({...settings.memoryProfile,...override}))
  for(const name of Object.keys(profile.environment))if(!/^(GGML|TURBO)_[A-Z0-9_]+$/.test(name))throw new Error('Memory profile environment accepts GGML_ and TURBO_ engine controls only')
  const args=request.config.startArgs??[]
  if(args.some(arg=>/^(--lora(?:-scaled)?|--override-tensor|-ot|--override-kv|--cpu-moe|--n-cpu-moe|--moe-cache|--no-kv-offload|--no-op-offload|--no-repack|--no-host|--kv-unified|--no-kv-unified|--device|-dev)(=|$)/.test(arg)))throw new Error('This launcher uses memory overrides not supported by the reference estimator')
  for(let i=0;i<args.length;i++){
    const [flag,inline]=args[i].split('=',2),field=flagMap[flag]
    if(!field)continue
    const value=inline??args[++i]
    if(value===undefined||value.includes('{'))throw new Error('Memory-sensitive launch arguments must have explicit values')
    profile[field]=numeric.has(field)?Number(value):field==='tensorSplit'?value.split(',').map(Number):value
    supplied.add(field)
  }
  const missing=['cacheTypeK','cacheTypeV','batchSize','uBatchSize','parallelSlots','gpuLayers','flashAttention','splitMode'].filter(field=>!supplied.has(field))
  if(missing.length)throw new Error('The memory profile must specify the launcher settings: '+missing.join(', '))
  for(const field of ['batchSize','uBatchSize','parallelSlots'])if(!Number.isSafeInteger(profile[field])||profile[field]<1)throw new Error('Invalid memory profile '+field)
  if(profile.parallelSlots!==1)throw new Error('Managed MTP memory sizing currently requires a single server slot')
  if(!Number.isSafeInteger(profile.gpuLayers)||profile.gpuLayers< -1||!Number.isSafeInteger(profile.mainGpu)||profile.mainGpu<0)throw new Error('Invalid GPU placement in memory profile')
  if(!['on','off','auto'].includes(profile.flashAttention)||!['none','layer','row'].includes(profile.splitMode)||!Array.isArray(profile.tensorSplit)||profile.tensorSplit.some(n=>!Number.isFinite(n)||n<0))throw new Error('Invalid attention or device split in memory profile')
  return profile
}

/** Engine-owned MTP settings, version-bound native planning and bounded caching. */
export function createMemoryPolicy(config={},dependencies={}){
  const reports=new Map(),cache=new Map(),lifetime=new AbortController();let tail=Promise.resolve(),verifiedStamp,lastError
  const current=()=>readConfig(config)
  const state=()=>({feature:'embedded-mtp',enabled:current().enableMtp===true,method:'llama.cpp-no-alloc',plans:[...reports.values()],error:lastError})
  const fingerprint=async(command,libraryDirectory,modelPath)=>{
    if(!isAbsolute(command)||!isAbsolute(libraryDirectory)||!isAbsolute(modelPath))throw new Error('Memory estimator, engine library directory and GGUF paths must be absolute')
    const sidecar=command+'.engine.json'
    const manifest=JSON.parse(await readFile(sidecar,'utf8'))
    if(manifest.protocolVersion!==1||typeof manifest.engineCommit!=='string'||!manifest.libraryHashes||typeof manifest.binarySha256!=='string')throw new Error('Invalid estimator engine manifest')
    const split=basename(modelPath).match(/^(.*)-(\d{5})-of-(\d{5})\.gguf$/i)
    if(split&&(Number(split[3])<1||Number(split[3])>4096))throw new Error('Invalid GGUF split count')
    const modelFiles=split?Array.from({length:Number(split[3])},(_,i)=>join(dirname(modelPath),`${split[1]}-${String(i+1).padStart(5,'0')}-of-${split[3]}.gguf`)):[modelPath]
    const files=[command,sidecar,...modelFiles,...Object.keys(manifest.libraryHashes).map(name=>{
      if(basename(name)!==name)throw new Error('Invalid library filename in estimator manifest')
      return join(libraryDirectory,name)
    })]
    const stamps=await Promise.all(files.map(async path=>{const info=await stat(path);if(!info.isFile())throw new Error('Estimator input is not a file');return [path,info.size,info.mtimeMs]}))
    const stamp=JSON.stringify(stamps)
    if(verifiedStamp!==stamp){
      const checks=[[command,manifest.binarySha256],...Object.entries(manifest.libraryHashes).map(([name,hash])=>[join(libraryDirectory,name),hash])]
      for(const [path,hash] of checks)if(createHash('sha256').update(await readFile(path)).digest('hex')!==hash)throw new Error('Estimator and installed engine do not match; rebuild the estimator for this exact library build')
      verifiedStamp=stamp
    }
    return {stamp,manifest}
  }
  const prepare=async(request,{signal,log=()=>{}}={})=>{
    signal?.throwIfAborted();lifetime.signal.throwIfAborted()
    const settings=current(),enabled=(settings.memoryProfiles?.[request.modelId]?.enableMtp??settings.enableMtp)===true
    const manual=speculative(request.config.startArgs??[])||Object.hasOwn(request.config.commandEnv??{},'LLAMA_ARG_SPEC_TYPE')
    if(!enabled)return {contextSize:request.contextSize,configurationKey:manual?undefined:'llama.cpp:spec:none',launchKey:manual?undefined:'llama.cpp:spec:none',launch:{owner:'llama.cpp',mode:manual?'passthrough':'none'}}
    if(request.config.manageServer!==true)throw new Error('Embedded MTP requires managed model startup')
    if(manual||Object.hasOwn(request.config.commandEnv??{},'LLAMA_ARG_SPEC_DRAFT_N_MAX'))throw new Error('Remove manual speculative decoding arguments/environment before using managed MTP')
    if(!settings.memoryEstimatorCommand||!settings.memoryLibraryDirectory)throw new Error('Configure the llama.cpp memory estimator and matching engine libraries before enabling MTP')
    const profile=memoryProfile(settings,request),modelPath=request.config.modelPath||profile.modelPath
    if(!modelPath)throw new Error('Set a GGUF path in the model profile or backend memory profile; script paths are never guessed')
    const drafts=settings.mtpDraftTokens??2
    if(!Number.isSafeInteger(drafts)||drafts<1||drafts>16)throw new Error('MTP draft tokens must be from 1 to 16')
    const identity=dependencies.estimate?{stamp:'fixture',manifest:{engineCommit:'fixture'}}:await fingerprint(settings.memoryEstimatorCommand,settings.memoryLibraryDirectory,modelPath)
    const reserveMiB=settings.gpuReserveMiB??0,overheadMiB=settings.gpuOverheadMiB??0
    if (![reserveMiB, overheadMiB].every(integer)) throw new Error('Invalid GPU memory margin')
    const guarded = request.config.acceleration === 'cuda' && profile.gpuLayers !== 0 && reserveMiB > 0
    const key=JSON.stringify([identity.stamp,profile,request.contextSize,drafts,request.config.disableCudaGraphs,request.config.commandEnv,
      ...(guarded ? [reserveMiB, overheadMiB] : [])])
    if(!cache.has(key)){
      const operation=tail.catch(()=>{}).then(async()=>{
        lifetime.signal.throwIfAborted()
        const planningSignal=AbortSignal.any([lifetime.signal,AbortSignal.timeout(settings.memoryTimeoutMs??30000)])
        const args=['--library-dir',settings.memoryLibraryDirectory,'--model',modelPath,'--context',String(request.contextSize),'--cache-k',profile.cacheTypeK,'--cache-v',profile.cacheTypeV,'--batch',String(profile.batchSize),'--ubatch',String(profile.uBatchSize),'--parallel',String(profile.parallelSlots),'--gpu-layers',String(profile.gpuLayers),'--drafts',String(drafts),'--flash-attn',profile.flashAttention,'--split-mode',profile.splitMode,'--main-gpu',String(profile.mainGpu),...(profile.tensorSplit.length?['--tensor-split',profile.tensorSplit.join(',')]:[])]
        let env={...process.env}
        if(request.config.acceleration==='cuda'){
          if(request.config.disableCudaGraphs)env.GGML_CUDA_DISABLE_GRAPHS='1';else delete env.GGML_CUDA_DISABLE_GRAPHS
        }
        env={...env,...request.config.commandEnv,...profile.environment}
        const estimate = async tokens => {
          const params = [...args]
          params[params.indexOf('--context') + 1] = String(tokens)
          const result = dependencies.estimate
            ? await dependencies.estimate({args:params,env,request,profile,drafts,signal:planningSignal})
            : JSON.parse((await execute(settings.memoryEstimatorCommand,params,{windowsHide:true,shell:false,env,
              timeout:settings.memoryTimeoutMs??30000,maxBuffer:1024*1024,signal:planningSignal})).stdout)
          if(!dependencies.estimate&&result.engineCommit!==identity.manifest.engineCommit)throw new Error('Estimator report has the wrong engine identity')
          return validateMemoryPlan(result,tokens,{requireGpu:profile.gpuLayers!==0})
        }
        const plan = await estimate(request.contextSize)
        if (!guarded || plan.mtpAtSelectedContext.length !== 1) return { plan }
        const mtp = plan.mtpAtSelectedContext[0]
        // Use a second native baseline at the SAME context. Never guess savings
        // by scaling cache bytes or by silently reducing the task's token limit.
        let alternate
        try {
          alternate = plan.contextTokens === request.contextSize ? plan : await estimate(plan.contextTokens)
        } catch (error) {
          lifetime.signal.throwIfAborted()
          log('Same-context baseline unavailable, keeping MTP: ' + error.message)
        }
        const plain = alternate?.baseline.length === 1 ? alternate.baseline[0] : undefined
        return { plan, guard: { reserveMiB, overheadMiB, mtp, plain, usage: alternate?.usage.baseline } }
      })
      cache.set(key,operation);tail=operation
      if(cache.size>32)cache.delete(cache.keys().next().value)
      operation.catch(error=>{cache.delete(key);lastError=error.message})
    }
    const {plan,guard}=await cache.get(key)
    signal?.throwIfAborted();lastError=undefined
    const gpuWeights=plan.mtpAtFullContext.reduce((sum,row)=>sum+row.modelBytes,0)-plan.baseline.reduce((sum,row)=>sum+row.modelBytes,0)
    const launchKey='llama.cpp:mtp:'+drafts+':'+createHash('sha256').update(key).digest('hex')
    const report={launchKey,modelId:request.modelId,baseContextTokens:request.contextSize,contextTokens:plan.contextTokens,tensorBytes:plan.tensorBytes,gpuWeightBytes:gpuWeights,extraBytesAtFullContext:plan.extraBytesAtFullContext,runtimeBytesAtFullContext:plan.extraBytesAtFullContext-gpuWeights,devices:plan.mtpAtSelectedContext,usage:plan.usage,time:new Date().toISOString()}
    reports.set(JSON.stringify([request.modelId,launchKey]),report)
    while(reports.size>32)reports.delete(reports.keys().next().value)
    log(`llama.cpp MTP calculation: model=${request.modelId||'(default)'} tensors=${plan.tensorBytes} extra_gpu=${plan.extraBytesAtFullContext} base_context=${request.contextSize} context=${plan.contextTokens}`)
    return {contextSize:plan.contextTokens,configurationKey:'llama.cpp:spec:draft-mtp',launchKey,requireManagedLaunch:true,launch:{owner:'llama.cpp',mode:'draft-mtp',draftTokens:drafts,...(guard?{guard:{...guard,key:launchKey}}:{})}}
  }
  return {prepare:async(...args)=>{try{return await prepare(...args)}catch(error){lastError=error.message;throw error}},state,dispose:()=>{lifetime.abort();cache.clear();reports.clear()}}
}
