# Map: an MCP server for watchdog

Label: wayfinder:map

## Destination

A spec, ready to hand to an implementing agent as `ready-for-agent` tickets in `.scratch/mcp-server/`, for a local stdio MCP server built on the latest MCP SDK. It lets a coding agent (Claude Code, Codex, …) query watchdog's published feed and Scan a repo's dependencies, and renders MCP Apps views where the host supports them.

## Status

Destination reached on 2026-11-28: [spec.md](spec.md), with the implementation tickets `issues/11` to `issues/20`, `ready-for-agent` except the last, which is `ready-for-human`. ADR 0002 (a stateless delivery channel) is written as part of [Stand up apps/mcp with the feed layer and sweep_status](issues/14-mcp-server-skeleton-and-feed.md).

## Notes

- Domain: read `GLOSSARY.md` and `docs/adr/0001-static-site-with-browser-held-state.md` first. The server is a second delivery channel for the public feed, like RSS. It adds no domain terms; Threat, Advisory, Exploited, Scan, Risk and Mine keep their meaning.
- Settled when charting (2026-11-27, with the maintainer):
  - Capabilities: query the feed (a Threat by CVE, Threats for a package or product, what is new since the last Sweep) and Scan a dependency file. ("New since a Sweep" became a `publishedSince` filter; see the tool catalogue decision.) No access to the user's browser-held state.
  - Runs locally over stdio, launched by the agent host. It reads the published JSON at `https://tinesoft.github.io/watchdog/data/{threats,reports,status}.json`. No hosted endpoint.
  - Lives in this Nx monorepo as a new workspace package. Scan, match and Risk logic is shared with `apps/web/src/lib`, not forked.
  - Uses the latest MCP SDK and MCP Apps (https://modelcontextprotocol.io/extensions/apps/overview).
  - MCP Apps views: Scan results and Threat detail first, styled from watchdog's design tokens (`docs/design/`). A ranked Threat list is a stretch goal. Sweep status stays text.
  - Every tool gives a complete answer as text or structured content when the host renders no App.
  - Tools take an optional `stack` argument so Mine and Risk work, and the server stores nothing.
  - Data freshness: in-memory cache until the next Sweep is due. If a fetch fails, it serves the last good copy marked stale. Every answer carries `collectedAt`.
  - Scan takes a `checkOsv` flag, default false, matching the web app's opt-in.
  - MCP surface: tools plus one "check this repo against watchdog" prompt. Resources wait on the research.
- Skills: `grilling` + `domain-modeling` for grilling tickets, `prototype` for the App views, `research` for research tickets, `codebase-design` for the package and shared-logic seam.

## Decisions so far

<!-- one line per resolved ticket: [title](issues/NN-slug.md): gist -->

- [What the latest MCP TypeScript SDK offers a stdio server](issues/01-latest-mcp-typescript-sdk.md): v2, `@modelcontextprotocol/server@2.4.0` (spec 2026-07-28, older clients still served), zod 4, `serveStdio` + `registerTool`; test in-process via `createMcpHandler`.
- [How MCP Apps work, and which agent hosts render them](issues/02-mcp-apps-and-host-support.md): `@modelcontextprotocol/ext-apps` (`registerAppTool`, `ui://` resource). Views have no network, so they are fed by tool results only. Claude Desktop, VS Code and Cursor render them; Claude Code and (likely) Codex don't, so the text answer is the main product. Always link views and always return full text plus `structuredContent`.
- [Where the MCP package lives and how it shares watchdog's logic](issues/03-package-layout-and-shared-logic.md): `apps/mcp` plus a private source-only `packages/core` (`@watchdog-sec/core`: types, Mine, Risk, Scan, version, fixcmd, OSV, Sweep timing, design tokens). esbuild bundles the server and views into one ESM bin with the SDK and zod kept external.
- [The tool catalogue: names, inputs and outputs](issues/04-tool-catalogue.md): `get_threat` (with Threat detail view), `search_threats`, `scan_dependencies` (reads local `paths`, with Scan results view) and `sweep_status`, plus a `check_repo` prompt. Results ranked by Risk, paged by `limit`/`offset`, and stale data still served. "New since a Sweep" is replaced by a `publishedSince` filter, and Field reports are embedded in `get_threat`.
- [What the Scan results and Threat detail App views look like](issues/05-prototype-app-views.md): Scan is a numbered fix plan in Risk order with CVE chips; Threat detail is a compact card with a "How to fix" block. Clicking a CVE calls `get_threat` from the view and shows the card in place. watchdog colour tokens follow the host theme, system fonts, 360–760px, nothing that changes state.
- [How the MCP server is published and installed](issues/06-distribution-and-install.md): `@watchdog-sec/mcp` (command `watchdog-mcp`, Node ≥ 22). Its own Nx release group (`mcp-v{version}` tags), starting at 1.0.0, published from `release.yml` by npm trusted publishing with provenance. README `npx` snippets for Claude Code, Codex, Copilot CLI, OpenCode, Claude Desktop, VS Code and Cursor, plus a generic line for other agents.
- [How the MCP server and its App views are tested](issues/07-testing-strategy.md): core unit tests; in-process integration tests on a `createServer({ fetch, now, cwd, feedUrl })` factory; an MCP Inspector CLI smoke test of the built bin (`--strict`, `--app-info`) fed through a new `WATCHDOG_FEED_URL`; Playwright view tests in our own test host page. Results capped at 40k characters of text and 150k in total on the 2,534-Threat data.
- [How the server fetches and caches the feed](issues/08-feed-cache-and-fetch.md): the three files are one snapshot, refreshed on a 10-minute TTL with ETag revalidation of `status.json`. Failures serve the last snapshot as `stale`, with backoff up to 10 minutes. A non-blocking prefetch at startup. A new `overdue` flag when the Sweep itself is late, plus `feedUrl` in the envelope, URL validation and a neutral User-Agent.
- [Which fixed version a Scan tells the user to upgrade to](issues/09-scan-fix-target.md): widened in scope. `fixTarget` picks the lowest fix on the same major; version tokens are read properly (Go pseudo-versions); the GHSA collector keeps every range for a package. Commands are fixed or added for each ecosystem (Go modules, Maven by file, Gradle, NuGet, cargo, composer, bundler). New Scan formats: `gradle.lockfile`, `packages.lock.json`, `*.csproj`. `get_threat` returns `fixCommands[]`.

## Not yet specified

Nothing left: every patch graduated into a ticket.

## Out of scope

- **Reading or writing the user's Stack, Triage statuses, notes or Inbox**: that state is browser-held (ADR 0001). Bridging it means an export/import flow or a backend, which is a separate effort.
- **A `firstSeen` date on each Threat, written by the Sweep**: it would make a real "new since a Sweep" filter possible, but it changes the collector, which is a separate effort. See [The tool catalogue: names, inputs and outputs](issues/04-tool-catalogue.md).
- **One-click installers (an MCPB bundle for Claude Desktop, a Claude Code plugin or marketplace)**: a follow-up once the npm package is proven. See [How the MCP server is published and installed](issues/06-distribution-and-install.md).
- **GHSA advisories that name several packages**: only the first package becomes a Threat. Splitting them is a collector change beyond this effort. See [Which fixed version a Scan tells the user to upgrade to](issues/09-scan-fix-target.md).
- **A ranked Threat list App view for `search_threats`**: the stretch goal, deferred. It can be added later without breaking anything (a minor bump), and the main hosts don't render views. See [Whether search_threats gets a ranked Threat list App view in this spec](issues/10-ranked-threat-list-view.md), which holds a design note.
- **A hosted, remote MCP endpoint**: it would add an operated service, which ADR 0001 rejects.
