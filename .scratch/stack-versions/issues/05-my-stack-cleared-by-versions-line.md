# Show what your versions cleared from My stack

Status: ready-for-agent
Blocked by: 01

## Why

Threats the user recognises by name drop out of My stack once versions are added. Without a trace, the user can't tell whether watchdog checked them or missed them. See [the spec](../spec.md), user stories 22–23, and the design (the `.linkbtn` line under the list, and the "Not affected by your versions" filter).

## What to build

- In My stack, under the list (after "Show more"), a muted line: "N threats match your stack by name, but not the versions you run.", followed by a "Show it" or "Show them" link. N counts Threats cleared by the user's versions: at least one Stack entry names them and none makes them Mine. The line is hidden when N is 0.
- The link opens All Threats with the category, Exploited filter and search reset, and a removable "Not affected by your versions ✕" filter showing only those Threats. The page size resets.
- Removing the filter, or changing view, clears it. Export CSV exports what is shown.

## Acceptance criteria

- [ ] e2e: with `follow-redirects@1.15.9` in the Stack, My stack shows "1 threat matches…". "Show it" lists only CVE-2024-28849 in All Threats with the filter on, and ✕ shows all Threats again.
- [ ] e2e: with no versioned entries, the line is absent.
- [ ] Screenshot of the line at 390px and on desktop, compared with the design.
