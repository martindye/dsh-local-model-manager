# Changelog

Release dates use YYYY-MM-DD and match npm publication dates. Earlier local development is listed separately.

## Unreleased

- Restrict registered image descriptions to the requested JSON format on supported backends. Keep the original image if validation or saving fails.
- Apply the summary thinking setting to the final request without changing ordinary replies.
- Allow a managed backend to check GPU memory immediately before launch while keeping the planned context size.

- Preserve the configured model or request reply allowance in precise compaction mode, bounded by an explicit output ceiling. The minimum reply setting is a floor rather than permission to shrink a longer reply.
- Share that reservation between pre-step compaction planning and the final native-count admission check, preventing generation with an unexpectedly reduced reasoning budget.
- Keep room for the answer or a tool call within ordinary replies on supporting backends. Existing reasoning controls take precedence.
- Test both December 12 cutoffs, including streaming errors, automatic compaction, a single retry, explicit ceilings and independent auxiliary budgets.

## 0.7.4 — 2026-11-30

- Include the enabled summary output ceiling in automatic compaction planning, preserving the larger of that ceiling or the reply budget plus one safety reserve.
- Fit recovery summaries to the exact remaining context when the final counted prompt is larger than estimated. Preserve all summary input and reasoning settings; reject budgets too small to produce a useful summary.
- Reproduce the recorded context-overflow failure through the real DSH compaction engine in an offline regression.

## 0.7.3 — 2026-11-29

Standardise the Changelog heading and release-date format. Correct historical npm publication dates, distinguish unpublished development history, and include the updated changelog in the published package and app details README.

## 0.7.2 — 2026-11-29

- Plan automatic compaction using live context, a useful reply budget and a single shared reserve; admit final requests with native token counting and standard overflow errors.
- Bound image checkpoint work, disable supported reasoning, and release each described image before the next checkpoint.
- Expose separate image-description and summary stages for the model dial.

## 0.7.1 — 2026-11-29

Prepare automatic image descriptions without mutating a compaction snapshot. Commit descriptions and exact image releases through the existing summary-recovery seam, then replay and re-price before generating the summary. Process eligible image batches within one transaction, preserving recent-image retention, cancellation, protected output budgets and unrelated-history stability checks.

## 0.7.0 — 2026-11-16

First public npm release under @martindye.

Delegate calculated context and opaque launch identity to engine policies. Remove MTP-specific settings and percentage sizing from the manager.


## Development history

### 0.6.0 (unpublished)

Optional embedded MTP decoding with 2 draft tokens and adjustable context retention, initially off. Aligns prepared calls, catalogue, compaction and output budgeting with the launch context; disabling restores configured capacity. GPU speed and memory calibration remain installation-specific.

### 0.5.0 — 2026-11-07 (unpublished)

Separate backend capabilities, visible launch settings, description-gated automatic image release, independent native pricing and cache-aware pruning.

Prepared for publication. Requires a compatible DSH build; tested structurally with DSH 0.1.7-rc.2 at revision 477b4f4205 and Node 24.19.0. Real-model quality and performance remain workload-dependent.
