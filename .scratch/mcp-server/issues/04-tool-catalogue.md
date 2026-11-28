# The tool catalogue: names, inputs and outputs

Type: grilling
Status: resolved
Blocked by: 01

## Question

What exact tools does the server expose, and what is each one's contract? Cover their names, input schemas (including the optional `stack` and Scan's `checkOsv`), the structured output schema, the text fallback, how results are ordered (Risk) and trimmed to fit an agent's context, the error and stale-data cases, and the arguments of the "check this repo" prompt. The candidates: get a Threat by CVE or alias, search Threats (package, product, Exploited only, category), what is new since a Sweep or a date, Scan a dependency file's contents, and Sweep status. Which tools link to an App view (Scan results, Threat detail)?

## Answer

Decided with the maintainer on 2026-11-27.

### Findings that shaped it

- The feed carries no "first seen" date. `published` mixes days and bare months (`2025-06`). In the web app, "new" means not in the browser's `seen` list, which the server can't see.
- `matchDeps` sorts Scan results by maximum CVSS. Every other list is sorted by Risk.
- A lockfile pasted as a tool argument costs the agent's context its full size, but the server runs locally and can read the file itself.
- The web app opens a Threat at `https://tinesoft.github.io/watchdog/#<id>`.

### Common to every tool

- Names are snake_case, with no `watchdog_` prefix (hosts already prefix with the server name). Every tool sets `readOnlyHint: true` and `openWorldHint: true`.
- Every result carries readable `content` text **and** `structuredContent` checked against an `outputSchema`. The envelope is `{ collectedAt, stale, sample, … }`. (Later extended with `overdue` and `feedUrl` by [How the server fetches and caches the feed](08-feed-cache-and-fetch.md).)
- `stack?: string[]`: Stack terms, matched by `isMine` from `@watchdog-sec/core` (a whole word in title, product or package). When it is given, each Threat gets `mine: boolean` and Risk ranking counts it.
- **Compact Threat** (lists and Scan findings): `id, title, product, eco, pkg, cvss, severity, exploited, mine?, published, fixed, url`. `url` is the web deep link `https://tinesoft.github.io/watchdog/#<id>`.
- **Full Threat** (`get_threat`): the compact fields plus `summary, affected, kevAction, advisories, category, fixCommand` (from `fixCommand`) and `reports: [{lab, title, date, url}]`, the Field reports whose `cves` name it.
- Errors and stale data:
  - The fetch fails but a cached copy exists: a normal result with `stale: true`. The text starts with "⚠ Data from <collectedAt>; refresh failed".
  - The fetch fails and nothing is cached: `isError`, "watchdog's feed is unreachable, try again".
  - `sample: true` (the seed data, before the first Sweep): a warning in the text.
  - Invalid argument combinations: `isError` with a hint for fixing the call.
- No tool or copy uses the word "new". The feed has no "first seen" date, and the Inbox lives in the browser.

### `get_threat`: links to the Threat detail App view

- Input: `{ id: string, stack?: string[] }`. `id` is matched case-insensitively against `Threat.id`. There is no alias index.
- Output: `{ …envelope, threat: FullThreat | null }`. An unknown id is **not** an error: `threat: null`, and the text says the feed doesn't list it. A GHSA, OSV or other non-CVE id adds "watchdog keys Threats by CVE where one exists; try the CVE".

### `search_threats`: no App view (the ranked-list view is the stretch goal)

- Input, all optional and combined with AND:
  - `query`: free text over title, product and package, like the web search box.
  - `ecosystem` + `package`: exact match, case-insensitive.
  - `category`.
  - `exploited: boolean`.
  - `severity`: a minimum, so `high` also returns critical.
  - `mine: boolean`. Without `stack` it returns `isError` "pass `stack`".
  - `publishedSince`: a date. A month-only `published` counts as the 1st of that month.
  - `stack`, `limit` (default 20, max 100) and `offset`.
- Order: Risk. With no filters it returns the top of the Risk ranking.
- Output: `{ …envelope, total, offset, truncated, threats: CompactThreat[] }`.
- Text: one line per Threat, for example `CVE-… · 9.8 critical · Exploited · npm lodash · fixed 4.17.21`, ending with "N more: call again with offset=…".

### `scan_dependencies`: links to the Scan results App view

- Input: exactly one of `paths: string[]` or `contents: { fileName?: string, text: string }[]`, plus `checkOsv?: boolean` (default false). There is no `stack`: every result is already a dependency of the repo.
  - `paths` is preferred. Paths are resolved against the server's working directory. A file is read only if its base name is in `SCAN_FORMATS`. Any other path is rejected for that file and reported in `unparsed`, so the tool can't read arbitrary files.
  - `contents` is for hosts whose working directory isn't the repo.
- Order: findings by Risk (Exploited first, then CVSS; Mine doesn't apply), and each finding's `threats` by Risk too. **Change `matchDeps` in `@watchdog-sec/core` to sort by Risk**, so the web Scan agrees.
- Output: `{ …envelope, files: [{path, format, deps}], findings: [{dep, threats: CompactThreat[], target, cmd}], osv: [{dep, ids}], osvError?, unparsed: string[], truncated }`.
  - `osv` lists only dependencies that watchdog didn't already flag, as the web app does.
  - The findings aren't paged. Above 100 they are trimmed to the top 100 and `truncated` is set.
  - If the OSV request fails, the Scan still succeeds with `osvError` set.
- Text: grouped by dependency, for example `lodash 4.17.15 (npm) → 2 Threats, top CVE-… 9.8 Exploited · fix: npm install lodash@4.17.21`.

### `sweep_status`: text only

- Input: none.
- Output: `{ collectedAt, nextSweep, stale, sample, sources: [{id, ok, count, error?}] }`, with `nextSweep` from core's `nextSweep()`. Source names stay in the web catalogue.
- Text: "Last Sweep 3 h ago (…). Next in 4h00. 12/14 Sources ok; failed: nvd (timeout), …".

### Prompt `check_repo`

- Arguments (strings on the wire): `path?` (default `.`) and `checkOsv?` (`"true"`/`"false"`, default `"false"`).
- It tells the agent to:
  1. Find the files under `path` whose names match `SCAN_FORMATS`, skipping `node_modules`, `vendor` and `.git`.
  2. Call `scan_dependencies` once with all their `paths`.
  3. Report the findings ranked by Risk, with the Exploited ones first and each one's `cmd`.
  4. Call `get_threat` only for the Exploited findings, to get `kevAction`.
  5. Not edit files unless the user asks.

### Ruled out

- A "what's new" tool or `since` filter based on a Sweep. It would need a `firstSeen` written by the collector (out of scope, see the map), or the agent passing the ids it knows (the Inbox, rebuilt).
- A separate Field reports tool. With about 20 reports, embedding them in `get_threat` is enough.
- App-only helper tools. Claude Code hides them.
- No new glossary terms and no ADR.
