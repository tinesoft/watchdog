# Spec: add a Scan's packages to the Stack

Status: ready-for-agent

Settled with the maintainer by grilling on 2026-12-04. It adds one domain term, **Direct dependency** (see `GLOSSARY.md`). Stack, Mine, Scan, Unconfirmed, Dependency file and SBOM keep their meaning. It stays inside ADR 0004: Stack entries are `name@version` strings, and a Scan's package and version map straight onto an entry.

## Problem Statement

A Scan tells me which of a project's packages are vulnerable today, and then it forgets them. To hear about tomorrow's Threats against the same packages (in the Inbox, from the Dog, through alerts) I have to put them in my Stack, and the only way is to type them into the Stack's add box, one `name@version` at a time. A real project has dozens of packages I care about and hundreds pulled in by them, so in practice my Stack never matches what I actually run, and Threats against my real dependencies don't reach my Inbox.

## Solution

After a Scan, an **Add to my stack** button in the Scan's summary line opens a checklist of the packages the Scan checked, each as the `name@version` the Scan found. The packages most worth watching start ticked: the file's Direct dependencies when the file says which those are, otherwise the vulnerable and Unconfirmed packages. Packages already in my Stack say so, and a package whose name is in my Stack with another version, or with no version, says what it would replace and starts unticked. One click on **Add N to my stack** adds the ticked ones, a toast confirms it, and **Undo** puts my Stack back exactly as it was. I stay on the Scan.

## User Stories

1. As a developer who just ran a Scan, I want an "Add to my stack" button next to the Scan's summary, so that I can start watching these packages without leaving the Scan.
2. As a developer, I want the checklist to open only when I ask for it, so that the Scan's findings stay the focus of the view.
3. As a developer, I want each row to show the package as the `name@version` the Scan found, so that I know exactly what will go into my Stack.
4. As a developer, I want packages added with their version, so that Threats that don't affect the version I run stay out of My stack.
5. As a developer scanning a `package-lock.json`, I want my project's Direct dependencies ticked and the rest unticked, so that one click adds what I chose to depend on, not hundreds of packages I never picked.
6. As a developer scanning a `go.mod`, I want modules marked `// indirect` treated as pulled in, so that only the modules I require directly start ticked.
7. As a developer scanning a `pnpm-lock.yaml`, `bun.lock`, `packages.lock.json`, `Gemfile.lock` or `uv.lock`, I want the Direct dependencies recognised from the file, so that the right packages start ticked.
8. As a developer scanning a manifest (`package.json`, `requirements.txt`, `pom.xml`, a `.csproj`), I want every package treated as direct, so that they all start ticked.
9. As a developer scanning a CycloneDX SBOM that has a dependency graph, I want the components the main component depends on treated as direct, so that the SBOM gets the same starting ticks as a lockfile.
10. As a developer scanning a file that can't say which packages are direct (`yarn.lock`, `Cargo.lock`, `composer.lock`, `poetry.lock`, `Pipfile.lock`, `gradle.lockfile`, an SPDX SBOM, a CycloneDX SBOM with no graph), I want the vulnerable and Unconfirmed packages ticked and listed first, so that the urgent ones get watched without me adding the whole file.
11. As a developer whose file says which packages are direct, I want the Direct dependencies listed first and the packages pulled in by them in a collapsed group with a count, so that a 1,000-package lockfile doesn't bury the ones I care about.
12. As a developer, I want to expand the "Pulled in by them" group and tick packages in it, so that I can watch a transitive package I know matters.
13. As a developer, I want a filter box over the checklist, so that I can find one package in a long list.
14. As a developer, I want "Select all" and "Select none", so that I can start from either end instead of clicking hundreds of boxes.
15. As a developer, I want the add button to read "Add N to my stack" with the current count, so that I always know how many entries I'm about to add.
16. As a developer, I want the add button disabled when nothing is ticked, so that I can't add nothing.
17. As a developer, I want a package already in my Stack at the same version shown as "in your stack" with no checkbox, so that I can see it is covered and can't add it twice.
18. As a developer with `next@14.2.0` in my Stack who scanned `next@15.1.0`, I want the row labelled "replaces next@14.2.0" and unticked, so that I decide whether my Stack's version is out of date.
19. As a developer who ticks a "replaces" row, I want the old entry swapped for the scanned one, so that outdated versions don't pile up and keep Threats Mine that no longer affect me.
20. As a developer who runs two projects on different versions of a package, I want "replaces" rows to start unticked, so that a Scan of one project doesn't silently drop the other project's version.
21. As a developer with plain `next` in my Stack, I want the scanned `next@15.1.0` labelled "replaces next" and unticked, so that I don't narrow what I watch without choosing to.
22. As a developer, I want Maven packages added by their full `group:artifact` name and Go modules by their full module path, so that their names don't match unrelated Threats by a short word such as `core` or `sys`.
23. As a developer, I want a toast saying "Added N to your stack" after I add, so that I know it worked.
24. As a developer who added the wrong packages, I want Undo on that toast to restore my Stack exactly as it was, replaced entries included, so that a mistaken click costs nothing.
25. As a developer, I want to stay on the Scan after adding, so that I can keep working through its findings.
26. As a developer, I want the new entries to show up in My stack, the Inbox and the Dog's bark straight away, so that a Threat already in the feed against a package I just added is no longer missed.
27. As a developer with watchdog open in two tabs, I want the added entries to reach the other tab like any other Stack edit, so that both tabs agree on my Stack.
28. As a developer who dropped a large SBOM that the Scan holds out of the paste box, I want the same checklist, so that big files get the same feature.
29. As a developer scanning an SBOM, I want only the components the Scan checked offered, so that components it couldn't check (OS packages, generic components) don't flood the list.
30. As a developer on a phone, I want the checklist to fit a 390px screen, so that I can use it on mobile.
31. As a keyboard and screen-reader user, I want the checklist's boxes, groups and buttons labelled and reachable by keyboard, with each row's state written as a word, so that I can use it without a mouse or colour.
32. As the maintainer, I want the checklist designed in the design artifact first and confirmed by me before it is synced and built, so that the UI matches what I want.

