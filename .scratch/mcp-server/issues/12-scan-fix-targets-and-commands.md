# Make the Scan's fix target and commands right for every ecosystem

Status: done
Blocked by: 11

## Why

The live feed showed that the Scan recommends wrong or missing upgrades:

- a major-version jump;
- a garbage target from Go pseudo-versions;
- `go mod edit -toolchain` for every Go module;
- a Gradle line for `pom.xml`;
- no command at all for crates.io, Packagist, RubyGems and NuGet;
- GitHub advisories reduced to their first range, which hides matches on other branches.

The MCP fix plan leads with these commands. See spec §5 and [Which fixed version a Scan tells the user to upgrade to](09-scan-fix-target.md).

## What to build

- In `@watchdog-sec/core`:
  - version-token extraction from `fixed`;
  - `fixTarget(installed, threats)`, which replaces `highestFixed`;
  - `fixCommand(…, version, format?)` with the full table in spec §5, plus `fixCommands(threat)` for the Threat detail (Maven gets both its Maven and Gradle lines);
  - `matchDeps` sorted by Risk.
- `Finding.target` and `Finding.cmd` come from these. When no version can be picked, both are `''`.
- In web, the Scan and the detail pane use the new functions. The pane shows each of `fixCommands` with its label, and a Scan finding with no target says "No fixed version known".
- In `apps/web/scripts/collect/ghsa.ts`, join every `vulnerabilities` entry for the first package's name into `affected` and `fixed` with `·`.

## Acceptance criteria

- [ ] Unit tests for each rule:
  - `next 14.2.10` with `12.3.5 · 13.5.9 · 14.2.25 · 15.2.3` gives `14.2.25`;
  - xz `5.6.1` with "Revert to 5.4.6, or 5.6.2+" gives `5.6.2`;
  - `2.17.1 (Java 8+)` gives `2.17.1`;
  - a Go pseudo-version comes through whole;
  - two Threats on one dependency give the higher of their targets;
  - prose with no version gives `''`.
- [ ] Unit tests give one command per row of the spec §5 table, plus Maven's two `fixCommands`.
- [ ] A collector unit test turns a GHSA fixture with two ranges for one package into `affected: "A < B · C < D"` and `fixed: "B · D"`, and a version on the second branch is now matched.
- [ ] `matchDeps` puts an Exploited finding above a higher-CVSS one that isn't Exploited.
- [ ] The web Scan and detail pane show the new commands, and the existing e2e tests pass (update the expectations that encoded the old commands).

## Comments

- 2026-11-28: Implemented on `feat/mcp-server`; see the commit for this ticket.
