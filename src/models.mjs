import { readFileSync } from 'node:fs'
import { parse } from 'yaml'

/** Read model context entries in YAML/JSON, including quoted ids and aliases. */
function modelFieldFromSettings(settingsPath, modelId, field) {
  if (!settingsPath || !modelId) return null
  let document
  try {
    document = parse(readFileSync(settingsPath, 'utf8'), {
      maxAliasCount: 100, logLevel: 'silent',
      // DSH expression tags remain opaque data; never execute profile code.
      customTags: [{ tag: 'tag:yaml.org,2002:js', resolve: value => ({ __jsExpr: value }) }],
    })
  } catch (error) { return null }
  const seen = new Set(), candidates = new Set()
  const visit = (node) => {
    if (!node || typeof node !== 'object' || seen.has(node)) return null
    seen.add(node)
    if (node.id === modelId && Number.isSafeInteger(node[field]) && node[field] > 0) candidates.add(node[field])
    for (const value of Object.values(node)) {
      const context = visit(value)
      // All matches are surveyed so duplicate ids cannot silently select another provider.
    }
    return null
  }
  visit(document)
  return candidates.size === 1 ? [...candidates][0] : null
}

/** Read the context window declared for one dropdown entry. */
export function contextFromSettings(settingsPath, modelId) {
  return modelFieldFromSettings(settingsPath, modelId, 'contextWindow')
}

/** Distinguish the model's configured output default from smaller auxiliary caps. */
export function outputLimitFromSettings(settingsPath, modelId) {
  return modelFieldFromSettings(settingsPath, modelId, 'maxTokens')
}

/** Resolve one dropdown entry using explicit profiles and neutral fallback settings. */
export function modelRequest(config, modelId) {
  modelId ||= config.defaultModel || ''
  const profile = modelId && Object.hasOwn(config.modelProfiles ?? {}, modelId) ? config.modelProfiles[modelId] : null
  const effective = profile ? { ...config, ...Object.fromEntries(Object.entries(profile).filter(([, value]) => value !== undefined)) } : config
  const configuredContext = modelId && Object.hasOwn(config.modelContexts ?? {}, modelId) ? config.modelContexts[modelId] : null
  const contextSize = profile?.contextSize ?? configuredContext ?? contextFromSettings(config.settingsPath, modelId) ?? config.defaultContextSize
  if (!Number.isSafeInteger(contextSize) || contextSize <= 0) throw new Error('Requested context must be a positive safe integer')
  const servedModel = profile?.servedModel || (profile?.modelPath ? modelId : effective.servedModel || '')
  if (profile?.modelPath && !effective.startCommand) throw new Error('modelProfiles with modelPath require startCommand/startArgs')
  return { config: { ...effective, servedModel }, contextSize, modelId: modelId || '', servedModel }
}
