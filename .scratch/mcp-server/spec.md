# Spec: an MCP server for watchdog

Status: ready-for-agent

A local stdio MCP server, `@watchdog-sec/mcp`. It lets a coding agent (Claude Code, Codex, Copilot CLI, OpenCode, …) query watchdog's published feed and Scan a repo's dependencies, and renders two MCP Apps views in hosts that support them. It is a second delivery channel for the public feed, like RSS: it reads only the published JSON and stores nothing. It adds no domain terms: Threat, Advisory, Exploited, Field report, Sweep, Stack, Mine, Scan and Risk keep their `GLOSSARY.md` meaning.

Every decision here was made with the maintainer, and the reasons are on the tickets listed in [map.md](map.md) under "Decisions so far". This spec is the contract, and the implementation tickets are `issues/11` to `issues/19`.

## 1. Workspace layout

- **`packages/core`, `@watchdog-sec/core`**: a private workspace package, TypeScript source only, with no build of its own. `pnpm-workspace.yaml` gains `packages/*`.
  - **Contents**: `types`, `match` (Mine), `risk`, `scan`, `version`, `fixcmd`, `osv` and `sweep`, moved from `apps/web/src/lib`. The web-only `debounce`, `export`, `favicon` and `icons` stay in web.
  - **Tokens**: the colour-token layer (the `.wd-dark` and `.wd-light` custom properties) moves from `apps/web/src/styles/design.css` into core.
  - **Test-only export**: `@watchdog-sec/core/testing` holds the deterministic 2,534-Threat generator (from `apps/web/e2e/large.ts`) plus the seed fixtures.
  - **I/O**: none, except `queryOsv`, which takes `fetch` as a parameter.
  - **Who depends on it**: `apps/web` (including `scripts/collect`) and `apps/mcp`, through `workspace:*`.
- **`apps/mcp`**: Nx project `mcp`, commitlint scope `mcp`.
  - **Server bundle**: esbuild bundles the server and `@watchdog-sec/core` into one ESM `dist/index.js` with a `#!/usr/bin/env node` shebang and `target: node22`. `@modelcontextprotocol/server`, `@modelcontextprotocol/ext-apps` and `zod` stay external, as regular dependencies.
  - **App views**: vanilla TypeScript using the ext-apps view client. esbuild bundles each view's JS and CSS and inlines them into one HTML string inside the server bundle. The server serves views from memory and reads no files at runtime.
  - **Fonts**: none are inlined. Views use `system-ui` and `ui-monospace`.
  - **Nx targets**: `lint`, `typecheck` (`tsc --noEmit`), `test` (vitest), `build` (esbuild), `e2e`, `inspect`. Core gets `lint`, `typecheck` and `test`.
- **SDK**: `@modelcontextprotocol/server` 2.x (2.4.0 when charted), which implements spec 2026-07-28 and still serves 2025-era clients (keep the default `legacy: 'serve'`). Also `@modelcontextprotocol/ext-apps` 2.x and zod 4. Use `registerTool` with schema objects, `registerAppTool`, `registerAppResource` and `serveStdio` from `@modelcontextprotocol/server/stdio`. See the research notes [latest-mcp-typescript-sdk.md](research/latest-mcp-typescript-sdk.md) and [mcp-apps-and-host-support.md](research/mcp-apps-and-host-support.md).

## 2. Server and data layer

- **Factory**: `createServer({ fetch, now, cwd, feedUrl })` builds the server, and `main` hands it to `serveStdio`. Every dependency on the outside world goes through it.
- **Feed URL**: the environment variable `WATCHDOG_FEED_URL` (optional). The default is `https://tinesoft.github.io/watchdog/data/`.
  - It must be an absolute `http(s)` URL, and a trailing `/` is added if missing.
  - An invalid value makes the server exit at startup with a clear message on stderr.
- **User-Agent**: `watchdog-mcp/<version> (+https://github.com/tinesoft/watchdog)` on every request, both to the feed and to OSV.dev. It carries nothing about the user, their machine or the host.
- **Snapshot**: `threats.json`, `reports.json` and `status.json` form one snapshot.
  - A new snapshot is accepted only when all three arrive with the same `collectedAt`. On a mismatch, keep the previous snapshot and try again at the next TTL. The very first load accepts a mismatched set.
  - Concurrent calls share the fetch in flight.
