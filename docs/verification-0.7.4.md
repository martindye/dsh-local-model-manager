# 0.7.4 verification - 30 November 2026

The stopped session failed at 02:27:52 UTC: native input 116,449 plus the 4,096-token reply floor and 8,192-token reserve exceeded context 128,512. Its overflow summary then failed because input 116,510 plus the requested 12,851 output tokens also exceeded that context.

The regression uses the recorded counts, the real built DSH compaction engine, a fixture adapter and an HTTP fixture backend. It retains the complete input, forwards a 12,002-token summary ceiling with reasoning unchanged, completes one compaction transaction and releases its temporary budget registration. No real session, model server or live model inference is started.

Planning now reserves max(reply + safety reserve, enabled summary ceiling). The current context therefore triggers at 115,661 tokens (90.00%), rather than 116,224 (90.44%) with the 10% policy enabled. Final native counting still handles estimation error and added summary instructions. Summaries with less than a useful minimum are rejected before inference and cannot replace durable history.
