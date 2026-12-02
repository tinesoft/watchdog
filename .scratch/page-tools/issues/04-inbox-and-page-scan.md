# 04: `get_inbox` and the page Scan

**What to build:** A browser agent can read the user's Inbox and Scan dependency files the user pastes into the chat.

- **`get_inbox`:** returns the Inbox in Risk order, using the same rule as the Inbox view, paged like `search_threats` and with the freshness envelope. Reading it never marks anything seen; only the user clears the Inbox.
- **`scan_dependencies` (page version):** takes file contents with file names, never paths. It has no `checkOsv` and makes no network request (ADR 0001). The stdio tool keeps its paths and `checkOsv`; the two share the parsing and matching.

Both carry read annotations. See the spec, "New tools" and "Page Scan input".

**Blocked by:** 03

**Status:** ready-for-agent

- [x] Dispatcher tests: `get_inbox` agrees with the web Inbox rule, including a Threat that became Exploited after it was seen, and excludes triaged and seen ones
- [x] Dispatcher tests: a page Scan of supported dependency files finds the same Threats as the Scan view, with no `fetch` available
- [x] Both tools are registered in the page; the e2e checks `get_inbox` matches the Inbox count shown in the UI and that the count is unchanged after the call
- [x] The stdio `scan_dependencies` behaves exactly as before
