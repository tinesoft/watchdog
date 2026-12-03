# 01: Web Scan view uses the shared Scan

**What to build:** The web Scan view computes its result with the shared core Scan (the same one the MCP tool and the Page tool use), passing the dropped or pasted file inline with its name, instead of parsing and matching on its own. The user sees no change: same findings in Risk order, same fix commands, same notes, same opt-in OSV.dev check (still the page's own request, after the shared Scan, per ADR 0001). This is the prefactor that lets every later ticket build Scan behaviour once. See [spec](../spec.md), "Web uses the shared Scan".

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] The web Scan view renders from the shared Scan's structured result
- [ ] Findings, fix commands, OSV.dev results and the "no dependencies found" and "OSV.dev could not be reached" notes are unchanged for every currently supported format
- [ ] The existing Scan e2e tests pass without changing what they assert
- [ ] No Scan parsing or matching logic is left in the web app
