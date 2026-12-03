# Spec: SBOMs and more lockfiles as Scan inputs

Status: ready-for-agent

A Scan already matches dependency files against the collected Threats by ecosystem, package and version. This spec widens what a Scan can read (CycloneDX and SPDX SBOMs, and six more lockfiles), and makes the result honest about what it could not check: dependencies whose Threats have unknown affected versions (**Unconfirmed**), and SBOM components no ecosystem covers (**not checked**). It moves the web Scan view onto the shared Scan in core, so the web app, the Page tool and the MCP server give the same answer.

Terms keep their `GLOSSARY.md` meaning. This spec adds no terms beyond those already recorded there: **Dependency file**, **SBOM** and **Unconfirmed**, and the rewording of **Scan**. Mine is not touched: it stays a name match against the Stack.

## Problem Statement

A developer who wants to know which Threats affect their software can only Scan one of eleven manifest and lockfile formats. Many projects use a lockfile watchdog cannot read (Yarn, pnpm, Bun, Poetry, uv, Pipenv), and many teams already produce an SBOM for a container image or a release that lists everything, including packages no single lockfile covers. They have no way to Scan that SBOM.

When a Scan does run, it is silently over-confident. A Threat whose affected versions are missing or written as free text ("Cloud service", "Most HTTP/2 implementations") never matches, so the developer is told "clean" when watchdog simply could not tell. On a two-thousand-component SBOM, that gap becomes most of the answer. And components outside the eight supported ecosystems (Debian, Alpine and RPM packages, binaries) would vanish from the result without a word.

The web Scan view also computes its result separately from the MCP and Page tools, so any new behaviour would have to be built twice and could drift.

## Solution

The developer drops or pastes a CycloneDX or SPDX SBOM, or any of six more lockfiles, into the Scan view, or an agent passes or points at one through the MCP server or the Page tool. The Scan reads it, matches every component by ecosystem, package and version as it does today, and shows:

1. **Findings**, unchanged: vulnerable dependencies in Risk order, each with the version to move to and the command.
2. **Unconfirmed**: Threats whose package matches a dependency but whose affected versions are unknown, after the findings, in Risk order, each showing the Threat's fixed text as published and no command.
3. **Not checked**: one line counting the SBOM components the Scan could not check, broken down by reason and package type, such as "450 components not checked: 412 deb · 30 rpm · 8 no version".

A large dropped file shows its name and component count instead of its text, and files up to 50 MB are accepted. The web Scan view, the Page tool and the MCP tool all compute this with the same shared Scan.

## User Stories

1. As a developer, I want to drop a CycloneDX JSON SBOM into the Scan view, so that I can check a whole container image or release against today's Threats.
2. As a developer, I want to drop an SPDX 2.x JSON SBOM into the Scan view, so that I can use the SBOM my build tool already produces.
3. As a developer, I want to paste an SBOM's text into the Scan view, so that I can Scan one I copied from a CI log.
4. As a developer, I want an SBOM recognised by its content even when its file name is unusual, so that I don't have to rename it first.
5. As a developer, I want the Scan to match each SBOM component's exact version against a Threat's affected versions, so that I only see Threats that affect the version I ship.
6. As a developer, I want npm, PyPI, Maven, Go, crates.io, RubyGems, Packagist and NuGet components in an SBOM checked the same way as in a lockfile, so that the result doesn't depend on which file I gave it.
7. As a developer, I want a scoped npm package (such as `@scope/name`) and a Maven `group:artifact` in an SBOM to match the same Threats as in my lockfile, so that package naming doesn't hide a Threat.
8. As a developer, I want components in nested CycloneDX components scanned too, so that bundled dependencies are not missed.
9. As a developer, I want the CycloneDX document's own subject (the image or app it describes) not counted as a dependency, so that the counts are true.
10. As a developer, I want to see how many SBOM components were not checked, so that I know how much of my software the result covers.
11. As a developer, I want the not-checked count broken down by reason and package type (deb, rpm, apk, generic, no version, no package URL), so that I can tell an OS-heavy image from a badly generated SBOM.
12. As a developer, I want to drop a `yarn.lock` (classic or Berry), so that Yarn projects can be Scanned.
13. As a developer, I want to drop a `pnpm-lock.yaml`, so that pnpm projects can be Scanned.
14. As a developer, I want to drop a `bun.lock`, so that Bun projects can be Scanned.
15. As a developer, I want to drop a `poetry.lock`, so that Poetry projects can be Scanned.
16. As a developer, I want to drop a `uv.lock`, so that uv projects can be Scanned.
17. As a developer, I want to drop a `Pipfile.lock`, including its develop packages, so that Pipenv projects can be Scanned.
18. As a developer, I want a finding from a new lockfile to suggest the command for that lockfile's tool (yarn, pnpm, bun, poetry, uv, pipenv), so that I can paste it straight into my project.
19. As a developer, I want a finding from an SBOM to suggest the ecosystem's default command, so that I still have a starting point even though an SBOM doesn't say which tool built it.
20. As a developer, I want Threats whose affected versions are unknown shown as Unconfirmed instead of hidden, so that "clean" never means "couldn't tell".
21. As a developer, I want Unconfirmed Threats kept apart from findings, after them, so that confirmed problems come first.
22. As a developer, I want each Unconfirmed Threat to show its fixed text as published, so that I can decide for myself whether my version is affected.
23. As a developer, I want no fix command on an Unconfirmed Threat, so that watchdog never suggests a certainty it doesn't have.
24. As a developer, I want a Threat whose affected text is only partly readable to count as a finding when a readable part already covers my version, so that a known match is never weakened to Unconfirmed.
25. As a developer, I want to drop a file of up to 50 MB, so that a large image SBOM is accepted.
26. As a developer, I want a large dropped file shown as its name and component count, not its full text, so that the tab stays responsive.
27. As a developer, I want to clear a dropped file and go back to pasting, so that I can start a new Scan.
28. As a developer, I want "Check with OSV.dev" to still send only components from the eight supported ecosystems, so that ticking it on an image SBOM doesn't send hundreds of OS package names off-site.
29. As a developer, I want the Scan view's results to be the same as the MCP and Page tools give for the same file, so that I can trust either.
30. As a coding agent using the MCP server, I want `scan_dependencies` with `paths` to read files named `bom.json`, `sbom.json`, `*.cdx.json`, `*.spdx.json` and `*.sbom.json`, so that I can Scan the SBOM a build left on disk.
31. As a coding agent, I want a file with an SBOM name whose content is not an SBOM reported as skipped, so that I know it wasn't Scanned rather than getting a wrong result.
32. As a coding agent, I want the six new lockfile names read from `paths`, so that I can Scan any supported project by pointing at its lockfile.
33. As a coding agent, I want Unconfirmed Threats in their own `unconfirmed` field, so that I can tell them from findings without reading prose.
34. As a coding agent, I want `unconfirmed` capped separately from findings, with its total count, so that a large SBOM never pushes real findings out of the result.
35. As a coding agent, I want the not-checked breakdown as structured data, so that I can report coverage to the user.
36. As a coding agent, I want the text summary to lead with findings and give Unconfirmed and not-checked one line each, so that the user reads the important part first.
37. As a coding agent in the open watchdog tab, I want the Page tool's Scan to accept SBOMs and the new lockfiles too, with the user's context on every Threat, so that it matches the Scan view.
38. As a maintainer, I want the web, the Page tool and the MCP server to share one Scan in core, so that a new format or rule is built and tested once.

