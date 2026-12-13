# Changelog

## 0.3.2 — 2026-12-13

- With manager 0.7.6, optionally check free memory at launch on a single NVIDIA GPU. If the target would be missed, use the smaller verified allocation without multi-token prediction at the same context size. Show memory pressure without interrupting a running model.
- Require image descriptions to follow a JSON schema and apply the thinking setting to registered checkpoints.
- In precise dynamic mode, reserve room for the final answer or tool call on compatible llama.cpp templates. Respect explicit budgets and disabled thinking.

## 0.3.0 — 2026-11-16

First public npm release under @martindye. Adds embedded multi-token prediction controls, native memory estimates and a colour-coded memory breakdown. Requires a matching helper for sizing.

## Development history

### 0.1.0 — 2026-11-07 (unpublished)

Initial standalone llama.cpp readiness, native token counting and caching, PNG compatibility and CUDA launch support.
