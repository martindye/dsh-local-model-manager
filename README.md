# DSH local model manager

Engine-specific context planning belongs to backend plugins. The manager keeps prepared calls, model metadata, compaction, output budgets and launches aligned with a backend’s calculated capacity. Embedded MTP configuration and GPU memory charts belong to **@martindye/dsh-model-backend-llama-cpp**; the manager has no MTP toggle or percentage reduction.

Public npm package: **@martindye/dsh-local-model-manager**. For llama.cpp, also install **@martindye/dsh-model-backend-llama-cpp** through DSH’s plugin manager. See [npm installation and release notes](docs/npm-release.md).

Version 0.7.6 provides generic DSH model policies and configurable local-server orchestration. Install a separate backend plugin for engine-specific capabilities. The built-in external mode fronts an already managed OpenAI-compatible server. The separately published `@martindye/dsh-model-backend-llama-cpp` supplies native llama.cpp readiness, context, token counting, image compatibility and CUDA graph controls. No DSH core or model-source patches are required.

## Setup and launch configuration

Open the plugin's Model options UI. Startup/shutdown scripts, executable and argument arrays, working directory, weights/projector paths, model aliases, context overrides and model profiles are visible and editable. No Qwen installation path is a default. Fallback context is 8,192 tokens; configure the model's actual usable capacity. Server management defaults OFF. Launch edits are saved as live settings but affect future requests/starts; they do not hot-reload the plugin or stop a currently running model. Proxy listening-port changes still require an idle reload.

Choose a backend plugin and the acceleration mode matching the installed server. Unsupported native-counting/image-pricing/PNG controls are disabled; CUDA graphs are disabled unless the backend supports them and CUDA is selected. Selecting CUDA does not install hardware libraries or change the serving executable. Configurable HTTP/HTTPS targets use normal certificate verification. Authentication can be configured with the secret `targetApiKey` field.

`startCommand` plus literal `startArgs` overrides script mode. Windows scripts receive `-ContextSize <N>`; POSIX scripts receive the size as their first positional argument. Arguments support {contextSize}, {model}, {servedModel}, {modelPath}, {projectorPath}, {host}, {port}. Custom launchers require their own explicit shutdown command before resizing. Shutdown commands must target only the selected server. See [portable setup](docs/portable-setup.md).

## Image descriptions and release

**Release images after description** offers the manual `offload_described_images` action. **Automatically describe images before release** is a separate, default-OFF option that requires no voluntary housekeeping call. It runs a description checkpoint through a DSH vision route, commits image-linked observations as visible conversation context, then appends DSH's standard `image/offload` event. Failed, empty, malformed, cancelled, token-truncated or unsaved descriptions retain their images. Original files remain available for rereading; later reads introduce separate occurrences.

Automatic checkpoints default to **compaction timing** to coordinate with a history rewrite already taking place. For compaction calls, completed descriptions are committed through DSH's existing `compaction/summary-error` recovery seam. The engine refreshes its captured history before generating the summary, so image release does not invalidate an already-generated summary. Eligible image batches are processed within the same compaction transaction; pinned recent images remain available. Descriptions are appended outside the selected prefix. This applies to pressure, overflow and manual compaction without changing DSH's stability checks.

Checkpoints prioritise retained images outside the summary prefix, which would otherwise remain as visual context. Ordinary-request timing releases earlier but may rebuild the prompt cache more often. Same-route checkpoints retain the existing prefix/tools and do not attach an image twice. Missing selected images are supplied explicitly. No checkpoint tool calls are executed.

Defaults: current provider/model, 8,192 output tokens including reasoning, 24,000 checkpoint characters, at most four images per checkpoint and zero explicitly pinned recent images. All are editable. Set a recent-image retention count when continued visual comparison is needed. Compaction processes further eligible batches before its summary; ordinary requests leave remaining images for a later checkpoint. Failed image occurrences are not repeatedly retried every request; reread the image or toggle/reconfigure the option to retry.

