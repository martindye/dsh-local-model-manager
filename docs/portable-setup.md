# Portable setup

Install the generic manager and the backend plugin matching your engine. For llama.cpp, enable `@martindye/dsh-model-backend-llama-cpp`, then configure:

```yaml
- id: local-model-manager
  name: '@martindye/dsh-local-model-manager'
  config:
    backend: llama.cpp
    acceleration: cuda
    manageServer: true
    startCommand: /opt/llama/bin/llama-server
    startArgs: ['-m', '{modelPath}', '-c', '{contextSize}', '--host', '{host}', '--port', '{port}', '--alias', '{servedModel}']
    stopCommand: /home/me/bin/stop-selected-server
    stopArgs: ['{port}']
    modelPath: /models/my-model.gguf
    servedModel: my-model
    defaultContextSize: 32768
    openConsole: false
```

Use the UI to edit the same launch settings, context overrides and model profiles. A profile can override context, weights, projector, alias and startup command/arguments. Model profile context wins over modelContexts, profile-file metadata and fallback capacity. A custom weights path needs an executable/argument configuration that actually uses it.

On Windows, use executable/script paths for your installation. The backend package supplies a port-and-executable-checked shutdown helper. On Linux/macOS, provide an installation-owned shutdown program; a diagnostic window additionally needs terminalCommand/terminalArgs or openConsole:false.

For an independently managed OpenAI-compatible server, choose backend:external and manageServer:false. Native counting and CUDA controls remain unavailable unless a compatible backend plugin supplies them. Changing an executable does not adapt the generation protocol. Configure targetProtocol:https: for TLS upstreams; default is HTTP.

Existing 0.4.4 deployments must explicitly preserve their old startup/shutdown paths, settingsPath, context, manageServer:true and backend selection. The old image-release switch no longer implicitly turns on image accounting: migrate imageAwareRetention:true separately when that was in use. New automatic descriptions and pruning coordination remain default OFF for new installations. Keep a profile/source backup before migration, activate at a fully idle point, and never replace a running host just to load the plugin.
