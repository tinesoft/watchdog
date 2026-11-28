# Scan Gradle and .NET dependency files

Status: done
Blocked by: 11, 12

## Why

The feed already has 84 NuGet Threats and 51 Maven Threats, but a Scan can read neither Gradle nor .NET files. See spec §5.

## What to build

- `Ecosystem` gains `NuGet`.
- New parsers:
  - `gradle.lockfile`: resolved `group:artifact:version=…` lines, giving Maven dependencies. `build.gradle(.kts)` are not read.
  - `packages.lock.json`: NuGet's resolved versions.
  - `*.csproj`: `<PackageReference Include="…" Version="…">`.
- `SCAN_FORMATS` matches `*.csproj` by extension, and `detectFormat` sniffs the new formats from pasted text.
- Each `Dep` records the format it came from, so `fixCommand` can pick the Maven or the Gradle line.
- The web Scan's list of accepted files shows the new formats.

## Acceptance criteria

- [ ] Parser unit tests on realistic fixtures for the three formats, including a `.csproj` with no `Version` (skipped), a lockfile's transitive entries, and duplicates removed.
- [ ] A Maven finding from `gradle.lockfile` gets the Gradle command, and one from `pom.xml` gets the `mvn` command.
- [ ] A web e2e test scans a pasted `packages.lock.json` and shows a NuGet finding with `dotnet add package`.

## Comments

- 2026-11-28: Implemented on `feat/mcp-server`; see the commit for this ticket.
