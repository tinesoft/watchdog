# Spec: versions in the Stack

Status: ready-for-agent

A Stack entry can carry the exact version the user runs (`next@15.1.0`). A Threat whose affected versions leave out every version the user gave for its exact package is no longer Mine. When a version can't be checked, the Threat stays Mine and is Unconfirmed. Settled with the maintainer by grilling on 2026-12-04. The vocabulary is in `GLOSSARY.md` (Stack, Stack entry, Mine, Unconfirmed), the format and the exact-package rule are in [ADR 0004](../../docs/adr/0004-stack-entries-as-name-at-version-strings.md), and the UI is in the design (`docs/design/Main.dc.html`, synced from the artifact on 2026-12-04).

## Problem Statement

My Stack says what I run by name only. Every Threat about `next` is Mine, whether or not it touches the version I deploy. In today's feed half the Threats carry an affected range, so watchdog could tell me which ones really hit me, but it doesn't know my version. My stack fills with Threats I have already patched or never ran, the Dog barks for them, and I end up triaging "Not affected" by hand, Threat by Threat.

## Solution

When I add something to my Stack I can add the version I run, as `next@15.1.0`, from the add box or from the chip of a name already in my Stack. I can add several versions of one name. watchdog then checks each Threat whose package is exactly that name against my versions:

- If none of my versions is affected, the Threat leaves My stack, drops the Mine step in Risk, and the Dog doesn't bark for it. It is still listed in All Threats, and in the Inbox if it is new.
- If one is affected, the Threat stays Mine, and its detail panel tells me what to upgrade to on the major I run.
- If my version can't be checked (the Threat's affected versions are unknown, or my entry only matched it by a word that isn't its exact package), the Threat stays Mine, ranks as before, and is marked Unconfirmed, with a line saying why.

My stack tells me how many Threats match my Stack by name but not my versions, and shows them on request, so I can see watchdog checked them rather than missed them. A name with no version behaves as today. Agents using the Page tools or the MCP server see the same verdicts.

## User Stories

1. As a developer, I want to add `next@15.1.0` to my Stack, so that only the Threats that affect Next.js 15.1.0 are Mine.
2. As a developer, I want to add a version to a name already in my Stack from its chip, so that I don't have to retype the name.
3. As a developer, I want to add several versions of one name (`tar@7.5.30` and `tar@6.2.1`), so that a Threat is Mine when it affects any release line I run.
4. As a developer, I want my chip to show the name once with its versions inside it, so that I can read my Stack at a glance.
5. As a developer, I want to remove one version from a chip, so that I can stop tracking a release line I've retired.
6. As a developer, I want removing a name's last version to keep the plain name, so that I don't lose the name I still run.
7. As a developer, I want removing a name to remove all its versions, so that one click takes the whole thing out.
8. As a developer, I want adding a version to replace the plain name, so that adding a version is never silently ignored.
9. As a developer, I want adding a plain name to replace its versions, so that I can go back to "every version" in one step.
10. As a developer, I want a short message when a version replaces the plain name or the reverse, so that I know what changed.
11. As a developer, I want `@theia/core@1.73.0` to read as the package `@theia/core` with version `1.73.0`, so that scoped npm packages work.
12. As a developer, I want `v1.2.3`, `2.0-beta9`, `9.6p1` and Go pseudo-versions to be accepted, so that I can type versions as my ecosystem writes them.
13. As a developer, I want `7.x`, `^1.2` or `latest` to be refused with a message saying a version must be exact, so that I don't think a version is checked when it can't be.
14. As a developer, I want `tar@` with nothing after it to be refused with a message asking for the version, so that I know what's missing.
15. As a developer, I want `@1.2.3` or `tar@@1.2.3` to be refused with a message asking for a name, so that a mistyped entry never lands in my Stack.
16. As a developer, I want the add box to suggest exact package names from the feed after I type `@` (`log4j@` suggests `log4j-core`), so that my versions are checkable.
17. As a developer, I want picking a suggested package to fill `log4j-core@` and wait for my version, so that I finish the entry in the same box.
18. As a developer, I want a Threat on my exact package whose range leaves out my versions to leave My stack, so that My stack holds only what hits me.
19. As a developer, I want such a Threat to stay in All Threats, and in the Inbox if it's new, so that nothing in the feed is hidden from me.
20. As a developer, I want the Dog not to bark for a Threat my versions aren't affected by, so that the alarm means something.
21. As a developer, I want such a Threat not to count as Mine in Risk, so that the Threats that hit me rank above it.
22. As a developer, I want My stack to say "N threats match your stack by name, but not the versions you run" with a "Show them" link, so that I can see what was checked.
23. As a developer, I want "Show them" to open All Threats with a removable "Not affected by your versions" filter, so that I can review them and go back.
24. As a developer, I want a Threat on my exact package whose range includes my version to stay Mine, so that the real hits are still flagged.
25. As a developer, I want its detail panel to say "next 15.1.0 · affected" and "Upgrade to 15.2.3, the lowest fix on 15.x.", so that I know the one action to take.
26. As a developer, I want the panel to say when there's no fix on my major yet, and show what the fix text says, so that I'm not sent to a wrong version.
27. As a developer, I want a Threat with no readable affected range to stay Mine and be marked Unconfirmed, so that missing data never hides a Threat from me.
28. As a developer, I want a Threat my versioned entry matched only by a word, not by its exact package, to stay Mine and be Unconfirmed, so that `tar@7.5.30` is never checked against `tar-fs`.
29. As a developer, I want an UNCONFIRMED tag on the row of an Unconfirmed Threat, so that I can tell it from a confirmed hit in the list.
30. As a developer, I want the panel to say why a Threat is Unconfirmed (range unreadable or unknown, or matched by name and not by package, with the entry to add to check it), so that I can resolve it.
31. As a developer, I want an Unconfirmed Threat to rank like any Mine Threat, so that missing data doesn't push it down.
32. As a developer, I want the Dog to bark for an Unconfirmed Threat that is Exploited, so that doubt errs on the side of the alarm.
33. As a developer, I want a "not affected" line in the panel of a Threat my versions cleared, saying which range left it out, so that I can double-check the verdict.
34. As a developer, I want a Threat that a plain name also matches to be Mine with no Unconfirmed tag, so that a plain name keeps today's meaning.
35. As a developer, I want my Stack saved before this change to load unchanged, so that upgrading costs me nothing.
36. As a developer, I want an export made before this change to import unchanged, and an export with versions to round-trip, so that moving my data is safe.
37. As a developer, I want the presets to show as added when their name is in my Stack with versions, so that the quick-add list stays truthful.
38. As a developer, I want the alert levels and browser notifications to follow the new Mine, so that I'm not notified about Threats my versions aren't affected by.
39. As a developer using an agent in the browser, I want `update_stack` to accept `name@version` with the same rules and errors as the add box, so that the agent and I edit the same Stack the same way.
40. As a developer using an agent, I want `update_stack` to report which entries a version replaced, so that I can check what the agent did before confirming.
41. As a developer using an agent, I want the Threat tools to return `unconfirmed` and, per versioned entry that names the Threat, its verdict, so that "am I affected by CVE-X?" gets the same answer the panel gives.
42. As a developer using the MCP server, I want its `stack` argument to accept `name@version`, so that an agent outside the browser checks my versions too.
43. As a developer using the MCP server, I want a plain list of names to work as before, so that my existing setup doesn't break.
44. As a maintainer, I want one rule in the shared core for the web app, the Page tools and the MCP server, so that they never disagree about Mine.
45. As a maintainer, I want the version comparison and the affected grammar to be the ones Scan uses, so that a Scan and the Stack agree on the same package and version.

