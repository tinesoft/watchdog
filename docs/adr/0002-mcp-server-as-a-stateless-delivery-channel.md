# The MCP server is a local, stateless delivery channel for the published feed

`@watchdog-sec/mcp` is a stdio MCP server that the agent host (Claude Code, Codex, Claude Desktop, VS Code, …) launches on the user's machine. Like the RSS feed, it is a second way to read what a Sweep publishes: it fetches only `threats.json`, `reports.json` and `status.json` from the site, keeps them in memory for a few minutes, and stores nothing on disk. It shares its Mine, Risk, Scan and fix-command logic with the web app through `@watchdog-sec/core`, so both give the same answer. User context comes in on each call instead: a tool that ranks by Mine takes the Stack terms as a `stack` argument, and a Scan reads the dependency files the agent names, on the user's machine.

Considered:

- A hosted MCP endpoint. Rejected for the reason [ADR 0001](0001-static-site-with-browser-held-state.md) rejects a backend: it adds an operated service, and Scans would send a repo's dependency lists to it.
- Bridging the browser-held state (the Stack, Triage statuses, notes and the Inbox) into the server, through an export file or a local bridge to the open tab. Rejected for now: that state lives in `localStorage` by design (ADR 0001), and any bridge is an import/export flow or a backend of its own, a separate effort.

Consequences: the server knows nothing about the user between calls, so an agent has to pass `stack` every time it wants Mine. Every answer says how fresh it is (`collectedAt`, `stale`, `overdue`), because the server may serve its last good copy when the site can't be reached. The only requests it makes go to the feed URL (`WATCHDOG_FEED_URL`, for forks) and, when a Scan asks for it with `checkOsv`, to api.osv.dev, both with a User-Agent that names watchdog and nothing about the user. Breaking the tool contract means a major version of the npm package.
