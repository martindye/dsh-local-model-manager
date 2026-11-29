import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Config,readConfig } from '../src/config.mjs'
import { serverLaunch } from '../src/launch.mjs'

test('DSH schema defaults enable graphs and console with live launch preferences', () => {
  const config = Config({})
  assert.equal(config.disableCudaGraphs.get(), false)
  assert.equal(config.openConsole.get(), true)
  assert.equal(config.offloadDescribedImages.get(), false)
  assert.equal(config.dynamicOutputTokens.get(), false)
  assert.equal(config.compactWithoutThinking.get(), false)
  assert.equal(config.compactionTenPercent.get(), false)
  assert.equal(config.pngImageCompatibility.get(), false)
  assert.equal(Config.dict.pngImageCompatibility.meta.volatile, true)
  assert.equal(Config.dict.compactionTenPercent.meta.volatile, true)
  assert.equal(Config.dict.compactWithoutThinking.meta.volatile, true)
  assert.equal(config.outputTokenReserve.get(), 8192)
  assert.equal(config.outputTokenCeiling.get(), 65536)
  assert.equal(config.tokenCountTimeoutMs.get(), 10000)
  for (const field of ['dynamicOutputTokens', 'outputTokenReserve', 'outputTokenCeiling', 'tokenCountTimeoutMs']) assert.equal(Config.dict[field].meta.volatile, true)
  assert.equal(Config.dict.offloadDescribedImages.meta.volatile, true)
  assert.equal(Config.dict.disableCudaGraphs.meta.volatile, true)
  assert.equal(Config.dict.openConsole.meta.volatile, true)
  assert.equal(Config.dict.proxyPort.meta.volatile, undefined)
  const launch = serverLaunch({...readConfig(config),startScript:'fixture.ps1'}, 225000, { GGML_CUDA_DISABLE_GRAPHS: '1' }, 'win32')
  assert.equal(launch.options.env.GGML_CUDA_DISABLE_GRAPHS, '1','generic launcher does not modify backend-specific environment')
})

test('DSH schema accepts existing YAML settings and rejects non-boolean toggles', () => {
  const config = Config({ disableCudaGraphs: true, openConsole: false, proxyPort: 9010 })
  assert.equal(config.disableCudaGraphs.get(), true)
  assert.equal(config.openConsole.get(), false)
  assert.equal(config.proxyPort, 9010)
  assert.throws(() => Config({ disableCudaGraphs: 'false' }))
  assert.throws(() => Config({ openConsole: 'true' }))
  assert.throws(() => Config({ offloadDescribedImages: 'true' }))
  assert.throws(() => Config({ dynamicOutputTokens: 'true' }))
  assert.throws(() => Config({ outputTokenReserve: -1 }))
  assert.throws(() => Config({ outputTokenCeiling: 0 }))
  assert.equal(Config({ outputTokenReserve: 0 }).outputTokenReserve.get(), 0)
})
