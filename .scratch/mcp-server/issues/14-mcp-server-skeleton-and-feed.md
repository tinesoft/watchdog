# Stand up apps/mcp with the feed layer and sweep_status

Status: done
Blocked by: 11

## Why

This is the tracer bullet. It proves the package, the build, the stdio bin, the feed layer and the test harnesses end to end with the simplest tool. See spec §1, §2, §3, §4 (`sweep_status`) and §7.

## What to build

- **Project**: `apps/mcp`, Nx project `mcp`, with `package.json` (`@watchdog-sec/mcp`, `bin`, `engines.node >=22`, and the SDK, ext-apps and zod as dependencies).
  - esbuild bundles `dist/index.js` (ESM, shebang, `target: node22`, SDK and zod external).
  - Targets: `lint`, `typecheck`, `test`, `build`, `e2e` and `inspect`.
- **Server**: `createServer({ fetch, now, cwd, feedUrl })`, plus `main` running `serveStdio`. `WATCHDOG_FEED_URL` is validated as spec §2 describes, and the User-Agent is set.
- **Feed layer**: all of spec §2 (snapshot, TTL with ETag revalidation, consistency check, timeouts, backoff, stale, the prefetch that isn't awaited) and the envelope fields from spec §3 (`collectedAt, stale, overdue, sample, feedUrl`).
- **`sweep_status`**, as in spec §4.
- **Test harnesses**:
  - a vitest harness with a real `Client` through `createMcpHandler`;
  - one legacy-era handshake test through `createLinkedPair`;
  - the Inspector CLI smoke test, with a local static server for the fixtures and a `--config` that sets `WATCHDOG_FEED_URL`.
- **CI**: the Playwright browser install in `ci.yml` moves to the workspace root.
- **ADR**: write `docs/adr/0002-mcp-server-as-a-stateless-delivery-channel.md` (spec §8).

## Acceptance criteria

- [ ] Integration tests, with `fetch` and `now` injected, cover:
  - the first fetch;
  - a revalidation answered with 304;
  - a changed `collectedAt` refetching both other files;
  - a mismatched set keeping the old snapshot;
  - a failure giving `stale: true` with backoff at 1, 2, 4 … 10 minutes;
  - no snapshot giving `isError`;
  - `overdue` against `SWEEP_HOURS_UTC`;
  - concurrent calls sharing one fetch;
  - `initialize` not waiting on a slow fetch.
- [ ] An invalid `WATCHDOG_FEED_URL` exits non-zero at startup with a clear message on stderr.
- [ ] The Inspector smoke test: `tools/list --strict` exits 0, `tools/call sweep_status --format json` returns the envelope, and `--app-info` on `sweep_status` exits 2.
- [ ] `nx affected -t lint typecheck test build e2e` runs the new targets in CI with no other workflow change.
- [ ] ADR 0002 exists, follows the format of ADR 0001, and links to it.

## Comments

- 2026-11-28: Implemented on `feat/mcp-server`; see the commit for this ticket.