Descriptions are a lossy substitute for visual data, and description generation adds inference. A completed checkpoint establishes that linked text exists, not that it preserves every useful detail. This feature does not guarantee unchanged task quality or faster execution. Compaction reasoning and retained-history targets are separate policies.

**Backend image-token pricing for retention** is independent from both release options. Currently it supports explicitly configured DSH pi-ai routes through this proxy when the backend offers exact native counting. It mirrors pi-ai's request image policy, respects adapter-owned pricing and uses measured visual costs without double-charging the provider-usage anchor. Set `settingsPath` to the profile file for route metadata; ambiguous duplicate model IDs do not silently borrow another provider's values. Other providers keep their adapter-owned accounting. No thinking-template keyword is hardcoded into image-count probes.

## Output and compaction policies

**Calculate pressure from the useful reply budget** defaults OFF and requires dynamic output. The reply reservation is the larger of the minimum reply setting and the current request's saved output allowance (falling back to the resolved model default), bounded by the explicit maximum output ceiling. The trigger is the live context minus the larger of (a) that reply reservation plus one safety reserve, or (b) the enabled 10% summary ceiling. With context 128,512, a saved reply allowance of 20,000, minimum 4,096 and reserve 8,192, the trigger is 100,320 tokens (78.06%). Planning for 90% with only a 4,096-token reply floor could leave too little room for the model's configured reasoning and answer.

With llama.cpp backend 0.3.1 and a compatible thinking template, precise dynamic mode also limits reasoning within each ordinary reply. The answer allowance is the smaller of the minimum reply setting and 25% of the actual output allowance. At 20,000 tokens this leaves about 4,096 for the answer or a tool call, including any closing tokens. This uses the same output space and never brings compaction forward. An explicit reasoning budget or disabled thinking takes precedence.

The pre-step gate uses DSH's calibrated meter, including backend image pricing. The final native count requires the same reply allowance to fit before inference; insufficient space enters the normal compaction-and-retry path. Explicit image-description, summary and title budgets remain independent. The selected output ceiling can still limit a sufficiently long response. Manual compaction and core retention/stability checks remain in charge.

Image checkpoints now default to 1 image, 2,048 output tokens, 4,000 characters and a 60-second deadline. Each request includes only selected images and a bounded task hint, with tools and full chat history removed. Reasoning is disabled when the model advertises that option. Each completed description is saved and its image offloaded before the next image request. Failed or cancelled descriptions keep their visual data. The manager health endpoint identifies image-description and summary stages separately for compatible dials.

Dynamic output budgeting defaults OFF and requires a native-count-capable backend. It uses min(configured ceiling, usable context minus exact prompt tokens minus safety reserve). Default reserve: 8,192; ceiling: 65,536. Unsupported or failed counting retains the configured output limit. Token counting does not resize preallocated KV memory.

The optional 10% compaction output ceiling preserves reasoning and exempts only compaction from the ordinary reserve/ceiling. If native counting shows less physical space, the proxy lowers that ceiling to the exact remaining capacity without dropping summary input. It requires at least the smaller of the requested ceiling or the configured useful-reply budget (4,096 by default), so a starved summary cannot replace useful history. The independent summarise-without-reasoning option requests OFF only when the selected model advertises it. Automatic image description calls have their own protected output cap and never inherit the compaction exception.

**Coordinate small tool-result trims with compaction** defaults OFF. Below the configured estimated savings threshold (8,192 tokens by default), ordinary pressure pruning is deferred to the existing full compaction pass. Larger savings retain normal pruning. Overflow/manual calls outside that pre-step pass are unaffected. This avoids some separate prefix invalidations, but savings are estimates and the scheduling tradeoff needs workload measurement.

## Backend boundary and validation