## Implementation Decisions

**Vocabulary.** Use `GLOSSARY.md`'s terms: Stack, Stack entry, Mine, Unconfirmed, Risk, Dog. The code's "term" for a Stack item becomes "Stack entry" in new names, docs and tool descriptions (`GLOSSARY.md` lists "term" under _Avoid_).

**Stack entry format** (ADR 0004).

- The Stack stays a list of strings, each `name` or `name@version`. The last `@` after the first character splits them. Entries are trimmed and lowercased, as today.
- A version is valid when it starts with a digit, after an optional `v`. A name is valid when it is not empty, contains no `@` after its first character, and, if it starts with `@`, contains a `/`.
- One entry per version. A name is never both plain and versioned. Adding `name@version` removes the plain `name`. Adding a plain `name` removes every `name@…`. Removing a name removes all its entries. Removing a name's last version leaves the plain name. A new entry takes the place of the first entry it replaces, so the Stack keeps its order.
- Saved state, exports and imports keep their shape. An old Stack is valid as it is. An invalid entry found when loading saved state or an import is dropped, so a hand-edited file can't put an uncheckable version in the Stack.

**Matching (one function in the core, the deep module of this spec).**

- Input: a Threat and the Stack. Output, for each Stack entry that names the Threat as a whole word in its title, product or package (today's rule): the entry, and one of
  - `plain`: no version;
  - `affected`, with the upgrade target on the entry's major, or none;
  - `not affected`;
  - `unconfirmed`, with why: `range` (the affected versions are missing or a clause can't be read) or `name` (the entry's name is not the Threat's exact package).
- Rolled up per Threat:
  - Mine when any entry is plain, affected or unconfirmed.
  - Unconfirmed when it is Mine and no entry is plain or affected.
  - "Cleared by your versions" when at least one entry names it and none makes it Mine.
- Exact names of a Threat's package: its package, ignoring case. For Maven, also the artifact id. For Go, also the module's last path segment without a `/vN` suffix. For a Threat with no registry ecosystem, also its product and the product's last word.
- Versions are compared with Scan's comparison and checked with Scan's affected grammar. The verdict "unknown" from that grammar means `unconfirmed` (`range`).
- The upgrade target is picked the way Scan picks a fix: the lowest fixed version on the major the entry runs.
- `isMine` keeps its signature and returns the rolled-up Mine. Its callers (Risk, the Inbox rule, the Dog, alerts, My stack, the Page tools and the MCP tools) follow without changes to their own logic.

**Web app** (as drawn in the design):

- **Add box:** accepts `name@version`. After `name@`, the suggestions are exact package names from the current feed that contain `name`, the short form where one counts (Maven artifact id, Go last segment). Picking one fills `package@`. Validation errors show under the box.
- **Stack chips:** one chip per name, its versions as removable pills, a "+ version" button that opens a version field in the chip, and ✕ to remove the name. A toast confirms when a version replaces the plain name or the reverse.
- **Row:** an UNCONFIRMED tag after ◆ MY STACK on Unconfirmed Threats.
- **Detail panel:** a "Your version" box, one line per versioned entry that names the Threat, with its verdict and note: the upgrade target, "no fix on N.x yet", the range that cleared it, or why it is Unconfirmed. A plain entry adds no line.
- **My stack:** a muted line, "N threats match your stack by name, but not the versions you run." "Show them" opens All Threats with a removable "Not affected by your versions" filter. Changing view clears the filter.
- **Presets:** shown as added when their name is in the Stack, versioned or not. Removing a preset removes all its entries.
- The rows cache keeps its keys. The Stack is already one of them, so verdicts are recomputed only when the Stack, the data, triage or seen change.

**Tools** (Page tools, and the MCP server through the shared core):

- **`update_stack`:** `add` and `remove` take Stack entries, with the same validation and replacement rules as the add box. An invalid entry is an error that changes nothing. The output keeps `stack`, `added` and `removed`, and `removed` lists the entries a replacement took out. Its description says what a Stack entry is.
- **Threat outputs** (`get_threat`, `search_threats`, and any tool that returns `mine`) gain:
  - `unconfirmed`: true when the Threat is Mine and Unconfirmed;
  - `stackVersions`: one item per versioned entry that names the Threat, with its `entry`, its `verdict` (`affected`, `not affected` or `unconfirmed`), and, when it applies, a `fixTarget` or a `reason` (`range` or `name`).
    Both are present only when a Stack is in play, like `mine`.
- **MCP `stack` argument:** accepts Stack entries. Its description gives `next@15.1.0` as an example. Adding these output fields is backwards compatible for the npm package.

## Testing Decisions

A good test drives a seam from outside and checks what a user or an agent would see: a verdict, a tool's output, what the screen shows. It never checks internal helpers. The three seams, agreed with the maintainer:

1. **Core matching**, unit tests on the matching function and `isMine`:
   - a version inside or outside a range;
   - several versions of one name;
   - pre-release, `p` and `v` versions;
   - exact names for npm (scoped), Maven artifact id, Go `/vN`, and no-ecosystem products;
   - a whole-word match that isn't the package (`tar` and `tar-fs`) giving `unconfirmed` (`name`);
   - a missing or unreadable range giving `unconfirmed` (`range`);
   - plain plus versioned entries on one Threat;
   - the upgrade target, and none on the major.

   Prior art: the `isMine` and `versions` blocks in the core tests, and the fix-target tests.

2. **Core Stack rules and the tool contract**, through the tools:
   - `update_stack` with `name@version`: replace in both directions, refusing invalid entries, and `removed` listing replaced entries;
   - `get_threat` and `search_threats` returning `unconfirmed` and `stackVersions`.

   Prior art: the update-stack-and-set-note tests and the tools tests. The MCP parity test keeps the MCP and the Page tools in step.

3. **The web app**, Playwright against the seed or a routed `threats.json`:
   - adding `next@15.1.0` and the toast;
   - the refusal messages;
   - suggestions after `@`;
   - chips with versions, "+ version", and removing the last version;
   - the UNCONFIRMED tag;
   - the "Your version" box in each case;
   - the My stack line and its filter;
   - the Dog not barking for a cleared Exploited Threat, and barking for an Unconfirmed one;
   - an old saved state and an old export loading unchanged.

   Prior art: the Scan Unconfirmed spec, the re-exploited spec (routed data, old exports), and the returning-user helper. Screenshot the Stack editor and the detail panel at 390px and on desktop, and compare them with the design (`docs/agents/design.md`).

## Out of Scope

- Adding a Scan's packages and versions to the Stack (its own ticket later; this spec makes `name@version` the target format).
- Loose versions or ranges in the Stack (`7.x`, `>=7`, `^1.2`).
- Ecosystem-qualified entries (`npm:requests`). A name matches a package of that name in any ecosystem.
- Changing the Risk order or the Inbox rule beyond what the new Mine implies.
- Marking a Threat's Triage status automatically from a version verdict.
- Collecting more affected ranges. Threats with no range stay Unconfirmed until a Source supplies one.

## Further Notes

- About 50% of Threats in the 2026-12-03 feed carry an affected range, and 16 of the 18 Exploited ones do. The other half will show as Unconfirmed for versioned entries, by design.
- A familiar name that isn't a package (`log4j`) will always be Unconfirmed when versioned. The suggestions after `@` are the fix. ADR 0004 records why the rule is strict.
- The design's sample Stack (`next@15.1.0`, `windows`, `openssh@9.6p1`, `follow-redirects@1.15.9`) shows each case on the seed Threats.
