import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { join } from 'node:path'

const execute = promisify(execFile)
const MiB = 1024 * 1024
const size = row => row.modelBytes + row.contextBytes + row.computeBytes

/** A single local adapter is unambiguous even when CUDA device ordinals are remapped. */
export function parseGpuMemory(output) {
  const lines = output.trim().split(/\r?\n/)
  const fields = lines[0].split(',').map(value => value.trim())
  if (lines.length !== 1 || fields.length !== 2 || fields.some(value => !/^\d+$/.test(value))) {
    throw new Error('Expected one NVIDIA adapter with total and free memory')
  }
  const [totalMiB, freeMiB] = fields.map(Number)
  if (!Number.isSafeInteger(totalMiB) || !totalMiB || freeMiB > totalMiB) throw new Error('Invalid GPU memory counters')
  return { totalMiB, freeMiB }
}

async function sample(signal) {
  const command = process.platform === 'win32'
    ? join(process.env.SystemRoot, 'System32', 'nvidia-smi.exe') : '/usr/bin/nvidia-smi'
  const result = await execute(command, ['--query-gpu=memory.total,memory.free', '--format=csv,noheader,nounits'],
    { windowsHide: true, timeout: 3000, maxBuffer: 4096, signal })
  return parseGpuMemory(result.stdout)
}

/** Decide only at an actual cold launch. Capacity stays identical in both modes. */
export function selectLaunch(guard, freeMiB) {
  const { reserveMiB, overheadMiB, mtp, plain } = guard
  const remaining = row => freeMiB - overheadMiB - Math.ceil(size(row) / MiB)
  const withMtpMiB = remaining(mtp)
  const usePlain = withMtpMiB < reserveMiB && plain?.id === mtp.id && size(plain) < size(mtp)
  const projectedMiB = usePlain ? remaining(plain) : withMtpMiB
  return { mode: usePlain ? 'none' : 'draft-mtp', projectedMiB, withMtpMiB,
    targetMet: projectedMiB >= reserveMiB, reserveMiB, overheadMiB, freeAtLaunchMiB: freeMiB }
}

/** Keep observations separate from launch identity. Polling cannot resize a running server. */
export function createHeadroomMonitor({ readGpuMemory = sample, now = Date.now } = {}) {
  const lifetime = new AbortController()
  let active, live, last = -Infinity, pending
  async function prepareLaunch(launch, log = () => {}) {
    active = live = undefined
    last = -Infinity
    if (!launch?.guard) return launch
    const { guard } = launch
    try {
      const { freeMiB } = await readGpuMemory(lifetime.signal)
      const decision = selectLaunch(guard, freeMiB)
      const { mode, projectedMiB, reserveMiB, targetMet } = decision
      active = { key: guard.key, decision, plain: guard.plain, usage: guard.usage }
      log('GPU launch: free=' + freeMiB + ' MiB projected=' + projectedMiB + ' MiB target=' + reserveMiB +
        ' MiB mode=' + mode + (targetMet ? '' : ' (target not achievable at this context)'))
      return { ...launch, mode }
    } catch (error) {
      lifetime.signal.throwIfAborted()
      log('GPU headroom unavailable, keeping configured mode: ' + error.message)
      return launch
    }
  }
  function observe(config) {
    const owner = active
    if (!owner || config.backendLaunch?.guard?.key !== owner.key || pending || now() - last < 15000) return
    last = now()
    pending = Promise.resolve().then(() => readGpuMemory(lifetime.signal)).then(memory => {
      if (active === owner) live = { ...memory, low: memory.freeMiB < owner.decision.reserveMiB, sampledAt: now() }
    }).catch(() => { if (active === owner) live = undefined }).finally(() => { pending = undefined })
  }
  function report(plan) {
    if (!active || plan.launchKey !== active.key) return plan
    const { decision, plain, usage } = active
    const actual = decision.mode === 'none' ? { devices: [plain], usage: { ...plan.usage, selected: usage },
      tensorBytes: 0, gpuWeightBytes: 0, extraBytesAtFullContext: 0, runtimeBytesAtFullContext: 0 } : {}
    return { ...plan, ...actual, headroom: { ...decision, live } }
  }
  return { prepareLaunch, observe, report, dispose() { active = undefined; lifetime.abort() } }
}