- **Refresh**: a fixed 10-minute TTL. Once it's up, the next call revalidates `status.json` with `If-None-Match`. If `collectedAt` changed, `threats.json` and `reports.json` are fetched again with their ETags. Otherwise the TTL restarts.
- **Failures**:
  - 10 s timeout per request, and no retries within a call.
  - Any file failing fails the snapshot. The last complete snapshot is served with `stale: true`.
  - Backoff before trying again: 1 minute, doubling up to 10 minutes.
  - With no snapshot at all, the call returns `isError`, "watchdog's feed is unreachable, try again".
- **Startup**: `initialize` never waits on the network. After the transport connects, one prefetch starts without being awaited, and its failure is silent.

## 3. Common tool contract

- **Tools**: four, named in snake_case with no prefix. All are `readOnlyHint: true` and `openWorldHint: true`.
- **Results**: every result has readable `content` text **and** `structuredContent` checked against an `outputSchema`.
- **Envelope**, on every result: `{ collectedAt, stale, overdue, sample, feedUrl, … }`.
  - `overdue` is true when `collectedAt` is older than the last two scheduled Sweep times (from `SWEEP_HOURS_UTC`).
  - `sample` is true for the seed data shipped before the first Sweep.
- **Text warnings**, at the top of the text answer:
  - stale: "⚠ Data from <collectedAt>; refresh failed";
  - overdue: "⚠ The last Sweep was <ago> ago; watchdog's collection may be failing.";
  - sample: a warning that this is sample data.
  - The footer names the feed's host only when it isn't the default.
- **`stack?: string[]`**: Stack terms, matched with `isMine`. When given, each Threat gets `mine: boolean` and Risk counts it.
- **Compact Threat**: `id, title, product, eco, pkg, cvss, severity, exploited, mine?, published, fixed, url`. `url` is `https://tinesoft.github.io/watchdog/#<id>`.
- **Full Threat**: the compact fields plus `summary, affected, kevAction, advisories, category, fixCommands: {label, cmd}[], reports: {lab, title, date, url}[]`. `reports` lists the Field reports whose `cves` name the Threat.
- **Wording**: no tool or text uses the word "new".
- **Errors**: invalid argument combinations return `isError` with a hint for fixing the call.
- **Size limits**: with the 2,534-Threat feed, every result stays under 40,000 characters of text and 150,000 characters in total.

## 4. Tools

### `get_threat` (links the Threat detail view)

- **Input**: `{ id: string, stack?: string[] }`. `id` is matched case-insensitively against `Threat.id`.
- **Output**: `{ …envelope, threat: FullThreat | null }`.
- **Unknown id**: not an error. `threat: null`, and the text says the feed doesn't list it. A non-CVE id adds "watchdog keys Threats by CVE where one exists; try the CVE".

### `search_threats` (text only)

- **Input**, all optional and combined with AND:
  - `query`: free text over title, product and package;
  - `ecosystem` + `package`: exact, case-insensitive;
  - `category`;
  - `exploited`;
  - `severity`: a minimum;
  - `mine`: returns `isError` "pass `stack`" when `stack` is missing;
  - `publishedSince`: a date; a month-only `published` counts as the 1st;
  - `stack`;
  - `limit`: default 20, max 100;
  - `offset`.
- **Order**: Risk.
- **Output**: `{ …envelope, total, offset, truncated, threats: CompactThreat[] }`.
- **Text**: one line per Threat, for example `CVE-… · 9.8 critical · Exploited · npm lodash · fixed 4.17.21`, ending with "N more: call again with offset=…".

### `scan_dependencies` (links the Scan results view)

- **Input**: exactly one of `paths: string[]` or `contents: { fileName?, text }[]`, plus `checkOsv?: boolean` (default false).
  - `paths` resolve against `cwd`, and absolute paths are accepted.
  - A file is read only if its base name (or, for `*.csproj`, its extension) is in `SCAN_FORMATS`. Anything else goes into `unparsed` **without being read**.
  - Unparseable and missing files also go into `unparsed`.
  - **No error message ever contains file contents.**
- **Order**: findings by Risk (Exploited, then CVSS), and each finding's `threats` by Risk.
- **Output**: `{ …envelope, files: [{path, format, deps}], findings: [{dep, file, threats: CompactThreat[], target, cmd}], osv: [{dep, file, ids}], osvError?, unparsed: string[], truncated }`.
  - `osv` lists only dependencies that watchdog didn't already flag.
  - Above 100 findings, the list is trimmed to the top 100 and `truncated` is set.
  - An OSV failure sets `osvError`, and the call still succeeds.
- **Text**: grouped by dependency, for example `lodash 4.17.15 (npm) → 2 Threats, top CVE-… 9.8 Exploited · fix: npm install lodash@4.17.21`, or `fix: none known`.

### `sweep_status` (text only)

