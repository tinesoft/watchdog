# 05: Handle long checklists

Status: done
Blocked by: 04

**What to build:** a Scan of a 1,000-package file gives a checklist the user can actually work through. Direct dependencies come first and the packages pulled in by them sit in a collapsed group with a count. A filter box finds one package, and Select all / Select none change every row at once.

- [x] When the file can tell, Direct dependencies are listed first, then a "Pulled in by them" group, collapsed with its count and expandable
- [x] Rows in the Pulled in group can be ticked
- [x] The filter narrows the rows by name and keeps every row's tick
- [x] Select all and Select none apply to every row that has a checkbox, the visible ones when filtered
- [x] The add count stays correct through filtering, collapsing and selecting
- [x] An e2e spec with a large file that has Direct dependencies (a manifest-shaped or CycloneDX fixture is fine, as tickets 06–08 may not have landed)
- [x] Screenshots at desktop and 390px checked

## Comments

2026-12-05: built. Each group draws at most 200 rows (`OFFER_DRAWN` in `apps/web/src/scripts/state.ts`), then "{n} more. Filter to find one." ("{n} more, by name. …" for the single list). A tick re-renders the whole view: with a 1,200-row Pulled in group expanded, `perf.spec.ts` measures about 29 ms at 4× CPU, against 36 ms for 500 rows and 66 ms (over the 50 ms budget) for all 1,200. A narrowed group is capped the same way, so its "more" line stays while a filter matches more than 200 rows. Select all / Select none follow the ticket: unfiltered they reach every row with a box, collapsed or undrawn; filtered, only the rows the filter keeps. They are kept as per-entry flips, so no Select-all base is stored. At 390px a long Maven or Go name now wraps after its `:` or `/` before it breaks inside a part.
