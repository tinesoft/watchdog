# 05: Handle long checklists

Status: ready-for-agent
Blocked by: 04

**What to build:** a Scan of a 1,000-package file gives a checklist the user can actually work through. Direct dependencies come first and the packages pulled in by them sit in a collapsed group with a count. A filter box finds one package, and Select all / Select none change every row at once.

- [ ] When the file can tell, Direct dependencies are listed first, then a "Pulled in by them" group, collapsed with its count and expandable
- [ ] Rows in the Pulled in group can be ticked
- [ ] The filter narrows the rows by name and keeps every row's tick
- [ ] Select all and Select none apply to every row that has a checkbox, the visible ones when filtered
- [ ] The add count stays correct through filtering, collapsing and selecting
- [ ] An e2e spec with a large file that has Direct dependencies (a manifest-shaped or CycloneDX fixture is fine, as tickets 06–08 may not have landed)
- [ ] Screenshots at desktop and 390px checked
