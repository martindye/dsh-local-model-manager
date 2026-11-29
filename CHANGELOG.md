# 0.7.2

- Plan automatic compaction using live context, a useful reply budget and a single shared reserve; admit final requests with native token counting and standard overflow errors.
- Bound image checkpoint work, disable supported reasoning, and release each described image before the next checkpoint.
- Expose separate image-description and summary stages for the model dial.

# Changelog

## 0.7.1 — 2026-11-28

Prepare automatic image descriptions without mutating a compaction snapshot. Commit descriptions and exact image releases through the existing summary-recovery seam, then replay and re-price before generating the summary. Process eligible image batches within one transaction, preserving recent-image retention, cancellation, protected output budgets and unrelated-history stability checks.

## 0.7.0

Delegate calculated context and opaque launch identity to engine policies. Remove MTP-specific settings and percentage sizing from the manager.


## 0.6.0

Optional embedded MTP decoding with 2 draft tokens and adjustable context retention, initially off. Aligns prepared calls, catalogue, compaction and output budgeting with the launch context; disabling restores configured capacity. GPU speed and memory calibration remain installation-specific.

## 0.5.0 — 2026-11-07

Separate backend capabilities, visible launch settings, description-gated automatic image release, independent native pricing and cache-aware pruning.

First public npm release under @martindye. Requires a compatible DSH build; tested structurally with DSH 0.1.7-rc.2 at revision 477b4f4205 and Node 24.19.0. Real-model quality and performance remain workload-dependent.
