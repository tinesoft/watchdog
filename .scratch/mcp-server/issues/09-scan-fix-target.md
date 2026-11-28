# Which fixed version a Scan tells the user to upgrade to

Type: grilling
Status: resolved
Blocked by:

## Question

Today `highestFixed` (in `@watchdog-sec/core`, also used by the web Scan) picks the highest version mentioned in a Threat's free-text `fixed` field. So `next 14.2.10` is told to go to `15.2.3`, when `14.2.25` (on the same major) fixes it. [What the Scan results and Threat detail App views look like](05-prototype-app-views.md) makes this prominent, because the fix plan leads with the command.

Decide:

- Should the target be the lowest fixed version above the installed one on the same major, then the same minor, then the highest?
- How is that chosen from free-text `fixed` values like `12.3.5 · 13.5.9 · 14.2.25 · 15.2.3`, `2.17.1 (Java 8+)` or `Revert to 5.4.6, or 5.6.2+`?
- With several Threats on one dependency, is the target the lowest version that fixes all of them?
- Does the change land in core for both web and mcp, and what do `target` and `cmd` show when no version can be picked?

## Answer

Decided with the maintainer on 2026-11-28. **The scope was widened** from the version jump to "what a Scan tells the user to upgrade to, with which command, and which dependencies it can find", because the live feed showed bigger problems in the same place.

### Findings (live feed, 2026-11-28: 1,045 Threats, 980 with an ecosystem)

- No live Threat has more than one fixed version. The `12.3.5 · 13.5.9 · …` case exists only in the seed data.
- `scripts/collect/ghsa.ts` keeps only `vulnerabilities[0]`. A GitHub advisory that fixes several branches becomes a Threat that knows one range, so users on the other branches get **no match**, and a Scan can say "Clean" when it isn't.
- All 175 Go Threats are modules, but `fixCommand` gives every Go package `go mod edit -toolchain=go<v>`.
- For 32 of the 68 Go pseudo-version fixes, the `\d+(\.\d+)+` regex extracts a timestamp fragment (for example `0.20260812200004`) as the target.
- A `pom.xml` finding gets a Gradle `implementation(...)` line. crates.io (29), Packagist (68), RubyGems (12) and NuGet (84) Threats get no command. Gradle and .NET files can't be scanned.

### Decisions

- **Collector (`ghsa.ts`)**: map every entry of `vulnerabilities` for the **same package** as the first one. `affected` becomes their ranges joined with `·` (the grammar `isAffected` already reads), and `fixed` becomes their `first_patched_version`s joined with `·`. Entries for other packages stay ignored (out of scope).
- **Reading versions out of `fixed`**: split on `·` or `,`, and take the first version-shaped token of each part: `v?\d+(\.\d+)+(-[0-9A-Za-z.-]+)?`. So `2.17.1 (Java 8+)` gives `2.17.1`, and Go pseudo-versions come through whole. Prose with no token adds nothing.
- **Target**: `fixTarget(installed, threats)` replaces `highestFixed` in `@watchdog-sec/core`, for web and mcp.
  - For each Threat, take the lowest fixed version above `installed` **on the same major**. If there is none, take the lowest fixed version above `installed`. Otherwise there is no target.
  - The dependency's target is the highest of its Threats' targets: the lowest version that fixes all of them.
  - Examples: `next 14.2.10` → `14.2.25`. xz `5.6.1` with "Revert to 5.4.6, or 5.6.2+" → `5.6.2`.
- **Commands**: `fixCommand(threatOrDep, version, format?)`. In a Scan, `format` is the file the dependency came from.

  | Ecosystem                     | Command                                                                                                   |
  | ----------------------------- | --------------------------------------------------------------------------------------------------------- |
  | npm                           | `npm install name@v`                                                                                      |
  | PyPI                          | `pip install name==v`                                                                                     |
  | Go module                     | `go get module@v<v>`                                                                                      |
  | Go `stdlib`                   | `go mod edit -toolchain=go<v>`                                                                            |
  | Maven, from `pom.xml`         | `mvn versions:use-dep-version -Dincludes=g:a -DdepVersion=v -DforceVersion=true`                          |
  | Maven, from `gradle.lockfile` | `implementation("g:a:v")`, shown with "update the version in build.gradle"                                |
  | NuGet                         | `dotnet add package Name --version v`                                                                     |
  | crates.io                     | `cargo update -p name --precise v`                                                                        |
  | Packagist                     | `composer require "vendor/pkg:^v"`                                                                        |
  | RubyGems                      | `bundle update --conservative name`, shown with the target, since Bundler can't pin from the command line |
  - In the Threat detail (web pane, `get_threat`, the Threat card) there is no file to go by. A Maven Threat shows **both** lines, labelled Maven and Gradle. So `get_threat`'s `fixCommand` becomes **`fixCommands: { label, cmd }[]`**, which has one entry in most cases (this changes [The tool catalogue: names, inputs and outputs](04-tool-catalogue.md)). A Scan finding's `cmd` stays a single string.

- **New Scan formats** (in `SCAN_FORMATS`, so web, mcp and `check_repo` pick them up):
  - `gradle.lockfile`: resolved `group:artifact:version` lines. `build.gradle(.kts)` are not read; build scripts aren't evaluated.
  - `packages.lock.json` (NuGet's resolved versions).
  - `*.csproj` (`<PackageReference Include Version>`), which needs `SCAN_FORMATS` to accept a match on file extension, so the `paths` allow-list from the tool catalogue checks it by extension too.
  - `Ecosystem` gains `NuGet`.
- **No target**: the fix-plan step keeps its Risk position, and its command box is replaced by "No fixed version known: check its Advisories", which opens the Threat in the view (changed after review, 2026-11-28). The text answer says `fix: none known`. `target` and `cmd` are `''`.
- **Glossary**: **Scan** is redefined as checking a project's dependency files against the collected Threats, so it covers files read from disk by the MCP server as well as files pasted or dropped into the web app.
- No ADR.