## Implementation Decisions

- **Design first, with a maintainer gate.** The checklist, its button in the Scan summary, both layouts (Direct and Pulled in, or one list), the "in your stack" and "replaces …" rows, and the Undo toast are drawn in the design artifact first, desktop and 390px, following the design-source workflow in `docs/agents/design.md`. A design ticket publishes it and ends `ready-for-human`. A sync ticket, blocked by it and started only once the maintainer confirms, syncs it locally. The UI tickets are blocked by the sync ticket. The `core` tickets are not.
- **Direct dependencies come from the Scan's read of a file.** A `Dep` gains a flag for whether it is a Direct dependency, and the read of a file says whether its format can tell at all. Formats:
  - Every package is direct: `package.json`, `requirements.txt`, `pom.xml`, `*.csproj`.
  - Read from the file: `go.mod` (no `// indirect` comment), `package-lock.json` v2 and v3 (the root package's dependency lists), `pnpm-lock.yaml` (the importers), `bun.lock` (the workspaces), `packages.lock.json` (`"type": "Direct"`), `Gemfile.lock` (the `DEPENDENCIES` section), `uv.lock` (the root package's dependencies), CycloneDX (the `dependencies` entry of the main component, when there is one).
  - Can't tell: `yarn.lock`, `Cargo.lock`, `composer.lock`, `poetry.lock`, `Pipfile.lock`, `gradle.lockfile`, `package-lock.json` v1, SPDX, and a CycloneDX SBOM with no graph.
  - A workspace or monorepo lockfile counts a package as direct when any of its projects lists it.
  - A package listed both directly and as pulled in (same name and version) counts as direct.
- **One pure `core` function builds the offer.** Its inputs are the Scan's packages (with the direct flag and whether the file can tell), its findings, its Unconfirmed matches and the current Stack. It returns the checklist rows. Each row has:
  - the Stack entry it would add: `name@version`, normalised like any Stack entry, with the full name for Maven (`group:artifact`) and Go (the module path)
  - its group: Direct, Pulled in, or the single list
  - whether it starts ticked
  - its state: new, in your stack (the exact entry is there), or replaces (with the entries it would take out: other versions of the name, or the plain name)

  Order: when the file can tell, Direct dependencies first, then Pulled in. When it can't, vulnerable and Unconfirmed packages first, in Risk order, then the rest by name. Starting ticks: Direct dependencies, or, when the file can't tell, vulnerable and Unconfirmed packages. "Replaces" rows always start unticked, and "in your stack" rows have no tick. A package whose entry the Stack would refuse is left out of the offer.

