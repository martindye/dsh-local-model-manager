# Test environment

Run `npm test` for the manager's unit and fixture-server checks. No production model server is contacted.

The compaction/image regression additionally exercises the real DSH runtime, token meter and image projection using in-memory sessions and a scripted adapter. It reads an already-built sibling `deepseek-harness` checkout by default. Set `DSH_HARNESS_ROOT` to select another built checkout. When the default checkout is absent, those integration tests report explicit skips; an invalid explicit path fails. No DSH installation or build is performed by the tests.

The release was verified locally with all 127 tests passing, including every DSH integration case.
