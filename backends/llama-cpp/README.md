# DSH llama.cpp backend

`@martin/dsh-model-backend-llama-cpp` supplies llama.cpp capabilities to `@martin/dsh-local-model-manager` 0.5.0. It owns `/props`, `/v1/models`, the native chat input-token endpoint, WebP-to-PNG wire compatibility and `GGML_CUDA_DISABLE_GRAPHS` child-environment handling. It contains no Qwen-specific model or thinking-template settings.

Install both packages into the DSH profile, enable the backend plugin, then select **llama.cpp** in the manager's Backend field. Configure your serving executable or startup script, shutdown command, model paths and context profiles in the manager UI. Neither package downloads weights or serving binaries. The backend itself opens no port and does not launch or stop a process.

```yaml
- id: model-backend-llama-cpp
  name: '@martin/dsh-model-backend-llama-cpp'
  config:
    tokenCountCacheEntries: 128
```

Native counting caches only identical full request bodies, keyed with target/authentication and model/template/context identity. Changing a request still requires an exact native count. The bounded cache invalidates when observed identity changes or the server becomes unavailable; it does not approximate token deltas or alter model KV state. Set `tokenCountCacheEntries: 0` to disable it.

Graph controls are usable when this backend is installed and manager acceleration is explicitly CUDA. CPU/other modes leave graph-environment settings untouched. Build and hardware support remain the operator's responsibility.

The optional Windows helper `src/stop-listener.ps1 -Port <port> -ExecutablePath <absolute server executable>` stops only the listener on the configured port after checking its executable path. It refuses mismatches and never enumerates every process named llama-server for shutdown. Supply an equivalent installation-owned shutdown command on other platforms. Closing the plugin does not stop a running backend.

This package and the manager can be packed/published independently. The backend protocol is documented in the manager's `docs/backend-protocol.md`. Tests in the source checkout use synthetic providers and CPU-only fixture servers; no live cross-provider/model quality or performance guarantee is implied.
