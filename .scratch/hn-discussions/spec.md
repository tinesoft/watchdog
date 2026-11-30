# Spec: Hacker News Discussions on Threats

Status: ready-for-agent

Threats gain **Discussions**: Hacker News threads about them, with the attention each drew (see `GLOSSARY.md`). A Discussion is a community signal, not an Advisory, and HN is not a Source. Display only: Risk, the Inbox and the Dog are unchanged. A browser setting hides every trace of it.

Settled with the maintainer by grilling on 2026-11-30. Slashdot was dropped: about 1 security item in 16, no CVE IDs, and no security-only feed. Lobsters (`lobste.rs/t/security.json`) is the natural follow-up, behind the same type, and is out of scope here.

## 1. Collection (Sweep)

- **Query**: HN Algolia `search` API, `tags=story`, `numericFilters=created_at_i>{now − WINDOW_DAYS},points>=100`. The window is the Threat window (90 days), not `REPORT_DAYS`.
- **Matching** a story to Threats, in this order, taking the union:
  1. CVE IDs in the story's title or text.
  2. CVE IDs on the page the story links to, fetched the same way as `deep` advisory feeds (4 at a time, one retry, a page that won't load only costs its own matches). Only stories whose title passes a security keyword filter are fetched, which keeps it to a few dozen pages per Sweep.
  3. The story URL equals the URL of an Advisory the Sweep already holds.
- **Only existing Threats**: a story attaches only to a Threat already in the merged set. HN never creates a Threat. Stories that match no Threat are dropped and never become Field reports.
- **Per Threat**: keep the top 3 by points.
- **Shape**: `Threat.discussions?: Discussion[]`, where `Discussion = { site: 'hn', title, url (the HN thread), points, comments, date }`. The type lives in `packages/core/src/types.ts`.
- **Failure**: if the HN fetch fails, reuse each Threat's Discussions from the previous Sweep (as the Advisory feeds already do) and log the failure. HN gets no entry in `status.json`.
- **Size**: Discussions count against `SIZE_BUDGET_GZ`.

## 2. Glossary and docs

- `GLOSSARY.md`: **Discussion** added, and **Sweep** now covers "all Sources and Discussions". Done during grilling.
- README: one line under the Sources table saying Discussions come from Hacker News, which is not a Source. The Sources page does **not** list HN.
- No ADR: keeping HN off the Sources page is easy to reverse.

## 3. Web UI

The design changes in the design artifact first, then syncs to `docs/design/`, then gets coded (see `docs/agents/design.md`).

- **Row tag**: `▲ HN 1.2K`, last in `trow-tags`, after exploited, my stack and status. 11px uppercase mono in `--dim`. The number is the highest Discussion score on the Threat, shortened (`376`, `1.2K`). Tooltip and accessible label: "Discussed on Hacker News: top thread's points". On mobile it wraps on the existing tag line.
- **Detail pane**: a **Discussions** box directly under **Advisories**, styled like it. Up to 3 lines, each `hn · 1,188 pts · 412 comments` followed by the title and ↗, linking to the HN thread.
- **Not added**: no legend entry, no "Discussed" filter, no change to Risk ordering, Inbox membership or the Dog.
- **Copy as Markdown / Open GitHub issue**: never include Discussions.

## 4. Setting

- **Settings → Appearance**: a "Hacker News discussions" row with an On | Off segmented control (the same `.seg` control as Theme). Help text: "Show HN threads about a Threat: the ▲ HN tag on rows and the Discussions box in the detail pane."
- **Saved as** `Persisted.showDiscussions: boolean`, defaulting to `true`. Saved state without the field loads as `true`. Reset everything sets it back to `true`. Export/Import JSON carries it.
- **Off means the UI looks exactly like the previous build** in every view, desktop and mobile, apart from the setting row itself: no tag, no tooltip, no box, nothing in the layout.
- **Display only**: `threats.json` still contains Discussions, and the MCP server is unaffected.

## 5. MCP server

- Threats returned by the MCP tools include `discussions` as a field, and the text output lists them. The MCP server has no setting (ADR 0002, stateless).

## Acceptance

- Collector unit tests: CVE in title, CVE on the linked page, Advisory URL match, story matching no Threat dropped, top 3 by points, fallback to the previous Sweep on failure.
- Web tests: tag and box render when on and the Threat has Discussions; with the setting off, the row and detail markup is identical to a Threat with no Discussions; old saved state defaults to on; export/import round-trips the setting.
- Screenshots at 390px and desktop with the setting on and off; the off shots match the previous build.
- MCP: a Threat with Discussions returns them in structured and text output.
