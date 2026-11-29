# Image checkpoint and compaction fix

Isolated snapshot of the local model manager and llama.cpp backend from 28 November 2026. Manager 0.7.1 was applied and published on 29 November after Martin explicitly requested that Qwen be paused. The host restarted successfully and Qwen's goal remains paused. The public npm archive's SHA-1 and integrity match the reviewed release receipt.

The baseline source hashes are recorded in `baseline-files.json`. The focused existing image, cache-pruning and compaction-reasoning tests were copied from the development checkout. Run `npm test` here; no model inference, downloads, installation or live-server requests are involved.

The integration regression reads the already-built DSH packages from the sibling `deepseek-harness` checkout. Set `DSH_HARNESS_ROOT` when that checkout is elsewhere. It creates only in-memory sessions and scripted adapters.

The canonical `dsh-local-model-manager` repository has been synchronised to manager 0.7.1 and its existing backend 0.3.0, with all 127 tests passing. Its main branch is pushed to GitHub. This separate checkout preserves the original baseline, fix commits and release receipt.

29 November follow-up: synced manager 0.7.2, precise pressure planning, bounded single-image checkpoints, isolated-preset regression and the live Qwen test. Canonical source is dsh-local-model-manager; this checkout retains the original baseline and deployment history.
