# llama.cpp backend for DSH

**@martindye/dsh-model-backend-llama-cpp** supplies readiness, native context/token counting, CUDA graph environment policy and WebP-to-PNG compatibility. Use **@martindye/dsh-local-model-manager** 0.7.x for managed context planning. This backend remains independently importable.

## Embedded MTP and memory charts

MTP is not available in every model. This backend owns its llama.cpp-specific activation and sizing. Its Plugins page has **Use embedded multi-token prediction (MTP)**, initially off. The selected GGUF must contain an embedded head supported by the installed engine. External draft models are outside this option.

There is no percentage reduction. A version-matched helper uses `no_alloc` model metadata and graph reservations without loading weights or running inference. It sizes the ordinary target at the configured context, then the MTP target and draft context, counting shared weights once. Extra head weights, KV, recurrent rollback and both compute buffers are included. A bounded search finds the largest aligned context within the original budget on **each GPU**. A full context that already fits is retained. Standard GGUF splits are surveyed too.

Colour-coded stacked bars and tables show only the confirmed running model and context, with 1 allocation bar per GPU. Cached calculations for other profiles and comparison scenarios are hidden. Estimates must match the managed launch identity; an unavailable or restarting model shows no chart. Categories are weights, main cache/rollback, draft cache, main compute and draft compute. Raw tensor bytes and total estimated GPU allocation are separate values. These are allocation estimates; the unchanged projector, driver memory, graph captures and other GPU users are outside this comparison. They are not a measured free-VRAM or speed guarantee.

Changes apply on the next managed model request. The manager uses the calculated capacity for prepared calls, catalogue, compaction and output budgeting. Disabling MTP restores configured context. Mode, draft count and sizing inputs are captured per request. Calculations are serialised and cached by model/shard metadata, installed libraries, launch settings and context. Missing, mismatched, unsupported or timed-out plans fail before replacing a healthy server; there is no guessed fallback.

## Optional GPU headroom

For a managed local CUDA server with 1 NVIDIA GPU, set a free memory target in MiB and an allowance for the vision projector, driver and other runtime allocations outside the estimator. A target of 0 disables this policy. Manager 0.7.6 or later checks free memory using nvidia-smi at launch, after a previous server has stopped. Usage by other applications already counts against free memory.

If the predicted margin falls below the target, the backend can omit MTP for this launch using a second native measurement at exactly the same context size. It retains the configured MTP plan if telemetry or a smaller verified alternative is unavailable. This is a best effort target. The plugin reports a remaining shortfall and never closes another application. Live samples are taken on readiness checks at most once every 15 seconds. Pressure alone never changes a running server.

## Setup

No model, compiler or executable is downloaded or installed automatically. Build the optional helper against the **exact** installed engine headers, libraries, commit and compiler ABI; see [native/README.md](native/README.md). Its sidecar fingerprints the helper and shared libraries and is checked before execution. Rebuild after engine changes.

Set `memoryEstimatorCommand`, `memoryLibraryDirectory`, and `memoryProfile` matching the actual launcher. Explicitly provide cacheTypeK, cacheTypeV, batchSize, uBatchSize, parallelSlots, gpuLayers, flashAttention and splitMode. Matching explicit executable arguments override profile fields. Supply the GGUF path through the manager’s resolved model profile or backend modelPath. Script contents/defaults are never guessed. Declare any memory-affecting GGML_/TURBO_ environment controls, including overrides made inside the script.

The managed integration currently requires 1 server slot. Unsupported LoRA, tensor override, expert-cache and other placement controls are refused. `memoryProfiles` allows partial per-model overrides and `enableMtp` opt-outs. `mtpDraftTokens` defaults to 2, range 1–16; exactly that count is sized and passed through LLAMA_ARG_SPEC_DRAFT_N_MAX. Activation uses LLAMA_ARG_SPEC_TYPE=draft-mtp. Scripts must preserve these values; remove conflicting manual speculative flags/environment overrides.

The read-only status route uses DSH’s existing Host/Origin fence and authenticated operator cookie. Non-Web hosts do not mount it. No separate credentials/listener are created.

## Migration

From the unpublished 0.6 prototype, move enableMtp from the manager into this backend’s row and discard mtpContextPercent. Move per-model MTP opt-outs into memoryProfiles. Manager 0.7 uses an optional protocol-v1 context hook and opaque launch identities; engine settings stay here.

## Changelog

### 0.3.2 — 2026-12-13

- With manager 0.7.6, optionally check free memory at launch on a single NVIDIA GPU. If the target would be missed, use the smaller verified allocation without multi-token prediction at the same context size. Show memory pressure without interrupting a running model.
- Require image descriptions to follow a JSON schema and apply the thinking setting to registered checkpoints.
- In precise dynamic mode, reserve room for the final answer or tool call on compatible llama.cpp templates. Respect explicit budgets and disabled thinking.

### 0.3.0 — 2026-11-16

First public npm release under @martindye. Adds embedded multi-token prediction controls, native memory estimates and a colour-coded memory breakdown. Requires a matching helper for sizing.

### Development history

#### 0.1.0 — 2026-11-07 (unpublished)

Initial standalone llama.cpp readiness, native token counting and caching, PNG compatibility and CUDA launch support.
