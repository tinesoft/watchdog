# Whether search_threats gets a ranked Threat list App view in this spec

Type: grilling
Status: resolved
Blocked by:

## Question

The stretch goal from charting is an App view for `search_threats`: a Threat list ranked by Risk. Is it part of this spec or a follow-up?

If it is in, decide:

- whether it starts from the prototype's rejected Scan layout C (a flat table ranked by Risk, rows that stack when narrow);
- how paging (`offset`, `total`, `truncated`) works inside the view, by calling `search_threats` again from the view;
- whether a row drills into the Threat card, as the Scan does.

See [What the Scan results and Threat detail App views look like](05-prototype-app-views.md) and [The tool catalogue: names, inputs and outputs](04-tool-catalogue.md).

## Answer

Ruled **out of scope** with the maintainer on 2026-11-28. `search_threats` ships as text and `structuredContent` only.

Why:

- The hosts that matter most (Claude Code, Codex) never render App views.
- The text answer is already a ranked list.
- The Scan results and Threat detail views already set the pattern.
- Adding a view later is backward compatible: a `_meta.ui` link plus a new `ui://` resource, a minor bump under the versioning rule in [How the MCP server is published and installed](06-distribution-and-install.md).

Design note for a follow-up:

- Start from prototype layout C (a flat table ranked by Risk, with rows that stack when narrow).
- Page with a "Show 20 more" button that calls `search_threats` again from the view with `offset`.
- Open a row's Threat card in place, as the Scan does.
- `--app-info` for `search_threats` then expects exit 0.
