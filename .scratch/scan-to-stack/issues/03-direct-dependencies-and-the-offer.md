# 03: The Scan says which packages are Direct dependencies, and builds the offer

Status: ready-for-agent
Blocked by: None (can start immediately)

**What to build:** from any Dependency file, `core` can say which packages are Direct dependencies, or that the file can't tell. Given a Scan and the current Stack, it gives the checklist the web app will draw: which rows, in which group and order, which start ticked, and which are new, in your stack or replace other entries. This is the prefactor the UI and the format tickets stand on. See the spec's Implementation Decisions.

- [ ] Each package a Scan reads says whether it is a Direct dependency, and the read says whether the file's format can tell
- [ ] Manifests (`package.json`, `requirements.txt`, `pom.xml`, `*.csproj`) count every package as direct
- [ ] Every other format says it can't tell, until tickets 06–08 teach it
- [ ] One pure offer function, taking the Scan's packages, findings, Unconfirmed matches and the Stack, returns rows with: the entry (`name@version`, full Maven and Go names), the group, the starting tick, and the state (new / in your stack / replaces, with the entries replaced)
- [ ] Order and ticks follow the spec: Direct first, or vulnerable and Unconfirmed first in Risk order. "Replaces" rows start unticked
- [ ] A package whose entry the Stack would refuse is left out
- [ ] Applying the ticked rows uses `editStack` (remove the replaced entries, then add) and gives the expected Stack
- [ ] Tests for the read in the style of the existing format tests, and for the offer in a new test file
