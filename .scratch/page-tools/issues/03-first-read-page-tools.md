# 03: First Page tools: search, read and Sweep status with the user's context

**What to build:** On a browser with WebMCP, the open tab offers its first Page tools: `search_threats`, `get_threat` and `sweep_status`, with the user's context applied. This is the tracer bullet through every layer.

- **Core:** the dispatcher accepts an optional user context (Stack, Triage statuses, notes, seen, seen Exploited).
  - With one, every compact and full Threat gains `status`, `note` and `inInbox`, and `mine` comes from the user's Stack unless the call passes `stack`.
  - `search_threats` gains a `status` filter: one Triage status, or "untriaged".
  - The Inbox rule moves into core if it isn't there already, so the web view and the tools share it.
- **Web:**
  - The page-tools module loads with a dynamic import only when the document has `modelContext`.
  - It registers the tools once the first dataset (cached or fresh) is in memory, with one abort signal.
  - Each `execute` calls the dispatcher with the current data and the persisted state.
- **Annotations:** read tools carry `readOnlyHint` and `untrustedContentHint`; no `exposedTo`.

See the spec, "Shared tool contract in core" and "Web app".

**Blocked by:** 01

**Status:** ready-for-agent

- [x] With no user context the dispatcher's results are unchanged, so the MCP server tests stay green
- [x] Dispatcher tests cover `status`, `note` and `inInbox`, the Stack default, the `stack` override and the `status` filter
- [x] On a browser without `modelContext`, the module is never requested and the app behaves as before
- [x] Tools register only after data has loaded, and work on cached data offline with `stale` set
- [x] A Playwright spec using `@w3c/webmcp-polyfill` (dev dependency only, injected before boot) lists and calls the three tools and sees the user's Triage status in results. If the polyfill offers no way to call tools from a test, add a test-only hook on its registry
- [x] Reading through the tools never changes `seen`
