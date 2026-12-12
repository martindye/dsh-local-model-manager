# 0.7.5 candidate verification - 2026-12-12

The recorded request reserved 20,000 output tokens. At prompt 115,258 in context 128,512 with reserve 8,192, version 0.7.4 silently lowered its allowance to 5,062. The stream used those 5,062 tokens entirely for reasoning and ended max-tokens. The previous response used 7,513 output tokens. No failed compaction transaction caused this cutoff.

The isolated old-code replay returns 5,062; the patched native admission gate requires compaction before inference. A shared reply reservation honours the request or resolved model allowance and the explicit output ceiling. For this configuration, planning and admission agree on 20,000 reply tokens and a 100,320-token pressure boundary (78.06%).

The in-memory integration uses the real built DSH engine and its automatic agent/request-error handler. It checks that the oversized ordinary request generates no model call, completes exactly one summary, returns retry, and admits the rewritten context with at least the original reply allowance. Another test exercises pressure through the isolated preset service. Auxiliary image, summary and title caps remain independent. A matrix checks multiple capacities, budgets, boundary offsets and large prompt jumps.

Validation uses only fixture adapters and ephemeral HTTP fixture backends. Live inference is explicitly disabled. The installed plugin, profile, active task files, session events, model process and DSH process are not changed by this candidate. Activation is deferred while the user has instructed that Qwen's task must not be disturbed. This prevents manager-induced reply-budget reductions; it does not promise unlimited generation or eliminate a model's chosen output ceiling.

Full validation of code commit 54c681c in a separate, uninstalled worktree: 148 tests, 147 passed, 0 failed, 1 live-inference test deliberately skipped. The sandbox workspace rejects the unchanged Windows script fixture; the same candidate commit passes that fixture and the complete suite in the separate validation worktree, without changing execution policy.
