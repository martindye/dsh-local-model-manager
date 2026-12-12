# Reply budget verification, 2026-12-12

In a context of 128,512 with 8,192 held in reserve, the model requested 20,000 output tokens. Manager 0.7.4 allowed only 5,062 at prompt 115,258 and 7,788 at prompt 112,532. Both outputs contained only reasoning. The session ended with max-tokens each time.

Manager 0.7.5 preserves the configured reply allowance within the explicit output ceiling. Planning and native admission agree on a 100,320-token boundary (78.06%). An in-memory fixture uses the real DSH compaction engine and request-error handler. It tests both counts, including a streamed error, verifies zero truncated inferences, runs 1 summary, then checks the rewritten request. Another case exercises the isolated preset service at a measured 110,511 tokens.

The llama.cpp 0.3.1 backend can also guard against reasoning consuming the entire reply. At a 20,000 allowance with a 4,096 minimum, it requests a 15,904-token reasoning limit. At 65,536 it requests 61,440. Summary, title and image description caps are independent. Explicit reasoning controls take precedence. Unsupported templates may ignore the limit and long answers can still reach the total cap.

A standalone check with Qwen and the local b10474-f6124e91 server returned a correct final answer and a normal stop in 30 completion tokens with reasoning limited to 24. No user session was used for that check.
