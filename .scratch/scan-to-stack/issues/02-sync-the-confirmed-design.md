# 02: Sync the confirmed design locally

Status: ready-for-agent
Blocked by: 01 (done only once the maintainer has confirmed the design)

**What to build:** `docs/design/` holds the Scan-to-Stack design as the maintainer confirmed it, adjustments included, so the UI tickets build from it. Follow `docs/agents/design.md`, "Syncing from the artifact".

- [ ] The artifact is read afresh, not from ticket 01's working copy
- [ ] The diff of `Main.dc.html` against `docs/design/` is recorded under `## Comments` here, as the UI spec for tickets 04 and 05
- [ ] The local copy keeps its three `_runtime` script tags
- [ ] No app code changes