## Implementation Decisions

**Shared Scan in core.** The `scan_dependencies` core module stays the one Scan. Its result gains:

- `unconfirmed`: one entry per dependency with at least one Unconfirmed Threat, carrying the dependency, its file and its Unconfirmed Threats in Risk order (each with its fixed text, as compact Threats already carry). Capped at 50 entries, separately from findings' 100, with its own truncation flag or total count.
- `notChecked`: per file, the count of components that could not be checked, keyed by reason. Reasons are a package type the Scan does not support (named by its package-URL type, such as `deb`), `no version` and `no package URL`. Empty for lockfiles and manifests, which already only yield supported packages.

The Page tool's output schema follows, as it is derived from the MCP output.

**Web uses the shared Scan.** The web Scan view stops calling the parse and match functions directly. It calls the shared Scan with one inline file (its name and text) and renders the structured result. Its OSV.dev step stays in the web app, as today, after the shared Scan (ADR 0001: the page's own fetch, opt-in).

**Unconfirmed rule.** A dependency matches a Threat when ecosystem and package name agree, as today. Then:

- If any recognised clause of the Threat's affected text covers the dependency's version, it is a finding.
- Otherwise, if the affected text is missing, or any of its clauses is not in the shared affected grammar, it is Unconfirmed.
- Otherwise (every clause is recognised and none covers the version), it is not affected.

This needs the affected grammar to tell "recognised and not covered" apart from "not recognised", which it doesn't today. That distinction belongs to the version module, next to the existing check.

**SBOM formats.** Two new Scan formats, CycloneDX and SPDX:

- **CycloneDX JSON**, version 1.4 and later, recognised by `bomFormat: "CycloneDX"`. Walk `components` recursively. The document's `metadata.component` is not a dependency.
- **SPDX 2.x JSON**, recognised by `spdxVersion` starting `SPDX-2`. Each package's package URL comes from its external references of type `purl`.
- Not supported: CycloneDX XML, SPDX tag-value, RDF and SPDX 3.0.

**Package URL to Dep.** Map package-URL types to Scan ecosystems: `npm` → npm (namespace joins as `@scope/name`), `pypi` → PyPI (name normalised as the requirements parser does), `maven` → Maven (`namespace:name`), `golang` → Go (`namespace/name`), `cargo` → crates.io, `gem` → RubyGems, `composer` → Packagist (`namespace/name`), `nuget` → NuGet. Percent-encoding is decoded. Version comes from the package URL, or the component's own version field when the package URL has none. Anything else goes into `notChecked` by reason.

**File names.** SBOMs are recognised by the name patterns `bom.json`, `sbom.json`, `*.cdx.json`, `*.spdx.json` and `*.sbom.json`, then confirmed by content. A file with an SBOM name whose content is not a supported SBOM is skipped as not parseable. Content sniffing (for pasted text, or a file with another name) also recognises both SBOM formats. The same allowlist governs the MCP `paths` reader, which today only accepts exact names and `*.csproj`, so the format-of-a-name check learns these compound patterns.

**New lockfiles.** Six new Scan formats, each with a parser and a content sniff:

- `yarn.lock` (classic v1 and Berry), npm
- `pnpm-lock.yaml` (v6 to v9), npm
- `bun.lock` (the text lockfile; `bun.lockb` is out of scope), npm
- `poetry.lock`, PyPI
- `uv.lock`, PyPI
- `Pipfile.lock` (`default` and `develop`), PyPI

Parsers follow the existing ones: hand-written, no new runtime dependency in core, never throwing (a file that can't be parsed is reported as not parseable).

**Fix commands.** The fix-command module learns the tool behind each new lockfile: `yarn add`, `pnpm add`, `bun add`, `poetry add`, `uv add`, `pipenv install`, each pinned to the target version. An SBOM gives the ecosystem's default command, as a file of unknown format does today.

**Web Scan view.**

- The dropped-file limit rises from 5 MB to 50 MB.
- A dropped file over about 200 KB is held in state but not put into the paste box. The drop area shows its name and component count, with a way to clear it.
- The format hint under the drop area lists the new formats.
- New result sections: Unconfirmed, after the findings, and the not-checked line.
- Pasting is unchanged.

**OSV.dev.** The opt-in check queries only Deps from the eight supported ecosystems, as today. Components counted as not checked are never sent. MCP and web behave the same.

**Text summary.** The MCP and Page tool text leads with findings, as now. Then one line for Unconfirmed ("N Unconfirmed: affected versions unknown") and one line for not-checked with its breakdown.

## Testing Decisions

**What makes a good test here.** Tests assert what a caller sees: the structured Scan result and its text for given file contents and a given set of Threats. They do not assert which parser ran or any internal helper's shape. Every test builds small inline files and a handful of Threats. No real multi-megabyte SBOM is checked in; a generated one is fine for the size test.

**Seam 1, main: the shared core Scan** (`dispatch('scan_dependencies', { contents }, sweep)`). Prior art: the `scan_dependencies` describe block in the core tools tests, and the format tests in core. Covers:

- each new lockfile and both SBOM formats: detected by name and by content, and parsed
- package-URL mapping for all eight ecosystems, including scoped npm, Maven and percent-encoding
- nested CycloneDX components, and the excluded document subject
- the Unconfirmed rule's three outcomes, including a partly readable affected text that still confirms
- the `unconfirmed` cap and count
- the `notChecked` breakdown
- fix commands for each new lockfile tool, and the default for an SBOM
- the text summary lines

The Page-tool variant gets one parity case in the existing user-context tests.

**Seam 2: MCP `paths`** (the MCP server's Scan tests). One test: `bom.json`, `*.cdx.json`, `*.spdx.json` and a new lockfile on disk are read, and a `bom.json` that isn't an SBOM is skipped. Prior art: the existing temp-repo setup in those tests.

**Seam 3: web Scan view** (Playwright). One test: dropping a generated SBOM over 200 KB shows its name and component count, not its text, and the result shows a finding, the Unconfirmed section and the not-checked line. Prior art: the NuGet Scan e2e test, which routes a custom Threats feed.

**Version comparison per ecosystem.** Handled test-first as its own ticket: add failing cases from real versions (PEP 440 post-releases, Maven qualifiers, Go pseudo-versions, Ruby pre-releases) at the version module's existing tests, and fix only what they show.

## Out of Scope

- Making Mine version-aware, or Stack entries carrying versions.
- Matching components outside the eight ecosystems (OS packages, binaries) against Threats with no ecosystem, by name or through OSV.dev. This is a follow-up, and it likely needs an update to ADR 0001 for what OSV.dev is sent.
- Threat aliases, and linking OSV.dev results to Threats or confirming Unconfirmed Threats through OSV.dev.
- Scanning several files at once in the web Scan view.
- Showing which package pulled a dependency in.
- New manifest formats (`pyproject.toml`, `Pipfile`, `Cargo.toml`, `Gemfile`, `composer.json`, Gradle build files, `Directory.Packages.props`), `go.sum` and `bun.lockb`.
- CycloneDX XML, SPDX tag-value, RDF and SPDX 3.0.
- Changing how manifests turn version ranges into a version.

## Further Notes

- Most Threats in the seed data have no ecosystem, and several have free-text affected versions, so the Unconfirmed section will be visible on real Scans from day one. That's intended: it shows where the collected data is weak.
- The per-ecosystem version comparison ticket can run in parallel with everything else. It changes no interface.
- Follow-up ideas, each to grill on its own: OS packages through OSV.dev, Threat aliases, multi-file web Scan, version-aware Mine.
