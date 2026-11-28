# Image checkpoint and compaction fix

Isolated snapshot of the deployed local model manager and llama.cpp backend from 28 November 2026. The running plugin, web profile, harness checkout and model server are not deployment targets of this repository. No activation has been performed.

The baseline source hashes are recorded in `baseline-files.json`. The focused existing image, cache-pruning and compaction-reasoning tests were copied from the development checkout. Run `npm test` here; no model inference, downloads, installation or live-server requests are involved.

The integration regression reads the already-built DSH packages from the sibling `deepseek-harness` checkout. Set `DSH_HARNESS_ROOT` when that checkout is elsewhere. It creates only in-memory sessions and scripted adapters.
