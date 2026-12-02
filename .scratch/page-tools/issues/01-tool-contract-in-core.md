# 01: Move the tool contract into `@watchdog-sec/core/tools` behind one dispatcher

**What to build:** A prefactor with no behaviour change. The tool definitions now in the MCP server move into a new `@watchdog-sec/core/tools` subpath export, behind one pure dispatcher. That covers the input and output zod schemas, the freshness envelope, the compact and full Threat shapes, search filtering and ranking, Scan matching, and the descriptions and annotations. The dispatcher takes a tool name, the input and the Sweep data (threats, reports, status, `now`) and returns the structured result and its text form. The MCP server becomes a thin adapter that registers `search_threats`, `get_threat`, `scan_dependencies` and `sweep_status` from these definitions. Its feed cache, User-Agent, path reading, OSV call and MCP Apps views stay in the server. The dispatcher's signature leaves room for an optional user context, which ticket 03 adds. See the spec, "Shared tool contract in core", and ADR 0003.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] `@watchdog-sec/core/tools` exports the shared definitions and the dispatcher; the dispatcher does no I/O
- [ ] The MCP server registers its four tools from the shared definitions
- [ ] The existing MCP client-harness tests pass unchanged
- [ ] New core tests at the dispatcher, using the `@watchdog-sec/core/testing` fixtures, check that results match what the stdio server returns for the same input
- [ ] The web app's main bundle does not grow (nothing in it imports the new subpath yet)
- [ ] No change to `@watchdog-sec/mcp`'s tool contract, so no major version
