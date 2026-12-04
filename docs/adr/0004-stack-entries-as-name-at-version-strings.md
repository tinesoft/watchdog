# Stack entries stay strings, `name@version`, and a version is checked only against its exact package

A Stack entry can carry the exact version the user runs, written `name@version` (the last `@` after the first character splits them, so `@theia/core@1.73.0` works). Running several versions means one entry per version, and a name is never both with and without a version. The Stack therefore stays a list of strings everywhere it travels: the web app's saved state and its JSON export, the `update_stack` Page tool, and the MCP server's `stack` argument ([ADR 0002](0002-mcp-server-as-a-stateless-delivery-channel.md)). Old Stacks, plain names, are still valid as they are, and a Scan's package and version map straight onto an entry.

A version is checked only when the entry's name is the Threat's package exactly (for Maven, also the artifact id; for Go, also the module's last segment without `/vN`; with no ecosystem, the product or its last word). A whole-word match, the rule that makes a Threat Mine, is not enough: `tar` matches the package `tar-fs` and `core` matches `@theia/core`, and checking a version against another package's range could wrongly say "not affected" and drop a real Threat from Mine. Any other match, and any Threat whose affected versions are unknown, stays Mine and is Unconfirmed: a wrong Unconfirmed costs a tag, a wrong "not affected" hides a Threat.

Considered:

- A Stack of objects, `{ name, versions[] }`. Neater, but it changes the export format, the MCP input schema and the Page tools, and needs a migration of every saved Stack, for no gain the string form lacks.
- Checking versions on any whole-word match. Rejected for the reason above.
- Accepting loose versions (`7.x`, `^1.2`, `latest`). Rejected: they can't be compared with a range, so they would behave like no version at all, silently. Only a version starting with a digit (after an optional `v`) is accepted.

Consequences: a familiar name that is not a package (`log4j` for `log4j-core`) gets its version checked against nothing and stays Unconfirmed, so the add box suggests exact package names after `@`. The `name@version` form is part of the MCP tool contract: changing it means a major version of `@watchdog-sec/mcp`.
