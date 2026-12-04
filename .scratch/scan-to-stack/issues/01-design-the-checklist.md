# 01: Draw the Scan-to-Stack checklist in the design artifact

Status: done
Blocked by: None (can start immediately)

**What to build:** the maintainer can see, and adjust, the whole Scan-to-Stack UI in the design artifact before any of it is built. See the spec (`../spec.md`) for the behaviour, and `docs/agents/design.md`, "Changing the design first", for how to publish.

- [ ] The Scan view's summary line has an "Add to my stack" button
- [ ] The checklist, opened in place below the summary, with:
  - [ ] the layout for a file that says which packages are direct: Direct dependencies ticked, then "Pulled in by them", collapsed with a count
  - [ ] the layout for a file that can't say: vulnerable and Unconfirmed packages ticked and first, then the rest
  - [ ] rows as `name@version`, including a full Maven `group:artifact` and a Go module path
  - [ ] an "in your stack" row (no checkbox) and "replaces next@14.2.0" and "replaces next" rows (unticked), each state written as a word
  - [ ] a filter box, Select all, Select none, and "Add N to my stack", disabled at 0
- [ ] The "Added N to your stack" toast with Undo
- [ ] Desktop and 390px both drawn
- [ ] Published to the artifact. Nothing synced to `docs/design/`
- [ ] Status set to `ready-for-human`. The ticket is done only when the maintainer confirms the design in the artifact

## Comments

2026-12-04: published to https://claude.ai/artifact/CzGEKvMkouA1B3s8uoC4q8 (version 1796416480-5694). Waiting for the maintainer to confirm. Points to check:

- Six new artboards (ScanLockfile, ScanSbom, ScanAdded; desktop and mobile) and an edited `canvas.json`. The sync ticket decides whether to bring them in.
- The design's Stack now starts with a plain `zod` entry, so a "replaces zod" row can show. Rows read "replaces next@15.1.0", "replaces follow-redirects@1.15.9", "replaces zod".
- Not in the spec: a Cancel button, and tweak props `scan: lockfile`, `checklist: closed|open|open-expanded`, `toasts: added`.
- Long groups draw a few rows plus "N more. Filter to find one."; how the app shows 1,000+ rows is still open. Pulled in rows are ordered by name.

2026-12-04: the maintainer adjusted and confirmed the design in the artifact.
