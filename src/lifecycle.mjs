import { readConfig } from './config.mjs'
import { EXTERNAL_BACKEND } from './backends.mjs'
import { spawn } from 'node:child_process'
import { openSync, closeSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { serverLaunch, serverStop, launchPreferences } from './launch.mjs'

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms))

/** One backend per plugin instance; injected dependencies keep tests isolated. */
export class ModelLifecycle {
  constructor(config, log = () => {}, dependencies = {}) {
    this.config = config
    this.log = log
    this.spawn = dependencies.spawn ?? spawn
    this.platform = dependencies.platform ?? process.platform
    this.environment = dependencies.environment ?? process.env
    this.getBackend = dependencies.getBackend ?? (async () => EXTERNAL_BACKEND)
    this.probe = dependencies.probe ?? (async (snapshot = readConfig(this.config)) => (await this.getBackend(snapshot)).probe(snapshot))
    this.sleep = dependencies.sleep ?? sleep
    this.now = dependencies.now ?? Date.now
    /**
     * What the manager is doing right now, for readers that cannot ask the
     * server itself (e.g. the dial while the server is cold-starting):
     * 'idle' (nothing launched yet), 'starting' (launch in flight, holding
     * any request that arrived), 'ready' (a matching server is serving).
     */
    this.state = { kind: 'idle', since: this.now(), detail: '' }
    this.pending = null
    this.child = null
    this.childExitCode = null
    this.activeRequest = null
    this.disposed = false
  }

  matches(probe, request) {
    if(request.requireManagedLaunch&&!this.activeRequest)return false
    if(request.configurationKey&&probe.configurationKey&&request.configurationKey!==probe.configurationKey)return false
    if(this.activeRequest?.launchKey&&request.launchKey&&this.activeRequest.launchKey!==request.launchKey)return false
    const context = probe.nCtx == null || (request.contextSize <= probe.nCtx && probe.nCtx < request.contextSize + request.config.contextRounding)
    const model = !request.servedModel || probe.modelIds.includes(request.servedModel)
    return context && model
  }

  /** Copy of the current state, for the proxy's /health endpoint. */
  get health() {
    return { ...this.state }
  }

  setState(kind, detail = '') {
    this.state = { kind, since: this.now(), detail }
  }

  start(request, label = 'start') {
    const preferences = launchPreferences(request.config)
    const launch = serverLaunch(request.config, request.contextSize, this.launchEnvironment ? this.launchEnvironment(request.config, this.environment) : this.environment, this.platform, request.modelId)
    this.log(`starting server: ${request.config.startCommand || request.config.startScript} -ContextSize ${request.contextSize} (configuration ${request.configurationKey??'default'}, base context ${request.baseContextSize??request.contextSize}, CUDA graphs ${preferences.disableCudaGraphs ? 'disabled' : 'enabled'}, console ${preferences.openConsole ? 'visible' : 'hidden'})`)
    this.setState('starting', `${label} (context ${request.contextSize})`)
    this.childExitCode = null
    let descriptor
    let child
    try {
      if (launch.diagnosticPath) {
        mkdirSync(dirname(launch.diagnosticPath), { recursive: true, mode: 0o700 })
        descriptor = openSync(launch.diagnosticPath, 'a', 0o600)
        launch.options.stdio = ['ignore', descriptor, descriptor]
      }
      child = this.spawn(launch.command, launch.args, launch.options)
    } finally {
      if (descriptor !== undefined) closeSync(descriptor)
    }
    this.child = child
    this.activeRequest = request
    let errorTail = ''
    child.stderr?.on('data', data => { errorTail = (errorTail + String(data)).slice(-4000) })
    child.on('error', error => {
      if (this.child !== child) return
      this.childExitCode = -1
      this.log(`launcher error: ${error.message}`)
    })
    child.on('exit', code => {
      if (this.child !== child) return
      this.childExitCode = code
      this.log(`server launcher exited (code=${code})`)
      if (code !== 0 && errorTail.trim()) this.log(`launcher stderr: ${errorTail.trim()}`)
    })
    child.unref()
  }

