# Backend protocol v1

The manager owns DSH policies, configuration, process orchestration and an OpenAI-compatible HTTP proxy. Backend plugins own engine APIs and launch-environment controls. A backend package is separately installable and publishable; the manager imports no engine implementation.

The host plugin registers an effect-owned listener:

```js
export function apply(ctx) {
  ctx.on('model-manager/backends', ({ add }) => add({
    id: 'my-engine', label: 'My engine', protocolVersion: 1,
    capabilities: {},
    async probe(config) {
      return { running: true, nCtx: null, modelIds: ['configured-model'] }
    },
  }))
}
```

`probe` receives the request's resolved configuration snapshot. `nCtx` is the normalized capacity in tokens, or null when unknown; the historical property name does not require an engine's native API to use that name. Duplicate IDs, unsupported protocol versions and absent selected plugins are refused. The built-in `external` backend uses only OpenAI-compatible `/v1/models` readiness and never claims native counting or graph support. All backend registrations disappear on plugin disposal.

Optional methods:

| Method | Meaning |
|---|---|
| `countInputTokens(body, target, timeoutMs, signal)` | Count the complete backend-ready chat payload; return a nonnegative integer. No completion inference. `target` carries host, port, protocol and headers. |
| `identity(config, signal)` | Return a stable image-pricing cache identity incorporating model/template/build/capacity facts that affect tokenization. |
| `prepareBody(body, signal, config, log)` | Apply an explicitly enabled image wire-compatibility conversion. Preserve unsupported content. |
| `setReasoningBudget(payload, tokens)` | Optional synchronous hook for ordinary replies in precise dynamic mode. Set only the native reasoning limit on the parsed outgoing payload and return true, or return false to preserve explicit controls. Keep the prompt and total output cap unchanged. |
| `prepareCheckpoint(body, entry)` | Apply schema or reasoning controls to a registered checkpoint before counting. The host validates each image description independently. |
| `prepareLaunch(launch, log)` | Resolve the opaque launch options after a previous managed server exits. Keep the advertised context and identity unchanged. Handle unavailable telemetry without blocking startup. |
| `launchEnvironment(config, inherited)` | Return a new child environment. Never mutate the host's environment. |

Capability keys are `context`, `tokenCount`, `imagePricing`, `cudaGraphs` and `pngCompatibility`. Declare only implemented methods. The manager passes normal safety reserves to ordinary requests; protected description calls keep their explicit cap, while the separately enabled compaction policy retains its flat 10% exception. Missing counting keeps the configured output limit rather than inventing an estimate.

A backend with a browser contribution publishes the same descriptive capabilities through `model-manager/backend-descriptors`, receiving `{ add(descriptor) }`. It emits `model-manager/backends-updated` when installed or removed. These UI descriptors do not authorize backend operations; the host registry remains authoritative. Backend and acceleration choices control whether CUDA controls are usable. Selecting CUDA describes the installed server build; it does not install or select that build.

The generic proxy currently fronts `/v1/*` over configurable HTTP or HTTPS. A backend speaking another generation protocol needs its own transport/adaptation; changing its startup command alone does not make that API compatible.

## Optional context planning (manager 0.7+)

`prepareModelRequest(request, {signal, log})` returns `contextSize`, no larger than the base configured capacity, and optional `configurationKey`, `launchKey`, `requireManagedLaunch`, and opaque `launch`. The manager passes the latter to `launchEnvironment` as `config.backendLaunch` and does not interpret engine fields. Probe configuration keys detect a different running mode; launch keys detect changed launch settings even when rounded contexts agree. Require-managed-launch prevents adopting an unverified foreign process. Replacement launch validation precedes stopping a healthy server.

An optional `state()` returns public diagnostics under `backendPolicy` on proxy `/health`. Capacity policies flow through prepared calls, exact metadata and catalogue lookups for explicitly configured local routes. Other providers are unaffected. Planning failures are not turned into invented estimates.
