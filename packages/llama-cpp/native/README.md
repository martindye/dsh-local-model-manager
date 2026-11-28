# Optional version-matched memory planner

Build against the exact installed llama.cpp headers, shared libraries, commit and compiler ABI. The staging C++ memory API can change. This source uses no_alloc metadata, graph sizing, a shared-weight target/draft pair and per-device budget search. No model weights or inference are loaded. The generated .engine.json fingerprints helper and libraries; keep it with the executable and rebuild after upgrades.

## Windows

Requires an existing MSVC C++ toolchain and Python for building. The script discovers MSVC through installed vswhere, creates import libraries from engine exports, and delay-loads the configured DLL directory. Nothing is installed or downloaded.

    python build-windows.py --source-dir C:/src/llama.cpp --library-dir C:/tools/llama --output-dir C:/tools/planner --engine-commit YOUR_EXACT_COMMIT

Use --sdk-include instead of --source-dir for matching flattened SDK headers. Configure the generated llama-memory-plan.exe and library directory in the backend. The installation-specific binary is not included in npm. This Windows builder and runtime were exercised.

## Linux/macOS source recipe

    cmake -S . -B build -DLLAMA_SOURCE_DIR=/src/llama.cpp -DLLAMA_LIBRARY_DIR=/tools/llama -DENGINE_COMMIT=YOUR_EXACT_COMMIT
    cmake --build build --config Release

Uses existing compatible C++17/CMake/Python tools and shared libraries, not an engine build/install. The recipe generates the sidecar. These non-Windows paths have not been runtime-validated in this task.

## JSON protocol

The backend sends literal argument pairs for library-dir, model, context, cache-k, cache-v, batch, ubatch, parallel, gpu-layers, drafts, flash-attn, split-mode, main-gpu and optional tensor-split. Each key starts with --. The helper returns one protocol-version-1 document: engine commit, base/chosen/actual contexts, tensor bytes, extra full-context GPU bytes, per-device totals and usage.baseline/full/selected arrays. Usage contains weightsBytes, cacheBytes, draftCacheBytes, computeBytes and draftComputeBytes. Diagnostics use stderr; failure is nonzero and never means zero memory.

The backend checks fingerprints before execution and validates report identity, totals and each device’s budget afterwards. GPU requests fail if only a CPU backend is available. Choosing unrelated headers cannot be made safe by generating a new manifest. Other applications, driver/graph-capture memory and the unchanged projector are outside the model allocation comparison.

References: [speculative decoding](https://github.com/ggml-org/llama.cpp/blob/master/docs/speculative.md), [staging memory API](https://github.com/ggml-org/llama.cpp/blob/master/src/llama-ext.h). Matching installed headers are authoritative.
