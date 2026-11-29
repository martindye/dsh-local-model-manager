import Schema from '@deepseek-ai/schemastery'
import { homedir } from 'node:os'

const USER_DIR = homedir().replaceAll('\\', '/')

/** Startup defaults; graph and console preferences remain live references. */
export const DEFAULTS = {
  proxyHost: '127.0.0.1',
  proxyPort: 8081,
  targetHost: '127.0.0.1',
  targetPort: 8080,
  settingsPath: '',
  backend: 'external',
  acceleration: 'auto',
  targetProtocol: 'http:',
  startScript: '',
  stopScript: '',
  logPath: `${USER_DIR}/.dsh/logs/local-model.log`,
  defaultContextSize: 8192,
  startTimeoutMs: 420000,
  pollMs: 2000,
  keepAliveMs: 15000,
  maxBodyBytes: 50 * 1024 * 1024,
  disableCudaGraphs: false,
  openConsole: true,
  offloadDescribedImages: false,
  imageAwareRetention: false,
  automaticImageDescriptions: false,
  imageDescriptionProvider: '',
  imageDescriptionModel: '',
  imageDescriptionMaxTokens: 2048,
  imageDescriptionMaxChars: 4000,
  imageDescriptionBatchSize: 1,
  imageDescriptionTimeoutMs: 60000,
  imageDescriptionWithoutThinking: true,
  imageDescriptionContextChars: 2048,
  imageReleaseTiming: 'compaction',
  imageRetentionCount: 0,
  cacheAwarePruning: false,
  minimumPruneSavings: 8192,
  dynamicOutputTokens: false,
  preciseCompactionBudget: false,
  compactionReplyTokens: 4096,
  compactWithoutThinking: false,
  compactionTenPercent: false,
  pngImageCompatibility: false,
  outputTokenReserve: 8192,
  outputTokenCeiling: 65536,
  tokenCountTimeoutMs: 10000,
  manageServer: false,
  startCommand: '',
  stopCommand: '',
  commandCwd: '',
  terminalCommand: '',
  modelPath: '',
  projectorPath: '',
  servedModel: '',
  defaultModel: '',
  commandLogPath: `${USER_DIR}/.dsh/logs/llama-server.log`,
  targetApiKey: '',
  stopTimeoutMs: 20000,
  probeTimeoutMs: 4000,
  contextRounding: 4096,
}

const fields = Object.fromEntries(Object.entries(DEFAULTS).map(([key, value]) => {
  const schema = typeof value === 'boolean' ? Schema.boolean()
    : typeof value === 'number' ? Schema.number().min(1).step(1)
      : Schema.string()
  return [key, schema.default(value)]
}))
fields.disableCudaGraphs = fields.disableCudaGraphs.volatile()
fields.openConsole = fields.openConsole.volatile()
fields.offloadDescribedImages = fields.offloadDescribedImages.volatile()
for (const key of ['imageAwareRetention','automaticImageDescriptions','imageDescriptionProvider','imageDescriptionModel','imageDescriptionMaxTokens','imageDescriptionMaxChars','imageDescriptionBatchSize','imageReleaseTiming','imageRetentionCount','cacheAwarePruning','minimumPruneSavings']) fields[key] = fields[key].volatile()
for (const key of ['imageDescriptionTimeoutMs','imageDescriptionWithoutThinking','imageDescriptionContextChars','preciseCompactionBudget','compactionReplyTokens']) fields[key] = fields[key].volatile()
fields.imageRetentionCount = Schema.number().min(0).step(1).default(0).volatile()
fields.imageReleaseTiming = Schema.union(['immediate','compaction']).default('compaction').volatile()
fields.targetProtocol = Schema.union(['http:','https:']).default('http:')
fields.acceleration = Schema.union(['auto','cuda','cpu','other']).default('auto')
fields.dynamicOutputTokens = fields.dynamicOutputTokens.volatile()
fields.compactWithoutThinking = fields.compactWithoutThinking.volatile()
fields.compactionTenPercent = fields.compactionTenPercent.volatile()
fields.pngImageCompatibility = fields.pngImageCompatibility.volatile()
fields.outputTokenReserve = Schema.number().min(0).step(1).default(DEFAULTS.outputTokenReserve).volatile()
fields.outputTokenCeiling = fields.outputTokenCeiling.volatile()
fields.tokenCountTimeoutMs = fields.tokenCountTimeoutMs.volatile()
fields.targetApiKey = fields.targetApiKey.role('secret')
fields.startArgs = Schema.array(Schema.string().required()).default([])
fields.stopArgs = Schema.array(Schema.string().required()).default([])
fields.terminalArgs = Schema.array(Schema.string().required()).default(['-e', '{command}', '{args}'])
fields.commandEnv = Schema.dict(Schema.string().required()).default({}).role('secret')
fields.modelContexts = Schema.dict(Schema.number().min(1).step(1).required()).default({})
fields.modelProfiles = Schema.dict(Schema.object({
  contextSize: Schema.number().min(1).step(1),
  modelPath: Schema.string(),
  projectorPath: Schema.string(),
  servedModel: Schema.string(),
  startCommand: Schema.string(),
  startArgs: Schema.array(Schema.string().required()),
})).default({})

// Launch and remote-target edits apply at request/launch boundaries, never by reloading an active policy hook.
for (const key of ['backend','acceleration','targetProtocol','targetHost','targetPort','startScript','stopScript','startCommand','startArgs','stopCommand','stopArgs','commandCwd','terminalCommand','terminalArgs','modelPath','projectorPath','servedModel','defaultModel','defaultContextSize','manageServer','modelContexts','modelProfiles']) fields[key] = fields[key].volatile()

export function readConfig(config) {
  return Object.fromEntries(Object.entries(config).map(([key,item])=>[key,typeof item?.get==='function'?item.get():item]))
}

/** DSH settings form: editing launch preferences does not remount the proxy. */
export const Config = Schema.object(fields)
