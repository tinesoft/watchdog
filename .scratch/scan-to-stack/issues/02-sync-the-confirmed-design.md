# 02: Sync the confirmed design locally

Status: done
Blocked by: 01 (done only once the maintainer has confirmed the design)

**What to build:** `docs/design/` holds the Scan-to-Stack design as the maintainer confirmed it, adjustments included, so the UI tickets build from it. Follow `docs/agents/design.md`, "Syncing from the artifact".

- [x] The artifact is read afresh, not from ticket 01's working copy
- [x] The diff of `Main.dc.html` against `docs/design/` is recorded under `## Comments` here, as the UI spec for tickets 04 and 05
- [x] The local copy keeps its three `_runtime` script tags
- [x] No app code changes

## Comments

2026-12-04: synced artifact version 1796428492-6bb5 to `docs/design/`. `Main.dc.html` copied over with the three `_runtime` tags. The six artboards from ticket 01 are kept and brought in (`ScanLockfile`, `ScanSbom`, `ScanAdded` and their `Mobile*` twins, each a `<dc-import name="Main">` with tweak props, nothing of its own), with `_runtime` tags. They are listed in `canvas.json` in the local format and in `README.md`. `Mobile.dc.html` differed only in its export format and is unchanged.

### What the maintainer changed from ticket 01's draft

Only the summary line at narrow widths. Ticket 01 stacked the summary and a full-width "Add to my stack" button in a column at 760px and below. The confirmed design keeps them on **one row** at every width:

- `.scan-sum` is `flex-wrap: nowrap` and a `container-type: inline-size` container. The counts `div` gets `flex: 1 1 auto; min-width: 0` and `gap: 4px 16px`, so the counts wrap among themselves. The button gets `flex: none`.
- When the summary is **540px wide or less** (`@container`, not the viewport media query), the button becomes a 44×44 icon-only "+" (`.add-label` hidden, padding 0). Its name comes from `aria-label="Add to my stack"`, and a tooltip (`.lg-tip.add-tip`, right-aligned, 220px wide) shows on hover and on `:focus-visible`: "Add to my stack: pick which scanned packages the dog should watch."
- The `.scan-sum` column rules in the 760px media block are gone.

Everything else is as ticket 01 published it.

### UI spec for tickets 04 and 05 (the diff of `Main.dc.html`)

Ticket 04 builds the button, the checklist as one list, the add, and the toast. Ticket 05 builds the groups (Direct / Pulled in), the collapse, the filter, Select all / none and the large-file counts. Mapping: CSS goes to `styles/design.css`, markup to `scripts/templates.ts`, handlers and state to `scripts/main.ts` / `scripts/state.ts`.

**Summary line (04).** The Scan summary's counts line is wrapped in `div.scan-sum` (flex, centred, `gap: 10px 16px`) with the button after the counts: `button.btn.btn-g.addstack`, `margin-left: auto`, a 16px "+" svg, `span.add-label` "Add to my stack" and the tooltip above. `aria-expanded` follows the open state and `aria-controls="wd-offer"`. The button toggles the checklist: open shows it, and a second click closes it **and resets it** (filter, expand, ticks and Select-all base go back to the start). When expanded, `.btn-g[aria-expanded="true"]` draws lime border and text on `--sel-bg`. New global rules: `.btn:disabled` (opacity .45, `not-allowed`, no shadow) and `.btn:focus-visible` (2px lime outline, offset 2px).

**The checklist (04).** It opens in place right below the summary: `section#wd-offer.offer` (flex column, gap 12px, padding 14px, 1px lime border, radius 12px, `--bg` background), `aria-labelledby="wd-offer-h"`.

- Header: `h2#wd-offer-h` (mono, 14px, `overflow-wrap: anywhere`) "Add packages from {file} to my stack", where {file} is the Scan's file name (`package-lock.json`, `bom.cdx.json`, `package.json`). Under it a 13px muted line that says why rows are ticked:
  - file says which are direct and has Pulled in packages: "Your Direct dependencies are ticked. The packages they pull in are not, until you tick them. A row that replaces a version in your stack starts unticked."
  - a manifest (all direct): "Every package in a manifest is a Direct dependency, so all are ticked. A row that replaces a version in your stack starts unticked."
  - a file that can't say: "{file} doesn’t say which packages are direct, so the vulnerable and Unconfirmed ones are ticked and listed first. A row that replaces a version in your stack starts unticked."