The manager imports no llama.cpp engine implementation. Backend registration is effect-owned and requires protocol v1; missing or duplicate backends are refused. See [backend protocol](docs/backend-protocol.md). Its current generic proxy uses OpenAI-compatible /v1 transport; another serving API needs an adapter.

The original Windows/Qwen/TurboQuant installation is migrated through explicit profile values; its weights, context, reasoning and launcher stay installation choices. Earlier hardware measurements remain historical evidence in docs/cuda-graphs.md, not universal performance promises.

Run `npm test` from the source checkout. Tests use scripted providers, real DSH/Cordis composition checks and CPU-only fixture processes. The two npm packages are prepared for separate publication; publication itself is not automatic.

The pressure gate also discovers preset-isolated compaction services through the Cordis registry. Tests reproduce that deployed layout. The optional native M-RoPE warning backport is recorded under docs/mrope-warning.patch; it is an engine rebuild, separate from the npm JavaScript release.

## Changelog

Release dates use YYYY-MM-DD and match npm publication dates. Earlier local development is listed separately.

### Unreleased

- Restrict registered image descriptions to the requested JSON format on supported backends. Keep the original image if validation or saving fails.
- Apply the summary thinking setting to the final request without changing ordinary replies.
- Allow a managed backend to check GPU memory immediately before launch while keeping the planned context size.

- Preserve the configured model or request reply allowance in precise compaction mode, bounded by an explicit output ceiling. The minimum reply setting is a floor rather than permission to shrink a longer reply.
- Share that reservation between pre-step compaction planning and the final native-count admission check, preventing generation with an unexpectedly reduced reasoning budget.
- Keep room for the answer or a tool call within ordinary replies on supporting backends. Existing reasoning controls take precedence.
- Test both December 12 cutoffs, including streaming errors, automatic compaction, a single retry, explicit ceilings and independent auxiliary budgets.

### 0.7.4 — 2026-11-30

- Include the enabled summary output ceiling in automatic compaction planning, preserving the larger of that ceiling or the reply budget plus one safety reserve.
- Fit recovery summaries to the exact remaining context when the final counted prompt is larger than estimated. Preserve all summary input and reasoning settings; reject budgets too small to produce a useful summary.
- Reproduce the recorded context-overflow failure through the real DSH compaction engine in an offline regression.

### 0.7.3 — 2026-11-29

Standardise the Changelog heading and release-date format. Correct historical npm publication dates, distinguish unpublished development history, and include the updated changelog in the published package and app details README.

### 0.7.2 — 2026-11-29

- Plan automatic compaction using live context, a useful reply budget and a single shared reserve; admit final requests with native token counting and standard overflow errors.
- Bound image checkpoint work, disable supported reasoning, and release each described image before the next checkpoint.
- Expose separate image-description and summary stages for the model dial.

### 0.7.1 — 2026-11-29

Prepare automatic image descriptions without mutating a compaction snapshot. Commit descriptions and exact image releases through the existing summary-recovery seam, then replay and re-price before generating the summary. Process eligible image batches within one transaction, preserving recent-image retention, cancellation, protected output budgets and unrelated-history stability checks.

### 0.7.0 — 2026-11-16

First public npm release under @martindye.

Delegate calculated context and opaque launch identity to engine policies. Remove MTP-specific settings and percentage sizing from the manager.


### Development history

#### 0.6.0 (unpublished)

Optional embedded MTP decoding with 2 draft tokens and adjustable context retention, initially off. Aligns prepared calls, catalogue, compaction and output budgeting with the launch context; disabling restores configured capacity. GPU speed and memory calibration remain installation-specific.

#### 0.5.0 — 2026-11-07 (unpublished)

Separate backend capabilities, visible launch settings, description-gated automatic image release, independent native pricing and cache-aware pruning.

Prepared for publication. Requires a compatible DSH build; tested structurally with DSH 0.1.7-rc.2 at revision 477b4f4205 and Node 24.19.0. Real-model quality and performance remain workload-dependent.
