# Render the Scan results App view

Status: done
Blocked by: 16, 17

## Why

The fix plan is the main reason to render a view: numbered upgrades in Risk order, with commands to copy. See spec §6.

## What to build

- A view at `ui://watchdog/scan.html`, linked from `scan_dependencies`. It is the prototype's "Scan B" fix plan, with Scan A's CVE chips.
  - The header, the numbered steps, an Exploited step number in the critical colour, and "No fixed version known" steps.
  - One "Copy all <eco> commands (n)" per ecosystem with more than one finding.
  - The files scanned and skipped, the OSV.dev box, the stale, overdue, clean and OSV-failed states, and the footer.
- **Drilling in**: a CVE chip makes the view `tools/call get_threat` and renders the Threat card (shared with issue 17) in place, with "← Back to Scan results".

## Acceptance criteria

- [ ] Playwright, in the test host, at 360px and 760px in dark and light: no sideways overflow, plus the normal, clean, stale, overdue and OSV-failed fixtures.
- [ ] Steps appear in Risk order. "Copy all npm commands" copies every npm command separated by newlines.
- [ ] Clicking a chip sends `tools/call get_threat { id }` to the stub, shows the card, and Back returns to the plan with its scroll position.
- [ ] Inspector smoke: `--app-info` on `scan_dependencies` exits 0, and on `search_threats` exits 2.

## Comments

- 2026-11-28: Implemented on `feat/mcp-server`; see the commit for this ticket.
