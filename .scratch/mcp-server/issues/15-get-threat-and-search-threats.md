# Add get_threat and search_threats

Status: done
Blocked by: 12, 14

## Why

These answer "what is CVE-X" and "what affects package Y" in any agent, from text and structured content alone. See spec §3 and §4.

## What to build

- `get_threat`: the full Threat with `fixCommands` and `reports` (joined from `reports.json`). An unknown id gives `threat: null` with the CVE hint.
- `search_threats`: every filter in spec §4, Risk order, `limit` and `offset`, `total` and `truncated`, and the one-line text format.
- `stack` and `mine` handling, with `isError` for `mine` without `stack`.
- Text warnings for stale, overdue and sample data, and a footer naming the feed's host when it isn't the default.
- Both tools without App views for now. Issue 17 links `get_threat` to its view.

## Acceptance criteria

- [ ] Integration tests for each filter and combination: case-insensitive id, unknown id, a non-CVE id hint, `publishedSince` with month-only dates, `severity` as a minimum, `mine` with and without `stack`, and paging past the end.
- [ ] Every success result's `structuredContent` passes its `outputSchema`, and no text uses the word "new".
- [ ] On the 2,534-Threat feed, `search_threats` with `limit=100` and `get_threat` stay under 40,000 characters of text and 150,000 in total.
- [ ] Inspector smoke: `tools/call` for both tools with `--format json` returns the expected fields.

## Comments

- 2026-11-28: Implemented on `feat/mcp-server`; see the commit for this ticket.