- **Input**: none.
- **Output**: `{ collectedAt, nextSweep, stale, overdue, sample, feedUrl, sources: [{id, ok, count, error?}] }`.
- **Text**: "Last Sweep 3 h ago (…). Next in 4h00. 12/14 Sources ok; failed: …". When overdue, it says so and doesn't present `nextSweep` as a promise.

### Prompt `check_repo`

- **Arguments**: `path?` (default `.`) and `checkOsv?` (`"true"`/`"false"`, default `"false"`).
- **It tells the agent to**:
  1. Find the files under `path` matching `SCAN_FORMATS`, skipping `node_modules`, `vendor` and `.git`.
  2. Call `scan_dependencies` once with all their `paths`.
  3. Report the findings in Risk order, with the Exploited ones first and each one's `cmd`.
  4. Call `get_threat` only for the Exploited findings, to get `kevAction`.
  5. Not edit files unless asked.

## 5. Scan changes in `@watchdog-sec/core` (web and mcp)

- **`matchDeps`**: sorts by Risk instead of by CVSS.
- **Version tokens**: split `fixed` on `·` or `,`, and take the first token of each part matching `v?\d+(\.\d+)+(-[0-9A-Za-z.-]+)?`.
- **`fixTarget(installed, threats)`**: replaces `highestFixed`.
  - For each Threat, take the lowest fixed version above `installed` on the same major. Failing that, the lowest fixed version above `installed`. Failing that, no target (`''`).
  - The dependency's target is the highest of its Threats' targets.
- **`fixCommand(…, version, format?)`**:

  | Ecosystem                     | Command                                                                          |
  | ----------------------------- | -------------------------------------------------------------------------------- |
  | npm                           | `npm install name@v`                                                             |
  | PyPI                          | `pip install name==v`                                                            |
  | Go module                     | `go get module@v<v>`                                                             |
  | Go `stdlib`                   | `go mod edit -toolchain=go<v>`                                                   |
  | Maven, from `pom.xml`         | `mvn versions:use-dep-version -Dincludes=g:a -DdepVersion=v -DforceVersion=true` |
  | Maven, from `gradle.lockfile` | `implementation("g:a:v")`, shown with "update the version in build.gradle"       |
  | NuGet                         | `dotnet add package Name --version v`                                            |
  | crates.io                     | `cargo update -p name --precise v`                                               |
  | Packagist                     | `composer require "vendor/pkg:^v"`                                               |
  | RubyGems                      | `bundle update --conservative name`, shown with the target                       |

  In the Threat detail there is no file or installed version to go by. `fixCommands` gives one command for each release line the `fixed` field names (labelled by major, such as `npm 14.x`, or by minor when the lines share a major, such as `Go 1.21.x`), at that line's highest fix, so nobody is told to jump a major. A Maven Threat lists both its Maven and Gradle commands for each line.

- **New Scan formats**: `gradle.lockfile`, NuGet's `packages.lock.json`, and `*.csproj` (`<PackageReference>`). `Ecosystem` gains `NuGet`.
- **Collector (`scripts/collect/ghsa.ts`)**: for every `vulnerabilities` entry for the same package as the first one, join the ranges into `affected` and the `first_patched_version`s into `fixed`, both with `·`.

## 6. App views

- **Shared rules**:
  - Data comes only from tool results, or from a `tools/call` the view makes to this server. There are no app-only tools.
  - Colours are watchdog's tokens, with dark or light chosen from the host's theme.
  - Designed for 360–760px, in one column, with no sideways scrolling. Only command boxes scroll inside themselves.
  - Actions: Copy (if the host refuses the clipboard, it selects the text and says "press ⌘C"), Open on watchdog and Copy link (through `ui/open-link`), and "Copy all". Nothing changes state.
  - The reference layout is the prototype on branch `prototype/mcp-app-views` (`apps/mcp/prototype/app-views.prototype.html`).
- **Scan results**: a fix plan.
  - **Header**: "N upgrades fix M Threats, K Exploited", then "In Risk order. Do number 1 first." M and K count distinct Threats: K is how many of the M are Exploited.
  - **Steps**: one numbered step per finding. Each has its command with Copy, then `name version → target`, its file and the CVE chips (one severity-coloured chip per Threat, with CVSS and an Exploited marker). An Exploited step number is drawn in the critical colour. A step with no target says "No fixed version known: check its Advisories", which opens its Threat in place, as a chip does, to the Advisories under Sources.
  - **Copy all**: one "Copy all <eco> commands (n)" button per ecosystem with more than one finding.
  - **After the steps**: the files scanned and the files skipped, then "Also known to OSV.dev, not in watchdog's feed".
  - **States**: a stale banner, an overdue banner, an OSV-failed warning, and a "Clean." empty state.
  - **Footer**: how long ago the Sweep ran, and Open watchdog.
  - **Drilling in**: clicking a CVE chip calls `get_threat` from the view and shows the Threat card in place, with "← Back to Scan results".
