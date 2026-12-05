# Spec: Exploit likelihood (EPSS) in the Risk order

Status: ready-for-agent

Threats gain an **Exploit likelihood**: FIRST's EPSS probability that a Threat is exploited in the next 30 days (see `GLOSSARY.md`). It ranks the long tail: the Sweep brings about 1,600 critical CVEs a month, most of them 9.x and many tied at 9.8, and today those ties fall back to the publish date. Sorting and display only: the Inbox and the Dog are unchanged.

Settled with the maintainer by grilling on 2026-12-05. `GLOSSARY.md` gained **Exploit likelihood**, and its **Risk** entry gives the new order. No ADR: the cutoff and the place in the order are each a one-line change.

## 1. Risk order

Risk compares tier by tier, in this order:

1. Exploited
2. Mine (only where there is a Stack: never in Scan)
3. Exploit likelihood of at least `EPSS_BAND` (0.10, a probability, not a percentile)
4. CVSS score
5. Exploit likelihood; Threats with none come after those with one
6. The existing tiebreaks: latest published, then id

- **Comparison, not score.** The additive `risk()` in `packages/core/src/risk.ts` (Exploited +100, Mine +30, CVSS×5) is replaced by a comparator. The new band can't be weighted into that sum: a band Threat at CVSS 10 would outrank a Mine Threat at CVSS 7. Today's sum only works as an order because `MIN_CVSS` is 7.
- **One definition.** `EPSS_BAND` and the comparator live in core. Every list sorts with it: web `byRisk` (`apps/web/src/scripts/state.ts`), core `byRisk` (`packages/core/src/tools/threats.ts`), Scan's `byRisk`/`byTopRisk` (`packages/core/src/scan.ts`), the Inbox, search and Page tools.
- **Copy that states the order** follows it, for example "Exploited, then Mine, then CVSS" in `search-threats.ts` and "Exploited, then CVSS" in `scan-dependencies.ts`.

## 2. Collection (Sweep)

- **Shape**: `Threat.epss?: { score: number; percentile: number }`, both 0–1, as FIRST publishes them. Absent when there's no estimate. The type lives in `packages/core/src/types.ts`.
- **Which Threats**: only those with a CVE ID. A Threat known only by a GHSA ID, or a CVE that EPSS hasn't scored yet (usually from the last day or two), has no `epss`.
- **Fetch**: the full daily score file in one download, not a request per CVE. Data and licence: <https://www.first.org/epss/data_stats>. Check the current bulk URL when building this: FIRST has moved where it hosts the file before. The per-CVE API (`https://api.first.org/data/v1/epss?cve=…`, batched) is the fallback if the bulk file is unsuitable.
- **Source**: FIRST becomes a collected Source. Add it to `apps/web/src/data/sources.json` under "Advisory databases" with id `first-epss`, give it a `run(...)` entry so it appears in `status.json`, and add it to the README's Sources table.
- **Failure**: if the fetch fails, reuse each Threat's `epss` from the previous Sweep, as KEV does, and log the failure.
- **Size**: two numbers per scored Threat count against `SIZE_BUDGET_GZ`. Round to 4 significant digits.
- **Seed data**: give the sample `threats.json` realistic `epss` values for its CVEs, including at least one in the band, one below it and one with none.

## 3. Web UI

The design changes in the design artifact first, then syncs to `docs/design/`, then gets coded (see `docs/agents/design.md`).

- **Detail pane**: one line in the Threat's facts, for example `Exploit likelihood 12% · top 5%`. "Top X%" is `(1 − percentile) × 100`, rounded. With no `epss`: `Exploit likelihood: no estimate`. Show a tooltip or help text explaining it is FIRST's 30-day forecast, not an observation.
- **Not added**: no row tag, no filter, no legend entry, no name for the band, no change to Inbox membership or the Dog.
- **Copy as Markdown / Open GitHub issue**: include the detail-pane line.

## 4. MCP server and Page tools

- Compact and full Threats carry `epss` when present.
- `threatLine` adds `exploit likelihood 12%` after the CVSS/severity part when present, and nothing when absent.
- Tool descriptions that state the Risk order follow §1.

## Acceptance

- Core unit tests for the comparator: each tier beats the next (including a Mine Threat at CVSS 7 above a band Threat at CVSS 10, and a band Threat at CVSS 7 above a non-band Threat at CVSS 10); the tiebreak by score within a CVSS tie; unscored after scored; Scan ignores Mine.
- Collector unit tests: parsing the score file, attaching scores only to CVE IDs, GHSA-only Threats left without one, falling back to the previous Sweep on failure, and a `status.json` entry.
- Web e2e: the detail pane shows the line, or "no estimate"; a list with the seed data comes out in the new order.
- MCP: `epss` in structured output and in `threatLine`; descriptions updated.
- The existing unit and e2e suites pass.
