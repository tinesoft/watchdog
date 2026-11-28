# How the MCP server and its App views are tested

Type: grilling
Status: resolved
Blocked by:

## Question

What test layers does `apps/mcp` get, and what does each one cover?

- **Tools and the prompt**: in-process through `createMcpHandler` (see [What the latest MCP TypeScript SDK offers a stdio server](01-latest-mcp-typescript-sdk.md)), or a real stdio child process?
- **Assertions**: `structuredContent` against the output schemas, the text answers, and the `isError` and stale cases from [The tool catalogue: names, inputs and outputs](04-tool-catalogue.md).
- **Fixtures**: how the feed fetch is faked: `fetch` injected, recorded `threats`/`reports`/`status` fixtures, the 2,534-Threat dataset for size limits.
- **`scan_dependencies` paths**: how reading `paths` and rejecting non-`SCAN_FORMATS` files is tested.
- **The App views** (fix plan, Threat card and drilling in, from [What the Scan results and Threat detail App views look like](05-prototype-app-views.md)): do they get Playwright coverage like `apps/web/e2e`, and through what host harness (the ext-apps test host, or a static page that posts a tool result)? Is there a view-size check against the hosts' limits?
- **CI**: does `mcp` gain an `e2e` target, and does a change to `@watchdog-sec/core` rerun the web Scan tests?

## Answer

Decided with the maintainer on 2026-11-28, after reading the MCP Inspector docs (https://modelcontextprotocol.io/docs/2026-07-28/tools/inspector, plus its CLI, configuration, security and recipes pages).

### Inspector facts this relies on

- `@modelcontextprotocol/inspector` needs Node ≥ 22.23.
- `--cli` runs a single request: `--method tools/list|tools/call|prompts/get|…`, with `--tool-name` and `--tool-arg k=v` (or `--tool-args-json`).
- `--format json` prints one JSON object on stdout. On failure it writes one JSON error line to stderr.
- Exit codes: 0 ok, 4 server unreachable, 5 tool `isError` or tool not found, 6 a `--strict` schema portability failure.
- `--app-info` reports whether a tool links an App view without calling it: exit 0 if it does, 2 if not.
- `--config` takes an `mcpServers`-shaped file, whose entries can set `env`.
- The web UI renders App views in a sandbox. It can open one through a deep link (`openApp`, `appArgs`) and exposes `data-app-status` (`ready` or `error`). It binds 127.0.0.1 and protects its API with a token for each launch.

### Decisions

1. **`@watchdog-sec/core` unit tests** (vitest, a `test` target on core). The web's `lib.test.ts` cases for the moved modules move with them. A new test covers the Risk-ordered `matchDeps`.
2. **`mcp` integration tests** (vitest, `mcp:test`).
   - `apps/mcp` exports a `createServer({ fetch, now, cwd, feedUrl })` factory, which `serveStdio` takes in `main`.
   - Tests drive it with a real `Client` from `@modelcontextprotocol/client` through `createMcpHandler` (the 2026-07-28 era). The whole tool and prompt suite runs there, asserting `structuredContent` on success and `isError` on failure.
   - One legacy-era handshake plus `tools/list` test runs through `InMemoryTransport.createLinkedPair()`.
   - No network and no real time: `fetch` and `now` are always injected.
3. **Inspector CLI smoke test** on the built `dist/index.js` (part of `mcp:e2e`). It replaces a hand-written stdio spawn test. It runs:
   - `tools/list --strict`;
   - one `tools/call` per tool with `--format json`, checked against expected fields;
   - `prompts/get --prompt-name check_repo`;
   - `--app-info` on all four tools: exit 0 for `get_threat` and `scan_dependencies`, exit 2 for `search_threats` and `sweep_status`.
   - The Inspector `--config` gives the server `WATCHDOG_FEED_URL` through `env`, pointing at a local static server that serves the fixtures.
4. **App view tests** (Playwright, part of `mcp:e2e`). They run in a **small test host page of our own**, built on the ext-apps host-side bridge. It loads each view's HTML, sends it a fixture tool result, and answers the view's drill-in `tools/call get_threat` from a stub. Covered:
   - dark and light at 360px and 760px, with no sideways overflow;
   - the stale, clean and OSV-failed states;
   - drilling in from a CVE chip to the Threat card and back;
   - the fallback when the clipboard is refused.
   - Rejected: driving the views through the Inspector web UI in automated tests. That couples the tests to its DOM and gives no control over theme, width or clipboard.
5. **Manual development loop**: an `nx run mcp:inspect` target that starts the Inspector web UI on the built bin, documented in `apps/mcp/README.md`.
6. **Test-data seam**: the server reads an optional **`WATCHDOG_FEED_URL`** environment variable. It is the base URL holding `threats.json`, `reports.json` and `status.json`, defaulting to `https://tinesoft.github.io/watchdog/data/`. It's documented for forks that publish their own feed as well as for tests. Rejected: smoke tests against the live feed (flaky, and they need the network).
7. **Fixtures and size limits**:
   - Behaviour tests use `data/seed/*.json`.
   - `apps/web/e2e/large.ts` (the deterministic 2,534-Threat generator) moves into `@watchdog-sec/core` as a test-only `testing` export, used by web and mcp.
   - With that dataset, every tool result must stay under **40,000 characters of text** and **150,000 characters in total**. That holds the widest `search_threats` at `limit=100` and a Scan that trims at 100 findings.
8. **`scan_dependencies` path tests** use a temporary folder holding a fake repo (`package-lock.json`, `services/api/pom.xml`, `tools/go.mod`, a `Dockerfile`, a broken `package.json`). They assert that:
   - paths resolve against the injected `cwd`, and absolute paths work;
   - a name not in `SCAN_FORMATS` goes into `unparsed` **without being read**;
   - an unparseable file goes into `unparsed`, and **no error message ever contains file contents**;
   - a missing file goes into `unparsed` without making the call fail.
9. **CI**:
   - `mcp` gets `test` and `e2e` (build, then the Inspector smoke test, then Playwright). `core` gets `test`.
   - The existing `nx affected -t …` steps pick them up. A change to `core` marks `web` and `mcp` affected.
   - The Playwright browser install in `ci.yml` moves from `--filter web` to the workspace root, so both apps share one Chromium.
   - `@modelcontextprotocol/inspector` and `@modelcontextprotocol/client` are dev dependencies of `mcp`, so nothing calls `npx` over the network in CI.

- No new glossary terms and no ADR.
