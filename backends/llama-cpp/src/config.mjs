import Schema from '@deepseek-ai/schemastery'

export const DEFAULT_PROFILE={modelPath:'',cacheTypeK:'f16',cacheTypeV:'f16',batchSize:512,uBatchSize:256,parallelSlots:1,gpuLayers:-1,flashAttention:'auto',splitMode:'none',mainGpu:0,tensorSplit:[],environment:{}}
const profile=Schema.object({
  modelPath:Schema.string(),cacheTypeK:Schema.string(),cacheTypeV:Schema.string(),
  batchSize:Schema.number().min(1).step(1),uBatchSize:Schema.number().min(1).step(1),
  parallelSlots:Schema.number().min(1).step(1),gpuLayers:Schema.number().min(-1).step(1),
  flashAttention:Schema.union(['on','off','auto']),splitMode:Schema.union(['none','layer','row']),
  mainGpu:Schema.number().min(0).step(1),tensorSplit:Schema.array(Schema.number().min(0)),
  environment:Schema.dict(Schema.string()),
})
const modelProfile=Schema.object({...profile.dict,enableMtp:Schema.boolean()})
export const Config=Schema.object({
  tokenCountCacheEntries:Schema.number().min(0).max(4096).step(1).default(128),
  enableMtp:Schema.boolean().default(false).volatile(),
  gpuReserveMiB:Schema.number().min(0).max(1048576).step(1).default(0).volatile(),
  gpuOverheadMiB:Schema.number().min(0).max(1048576).step(1).default(0).volatile(),
  mtpDraftTokens:Schema.number().min(1).max(16).step(1).default(2).volatile(),
  memoryEstimatorCommand:Schema.string().default('').volatile(),
  memoryLibraryDirectory:Schema.string().default('').volatile(),
  memoryProfile:profile.default({}).volatile(),
  memoryProfiles:Schema.dict(modelProfile).default({}).volatile(),
  memoryTimeoutMs:Schema.number().min(1000).step(1).default(30000).volatile(),
})
export const readConfig=config=>Object.fromEntries(Object.entries(config).map(([key,value])=>[key,typeof value?.get==='function'?value.get():value]))
