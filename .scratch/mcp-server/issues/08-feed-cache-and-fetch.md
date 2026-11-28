# How the server fetches and caches the feed

Type: grilling
Status: resolved
Blocked by:

## Question

How does the server's data layer behave?

- **Refresh**: when does the in-memory cache count as due for refresh? Options: the next scheduled Sweep from `nextSweep()` (07:00 and 14:00 UTC), `status.json`'s `collectedAt` plus a margin (a Sweep can run late, fail, or take a while to deploy), or a fixed TTL.
- **Fetching**: are `threats.json`, `reports.json` and `status.json` fetched together on first use, or lazily per tool? What happens when they come from different Sweeps?
- **Failures**: the timeout per request, retries, and backoff after a failure, so a broken network isn't hit on every tool call. Is a partial failure stale for everything, or only for what failed?
- **Startup**: does the server fetch at startup or on first call? Does `initialize` ever wait on the network?
- **Feed URL**: does `WATCHDOG_FEED_URL` (from [How the MCP server and its App views are tested](07-testing-strategy.md)) need validating, and does the stale answer name a non-default feed?
- **User-Agent**: what identifies the server to github.io and OSV.dev, given that it must carry no personal details?

These feed the `stale`, `collectedAt` and `isError` cases of [The tool catalogue: names, inputs and outputs](04-tool-catalogue.md).

## Answer

Decided with the maintainer on 2026-11-28.

### Findings that shaped it

- A Sweep writes `threats.json`, `reports.json` and `status.json` with one shared `collectedAt` (`apps/web/scripts/collect/index.ts`), and Pages deploys them together.
- Every deploy is a Sweep: on a push to `main`, at 07:00 and 14:00 UTC, and when run by hand (`deploy.yml`).
- GitHub Pages serves `ETag`, `Last-Modified` and `cache-control: max-age=600`. On 2026-11-28, `threats.json` was 857 KB (2,534 Threats), and `status.json` a few hundred bytes.
- On 2026-11-28 the live `collectedAt` was `2026-11-26T03:15Z`, although four scheduled Sweeps should have run since. Sweeps can be very late, so a refresh tied to the schedule would be wrong. (Why the scheduled deploys aren't publishing is outside this effort, and was raised with the maintainer.)

### Decisions

- **Snapshot**: the three files form one snapshot.
  - A new snapshot is accepted only when all three arrive with the same `collectedAt`. On a mismatch (the CDN mid-deploy), the previous snapshot is kept and the fetch is tried again at the next TTL. The very first load accepts a mismatched set.
  - Concurrent calls share the fetch in flight.
- **Refresh**: a fixed **10-minute TTL**, matching Pages' `max-age`.
  - Once it's up, the next tool call revalidates `status.json` with `If-None-Match`.
  - If `collectedAt` changed, `threats.json` and `reports.json` are fetched again with their ETags. Otherwise the TTL restarts.
  - Rejected: refreshing on the Sweep schedule from `nextSweep()` (Sweeps run late), and `collectedAt` plus a margin.
- **Failures**:
  - 10 s timeout per request, and no retries within a tool call.
  - Any file failing fails the whole snapshot. The previous complete snapshot is served with `stale: true`.
  - Backoff before trying again: 1 minute, doubling up to 10 minutes.
  - With no snapshot at all, the call returns `isError`, "watchdog's feed is unreachable, try again".
- **Startup**: `initialize` never waits on the network. Once the transport is connected, the server starts one prefetch without waiting for it. A failed prefetch isn't reported; the next tool call follows the failure rules.
- **Overdue Sweep**: the envelope from [The tool catalogue: names, inputs and outputs](04-tool-catalogue.md) gains **`overdue: boolean`**.
  - It is true when `collectedAt` is older than the last two scheduled Sweep times (from `SWEEP_HOURS_UTC` in core).
  - The text then starts with "⚠ The last Sweep was <ago> ago; watchdog's collection may be failing."
  - `sweep_status` states it too, and doesn't present `nextSweep` as a promise.
  - `stale` (our refresh failed) and `overdue` (the feed itself is old) are separate flags.
- **`WATCHDOG_FEED_URL`**:
  - It must be an absolute `http(s)` URL, and a trailing `/` is added if missing.
  - An invalid value makes the server exit at startup with a clear stderr message.
  - The envelope always carries `feedUrl`. The text footer names the feed's host only when it isn't the default.
- **User-Agent**: `watchdog-mcp/<version> (+https://github.com/tinesoft/watchdog)` on github.io and OSV.dev requests. It carries nothing about the user, their machine or the host.
- Testing: the clock and `fetch` are injected through `createServer` (see [How the MCP server and its App views are tested](07-testing-strategy.md)), so the TTL, backoff, ETag and mismatch paths are covered by integration tests.
- No new glossary terms and no ADR.