- **Adding goes through the existing Stack edit rules.** The ticked rows are applied with `editStack`: first remove the entries that ticked "replaces" rows replace, then add the ticked entries. The web app, the `update_stack` Page tool and the MCP server keep one set of Stack rules.
- **Undo covers the add.** The add records the persisted state before and after, and offers Undo on the toast, widening the existing Undo, which today only undoes an agent's last write. Undo restores the Stack as it was, unless the state has changed since (another tab, another edit), which is the existing Undo's rule. The toast reads "Added N to your stack".
- **Web state.** The Scan view's ephemeral state gains whether the checklist is open, the filter text, whether the Pulled in group is expanded, and the set of rows unticked or ticked away from their starting tick. Running a new Scan or clearing it resets them. Nothing about the checklist is persisted. Only the Stack it edits is.
- **Scope of the offer.** Only packages the Scan checked are offered. SBOM components it couldn't check are not. A held (large) dropped file gets the same offer.
- **No contract changes.** The Stack stays a list of strings (ADR 0004). The Page tools and the MCP server are unchanged.

## Testing Decisions

- Tests check behaviour through public interfaces: what a file read returns, what the offer returns, and what the user sees and can do in the app. Not how the parsers or the view do it internally.
- **`core`, the Scan's read of a file:** for each format, file text in, then which packages come back as Direct dependencies and whether the format can tell. Include a workspace or monorepo case for each lockfile that has one, a `go.mod` with `// indirect`, `package-lock.json` v1 against v3, and a CycloneDX SBOM with and without a graph. Prior art: the format, JS lockfile and SBOM tests in the `core` package.
- **`core`, the offer function:** in a new test file. Cases:
  - starting ticks when the file can tell and when it can't
  - Risk order of vulnerable and Unconfirmed packages
  - "in your stack" for the exact entry
  - "replaces" for another version and for a plain name, starting unticked
  - full Maven and Go names
  - entries the Stack would refuse left out
  - applying the ticked rows with `editStack` to give the expected Stack

  Prior art: the Stack versions and Stack entries tests in the `core` package.

- **Web app, end to end:** one Playwright spec:
  - scan a lockfile that has Direct dependencies
  - open the checklist and check the starting ticks and the collapsed Pulled in group
  - untick a row, tick a "replaces" row, then add
  - check the toast, then check My stack shows the new and replacing entries
  - Undo, and check the Stack is as before

  A second, shorter case scans a file that can't tell and checks that only the vulnerable and Unconfirmed packages start ticked. A 390px check sits with the existing mobile spec. Prior art: the Scan Unconfirmed, Scan SBOM and Stack versions e2e specs.

- Every UI ticket screenshots the changed state at 390px and on desktop before it is reported done (`docs/agents/design.md`).

## Out of Scope

- Remembering which Scan or file a Stack entry came from, or updating "this project's" entries on a later Scan. The Stack stays plain strings.
- Page tool and MCP server changes. Agents can already pass a Scan's packages to `update_stack`.
- Warning about short package names (`debug`, `ms`, `core`) that make unrelated Threats Mine by a whole-word match.
- Matching Scan-added entries by their exact package only. That redefines Mine and needs its own grilling and ADR.
- Offering SBOM components the Scan didn't check.
- Reading Direct dependencies from a manifest that sits beside a lockfile, for example `yarn.lock` with its `package.json`. The Scan reads one file at a time.

## Further Notes

- Follow-up ideas from the grilling: exact-package matching for Scan-added entries, and offering unchecked SBOM components (OS packages in container SBOMs would make product Threats Mine).
- Accepted cost: a Direct dependency with a common short name can make unrelated Threats Mine, marked Unconfirmed. The checklist lets the user untick it.