  async waitForReady(request, label) {
    const deadline = this.now() + this.config.startTimeoutMs
    let lastLog = 0
    for (;;) {
      if (this.disposed) throw new Error('Model manager disposed while awaiting readiness')
      if (this.now() > deadline) throw new Error(`server did not become ready within ${Math.round(this.config.startTimeoutMs / 1000)}s (${label})`)
      await this.sleep(this.config.pollMs)
      const probe = await this.probe(request.config)
      if (probe.running && this.matches(probe, request)) {
        this.log(`server ready (${label}, n_ctx=${probe.nCtx})`)
        return probe
      }
      if (this.childExitCode != null && this.childExitCode !== 0) throw new Error(`server launcher exited with code ${this.childExitCode}; see ${request.config.commandLogPath || this.config.logPath}`)
      if (this.now() - lastLog > 30000) {
        this.log(`still waiting for server (${label})...`)
        lastLog = this.now()
      }
    }
  }

  async stop(request) {
    const stopping = this.activeRequest ?? request
    const launch = serverStop(stopping.config, stopping.contextSize, this.environment, this.platform, stopping.modelId)
    this.log(`stopping server via ${stopping.config.stopCommand || stopping.config.stopScript}`)
    const child = this.spawn(launch.command, launch.args, launch.options)
    let failure = null
    let exitCode = null
    child.on('error', error => { failure = error })
    child.on('exit', code => { exitCode = code })
    child.stderr?.resume()
    const deadline = this.now() + this.config.stopTimeoutMs
    try {
      for (;;) {
        if (this.disposed) throw new Error('Model manager disposed while awaiting stop')
        await this.sleep(Math.min(1000, this.config.pollMs))
        const probe = await this.probe(stopping.config)
        if (!probe.running) return
        if (failure) throw new Error(`Stop command failed: ${failure.message}; no replacement was started`)
        if (exitCode != null && exitCode !== 0) throw new Error(`Stop command exited with code ${exitCode}; no replacement was started`)
        if (this.now() > deadline) throw new Error('Server did not stop before stopTimeoutMs; no replacement was started')
      }
    } finally {
      if (child.exitCode === null && !child.killed) child.kill()
    }
  }

  async ensure(request) {
    // A concurrent request must re-check its own context/model after a launch.
    while (this.pending) await this.pending
    if (this.disposed) throw new Error('Model manager has been disposed')
    const operation = this.ensureOnce(request)
    this.pending = operation
    try {
      const result = await operation
      this.setState('ready')
      return result
    } catch (error) {
      // A failed launch leaves no server: report idle (the dial falls back
      // to "down") instead of a stale "starting".
      if (this.state.kind === 'starting') this.setState('idle', String(error.message ?? error))
      throw error
    } finally { if (this.pending === operation) this.pending = null }
  }

  async launchManaged(request, driver, label) {
    // Sample available resources once the old process has exited. The backend
    // may change launch options only, never the capacity promised to DSH.
    if (driver.prepareLaunch) {
      const backendLaunch = await driver.prepareLaunch(request.config.backendLaunch, this.log)
      request = { ...request, config: { ...request.config, backendLaunch } }
    }
    if (this.disposed) throw new Error('Model manager disposed before launch')
    this.start(request, label)
    return this.waitForReady(request, label)
  }

  async ensureOnce(request) {
    const driver = await this.getBackend(request.config)
    this.launchEnvironment = driver.launchEnvironment
    const probe = await this.probe(request.config)
    if (!request.config.manageServer) {
      if (!probe.running) throw new Error('Externally managed model server is unavailable; no launch was attempted')
      if (request.servedModel && !probe.modelIds.includes(request.servedModel)) throw new Error('Externally managed server is not serving the requested model; no restart was attempted')
      return probe
    }
    if (!probe.running) {
      this.log(`server not running â€” starting with -ContextSize ${request.contextSize}`)
      return this.launchManaged(request, driver, 'cold start')
    }
    if (!this.matches(probe, request)) {
      // Validate the replacement before stopping a healthy existing process.
      serverLaunch(request.config,request.contextSize,this.launchEnvironment?this.launchEnvironment(request.config,this.environment):this.environment,this.platform,request.modelId)
      this.log(`model/context mismatch: running n_ctx=${probe.nCtx}, requested ${request.contextSize} â€” restarting to match`)
      await this.stop(request)
      return this.launchManaged(request, driver, 'resize/model restart')
    }
    this.log(probe.nCtx == null ? `server running but n_ctx unknown â€” trusting it (requested ${request.contextSize})`
      : `server already matching (n_ctx=${probe.nCtx}, requested ${request.contextSize})`)
    return probe
  }

  /** Stop accepting work; an already launched backend survives host disposal. */
  dispose() { this.disposed = true }
}
