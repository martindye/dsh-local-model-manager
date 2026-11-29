# 0.7.2 verification — 29 November 2026

- 134 offline tests passed, including the real built DSH compaction engine with an isolated preset service.
- Native admission and pressure planning share a 4,096-token useful reply and 8,192-token reserve. For context 128,512, the trigger is 116,224 (90.44%). The calibrated pre-step meter estimates the envelope; native admission counts the rendered request.
- A live in-memory DSH session used the deployed Qwen 27B/MTP/TurboQuant server. Two 1125×2436 image checkpoints completed in 5.659 s and 4.837 s, using 222 and 241 output tokens. Each saved description was followed by its offload before the next image call. One real summary completed in 4.419 s (254 output tokens), with one successful compaction transaction.
- The same live vision test generated zero non-consecutive-position warnings with the official upstream M-RoPE guard backported to engine f6124e914f60a414a13dbf6d878ff107ac6432fb. Quantisation kernels and the model were unchanged. Base engine version strings are unchanged; the deployment receipt hashes the patched DLL separately.
- Run the offline suite with npm test. The live test is opt-in: set DSH_LIVE_IMAGE to a PNG and select the test named "live Qwen" only after deliberately starting an idle local server. It uses in-memory session state.
