# Changelog

## Unreleased

- Check available memory on a single NVIDIA GPU when the free memory target is enabled. If the target would be missed, use the smaller verified allocation without MTP at the same context size. Display live pressure without interrupting ongoing work.
- Constrain image descriptions to a JSON schema and honour disabled thinking on registered checkpoints.

With manager 0.7.5 in precise dynamic mode, limit reasoning on compatible llama.cpp templates to keep room for a final answer or tool call. Preserve explicit budgets and disabled thinking. Other manager versions continue to work without this feature.

## 0.3.0

Own embedded-MTP controls, native calculated reservation, version-matched helper and colour-coded memory breakdown. Fail safely when sizing is unsupported; no percentage fallback.


## 0.1.0 — 2026-11-07

Initial standalone llama.cpp readiness, native token counting/cache, PNG compatibility and CUDA launch capabilities.

First public npm release under @martindye. Requires a compatible DSH build; tested structurally with DSH 0.1.7-rc.2 at revision 477b4f4205 and Node 24.19.0. Real-model quality and performance remain workload-dependent.
