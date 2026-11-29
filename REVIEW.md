# Deferred compaction fix

Prepared on 28 November 2026. Updated 29 November: manager 0.7.1 is applied locally; the npm archive is staged and awaiting account approval. The canonical source repository is synchronised and pushed.

The isolated manager package is version 0.7.1, with matching release notes. The public registry listed 0.7.0 as its latest release when the version was prepared. No backend version change is needed.

## Fault and change

The deployed image middleware appended description notes and `image/offload` events after the compaction engine had captured its input. It then generated a full summary that the engine discarded because the session surface had changed. In the inspected live session, 11 of 24 compaction attempts failed this way.

The fix keeps the description result in memory until the existing synchronous `compaction/summary-error` recovery hook can commit it. Before that hook runs, the engine checks that no unrelated edit invalidated the snapshot. After the commit it replays and re-prices the selected region, then continues within the same compaction transaction. Eligible batches finish before the single actual summary inference. The fix changes only the manager's `src/automatic-images.mjs`; it requires no harness or backend change.

## Validation

The real built DSH compaction engine, session projections, token meter and LLM runtime reproduced the original `session surface changed during summarization` failure before the fix, for both pressure and overflow compaction.

After the fix, `node --test packages/manager/test/*.test.mjs` passes 24 tests. These include real-engine pressure, overflow and manual compaction, multiple image batches, pinned images, malformed and unsaved descriptions, cancellation, disposal, settings changes, unrelated history edits, the 10% compaction budget and protected description budgets. Existing ordinary-request, cache-pruning and compaction-reasoning checks also pass. Tests use scripted adapters and in-memory sessions; they make no model-server requests.

Actual model performance and image-description quality have not been retested while Qwen is working.

## Activation and publication on 29 November

Martin explicitly requested pausing Qwen, applying the fix, publication and repository synchronisation. The active goal in session `session-3eb21d07-2d47-49bd-9381-0413eef0f750` was paused through DSH's goal API, then its current turn was cancelled. After the host restarted, the saved goal still reported `paused` and the session reported `running: false`.

The 4 changed manager files were checked against the original baseline, backed up, and copied into `C:/Users/press/.dsh/local-plugins/model-management/2026-11-14-calculated/packages/manager`. Backup: `C:/Users/press/.dsh/backups/model-manager-0.7.1-20261129`. A temporary scheduled task ran the established logged restart with hidden launch windows; the task was removed after completion. The manager proxy's health endpoint returned HTTP 200. No profile or harness source was changed. No model inference was requested during verification; the model backend will be started by the manager when work is explicitly resumed.

The archive `martindye-dsh-local-model-manager-0.7.1.tgz` passed a publication dry run and was staged with npm ID `047af7ff-bd2a-405e-8ac0-0910237c058b`, access public and tag latest. Its SHA-1 is `8108b058493c783fccc0be600a46a927467357c6`; `artifacts/pack-receipt.json` records the package contents and integrity. Final npm approval requires the account's 2FA. Browser-control tools failed to initialise, so Martin was asked to approve the staged package. It must not be reported as published until registry verification succeeds.

The canonical repository's older local development work was preserved in `archive/before-0.7.1-sync-20261129` before synchronising the released source files and updating its lockfiles. Its source package matched the staged archive exactly before Git checkout line-ending conversion. All 127 tests passed, including the real DSH compaction regressions. Canonical main commit `d1a8da3` is pushed to `martindye/dsh-local-model-manager`; the backend source is in that same repository and needed no new npm version. No unrelated repository requires this fix.