- Tools row `.oftools` (flex, wrap, gap 4px 8px): a visually hidden `label` "Filter packages" for `input#wd-offer-q.ofq` (`type="search"`, placeholder "Filter packages", `autocomplete="off"`, `flex: 1 1 220px`, min-height 44px, radius 10px, `--line2` border, `--surface` background, mono 14px, lime border on focus), then two `.linkbtn`: "Select all", "Select none". (05; ticket 04 may draw them or leave them to 05.)
- Groups: each is `div.ofgroup[role=group]` labelled by its heading.
  - A plain heading is `h3.ofgh` (mono 600 12px, muted, padding 0 8px): "Direct dependencies · {n}", or "Packages checked · {n}" for the single list of a file that can't say.
  - The Pulled in heading (05) is an `h3` holding `button.ofmore` with `aria-expanded` and `aria-controls` on its list: a 14px chevron (rotates 90° when expanded), "Pulled in by them · {total}", then a dim normal-weight "{k} ticked" or "none ticked". It starts collapsed (expanded in the `open-expanded` artboard). Typing a filter shows its rows whatever the collapse state.
  - Counts use `toLocaleString('en-US')` (1,181, 4,362).
- Rows (`label.ofrow`: flex, gap 12px, min-height 44px, padding 6px 8px, radius 8px, `--surface2` on hover): an 18px checkbox (`accent-color: var(--lime)`, lime focus ring), then `span.ofname` (mono 500 13px, `overflow-wrap: anywhere`) with the name and a dim `<span>@{version}</span>`, then `span.ofmeta` on the right (mono 600 11px, nowrap, gap 4px 12px) holding, in order: the severity word if vulnerable (`ic-{sev}` class, e.g. "critical", "medium"), "Unconfirmed" (`.unconf`) if so, and the state word:
  - "new" (`.of-new`, dim)
  - "replaces {entries}" (`.of-rep`, blue), all Stack entries with the same name joined by ", ", e.g. "replaces next@15.1.0", "replaces zod"
  - A row whose exact entry is already in the Stack is a `div.ofrow.ofrow-in` with no checkbox: an 18px `.ofgap` spacer keeps the names aligned, the state reads "in your stack" (`.of-in`, lime), and there is no hover or pointer.
  - Names are full: Maven `group:artifact` (`com.fasterxml.jackson.core:jackson-databind@2.15.2`) and Go module paths (`github.com/spf13/cobra@1.8.0`).
- Start ticks: in a file that tells, Direct dependencies ticked and Pulled in unticked. In a file that can't, vulnerable or Unconfirmed rows ticked and listed first in Risk order, then the rest by name. A "replaces" row always starts unticked, and an "in your stack" row is never ticked. Pulled in rows are ordered by name.
- Long groups (05): after the drawn rows, `span.ofrest` (12px muted, padding-left 38px so it lines up with the names) reads "{n} more. Filter to find one." for Pulled in, and "{n} more, by name. Filter to find one." for the single list. It hides while a filter is typed. **Open for 05:** the design draws a sample and stands in for the rest with this line. How the app renders 1,000+ real rows (all of them, a cap with this line, or virtualised) is not settled by the design. The line's wording suggests: draw a capped number of rows and let the filter reach the rest.
- Filter (05): case-insensitive substring match on the whole `name@version` entry. It narrows the rows and never changes a tick (ticks are kept per entry). With no match: "No package matches “{q}”." (13px muted, padding 8px).
- Select all / Select none (05): in the design they set every tickable row in the file, the undrawn rest included, and drop individual ticks; they don't look at the filter. **Mismatch to settle:** ticket 05 says they apply to the visible rows when filtered. Follow the ticket (the spec), or confirm with the maintainer.
- Footer `.offoot` (flex, wrap, right-aligned, gap 8px, padding-top 12px, top border `--line`): `.btn.btn-g` "Cancel" (closes and resets, like the toggle; not in the spec, added in the design) and `.btn.btn-p` "Add {N} to my stack", disabled at 0. N counts every ticked row, the undrawn rest included after Select all.

**Adding (04).** Clicking "Add N to my stack" removes from the Stack every entry a ticked "replaces" row replaces, appends the ticked entries, closes and resets the checklist, and keeps the user on the Scan. A second toast sits in the existing `role="status"` region beside the agent toast, the same `.toast` with an Undo button: "Added {N} to your stack". It clears after 8 s. Undo restores the exact Stack from before the add and flashes "Undone".

**390px (760px media block).** Rows wrap: `.ofmeta` takes its own full line under the name, left-aligned, indented 30px (also for "in your stack" rows). `.ofrest` padding-left drops to 8px. Footer buttons grow (`flex: 1 1 auto`) so Cancel and Add share the row. The summary keeps one row, with the icon-only button from the maintainer's change above.

**Design-only scaffolding (don't build).** Tweak props `scan: lockfile` (a `package-lock.json` sample, 1,187 deps, 2 vulnerable, 1 critical), `checklist: closed|open|open-expanded`, `toasts: added`; the demo Stack's extra plain `zod` entry (so a "replaces zod" row shows); the sample rows and `pulledMore` / `singleMore` counts. Rows and their states come from ticket 03's offer function.