- **Threat detail**: a compact card.
  - **Top row**: the severity badge with CVSS, Exploited, then the id and published date on the right.
  - The title, then the summary.
  - If Exploited, the KEV required action.
  - **How to fix**: a Package, Affected and Fixed in list, then the `fixCommands`.
  - **Sources**: "Sources (n)" (Advisories plus Field reports) folded, next to "open on watchdog ↗".
  - **States**: the stale and overdue banners.

## 7. Testing

- **Core unit tests**: vitest. The moved web tests, plus the section 5 rules.
- **mcp integration tests**: vitest, using a real `Client` from `@modelcontextprotocol/client` through `createMcpHandler(createServer)` (the 2026-07-28 era).
  - The whole tool and prompt suite runs there.
  - One legacy-era handshake plus `tools/list` test runs through `InMemoryTransport.createLinkedPair()`.
  - `fetch` and `now` are always injected, so there's no network and no real time.
  - It covers the data-layer rules (TTL, ETag, mismatch, backoff, stale, overdue), the size limits on the 2,534-Threat feed, and the `paths` rules on a temporary fake repo.
- **Inspector smoke test** (`mcp:e2e`): `@modelcontextprotocol/inspector --cli` runs on `dist/index.js` with a `--config` whose `env` sets `WATCHDOG_FEED_URL` to a local static server holding the fixtures. It runs:
  - `tools/list --strict`;
  - one `tools/call` per tool with `--format json`;
  - `prompts/get --prompt-name check_repo`;
  - `--app-info`: exit 0 for `get_threat` and `scan_dependencies`, exit 2 for `search_threats` and `sweep_status`.
- **View tests** (`mcp:e2e`): Playwright, in our own test host page built on the ext-apps host bridge. It loads each view, sends it a fixture result, and stubs the drill-in `tools/call`. Covered: dark and light at 360px and 760px with no sideways overflow, the stale, overdue, clean and OSV-failed states, drilling in and back, and a refused clipboard.
- **Manual loop**: `nx run mcp:inspect` starts the Inspector web UI on the built bin.
- **CI**: the existing `nx affected` steps pick up the new targets. The Playwright browser install moves to the workspace root. The Inspector and client are dev dependencies, so nothing calls `npx` over the network.

## 8. Release and docs

- **Package**: `@watchdog-sec/mcp`, `bin: { "watchdog-mcp": "dist/index.js" }`, `engines.node: ">=22"`.
- **Releases**:
  - `nx.json` gets release groups: `web` keeps `v{version}`, and `mcp` uses `mcp-v{version}` with `apps/mcp/CHANGELOG.md` and GitHub Releases.
  - The first release is **1.0.0**, run by hand through the Release workflow's `specifier` input.
  - A breaking change to the tool contract means a major bump. Adding a tool, a field or a view is a minor bump.
- **Publishing**: `release.yml` publishes the `mcp` group to npm with **trusted publishing (OIDC) and provenance** (`id-token: write`, no `NPM_TOKEN`), only when its version was bumped. Web stays unpublished.
- **Install docs**: a "Use from your coding agent" section in the root README, and `apps/mcp/README.md` (the npm page).
  - Each entry launches `npx -y @watchdog-sec/mcp`, with snippets for Claude Code (`claude mcp add --scope user watchdog -- npx -y @watchdog-sec/mcp`), Codex (`~/.codex/config.toml`), Copilot CLI, OpenCode, Claude Desktop (the host that shows the views), and VS Code and Cursor (with one-click links). A generic line covers any other stdio host.
  - Check every config key against that host's current docs.
  - Note that in Claude Desktop, a Scan needs absolute paths or pasted contents.
  - Document `WATCHDOG_FEED_URL` for forks.
- **ADR**: `docs/adr/0002-mcp-server-as-a-stateless-delivery-channel.md`. It records a local stdio server that only reads the published feed, user context passed in on each call (`stack`) with nothing stored, and the rejected options: a hosted endpoint, and bridging the browser state.

## Out of scope

See [map.md](map.md):

- the user's browser-held state;
- a `firstSeen` field written by the Sweep;
- MCPB and Claude Code plugin installers;
- GHSA advisories that name several packages;
- a ranked Threat list view;
- a hosted endpoint.
