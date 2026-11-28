# Deferred compaction fix

Prepared on 28 November 2026. Status: tested locally; not activated, published or pushed.

The isolated manager package is version 0.7.1, with matching release notes. The public registry listed 0.7.0 as its latest release when the version was prepared. No backend version change is needed.

## Fault and change

The deployed image middleware appended description notes and `image/offload` events after the compaction engine had captured its input. It then generated a full summary that the engine discarded because the session surface had changed. In the inspected live session, 11 of 24 compaction attempts failed this way.

The fix keeps the description result in memory until the existing synchronous `compaction/summary-error` recovery hook can commit it. Before that hook runs, the engine checks that no unrelated edit invalidated the snapshot. After the commit it replays and re-prices the selected region, then continues within the same compaction transaction. Eligible batches finish before the single actual summary inference. The fix changes only the manager's `src/automatic-images.mjs`; it requires no harness or backend change.

## Validation

The real built DSH compaction engine, session projections, token meter and LLM runtime reproduced the original `session surface changed during summarization` failure before the fix, for both pressure and overflow compaction.

After the fix, `node --test packages/manager/test/*.test.mjs` passes 24 tests. These include real-engine pressure, overflow and manual compaction, multiple image batches, pinned images, malformed and unsaved descriptions, cancellation, disposal, settings changes, unrelated history edits, the 10% compaction budget and protected description budgets. Existing ordinary-request, cache-pruning and compaction-reasoning checks also pass. Tests use scripted adapters and in-memory sessions; they make no model-server requests.

Actual model performance and image-description quality have not been retested while Qwen is working.

## Later activation

Wait until Martin's Qwen task has finished. Compare the current deployed source against `baseline-files.json` before applying, because further local changes may need merging. Apply only the `automatic-images.mjs` change to the active manager package, then use the established web-host reload/restart procedure while it is idle. Do not replace the full copied packages, install dependencies, repoint the profile or restart the model server to apply this fix.

The deployed package snapshot is `C:/Users/press/.dsh/local-plugins/model-management/2026-11-14-calculated/packages/manager`. No activation command has been run.
