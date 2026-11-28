# Add scan_dependencies and the check_repo prompt

Status: done
Blocked by: 12, 13, 14

## Why

This is the main job for a coding agent: check this repo's dependencies and say what to upgrade. See spec §4.

## What to build

- `scan_dependencies` with `paths` or `contents` (exactly one), and `checkOsv`.
  - `paths` resolve against `cwd`, and absolute paths are accepted.
  - The `SCAN_FORMATS` allow-list is checked by name or extension **before** any read.
  - `unparsed` collects files that are skipped, unparseable or missing.
  - OSV through `queryOsv` with the User-Agent. An OSV failure sets `osvError`.
  - Risk order, and the 100-findings cap with `truncated`.
  - The grouped text format, including `fix: none known`.
- The `check_repo` prompt, with `path` and `checkOsv`, as in spec §4.
- No App view yet. Issue 18 links it.

## Acceptance criteria

- [ ] Integration tests on a temporary fake repo (`package-lock.json`, `services/api/pom.xml`, `tools/go.mod`, `app.csproj`, a `Dockerfile`, a broken `package.json`, a missing path):
  - relative and absolute paths both work;
  - the `Dockerfile` is never opened (assert with a spy on file reads);
  - the broken and missing files go into `unparsed`;
  - no error message or text contains file contents.
- [ ] `paths` and `contents` together, or neither, gives `isError`.
- [ ] OSV: hits already covered by watchdog are dropped, and a 503 gives `osvError` with the call still succeeding.
- [ ] With 150 matching findings, the result holds 100, sets `truncated`, and stays under the spec §3 size limits.
- [ ] Inspector smoke: `tools/call scan_dependencies` on the fixture repo, and `prompts/get --prompt-name check_repo`.

## Comments

- 2026-11-28: Implemented on `feat/mcp-server`; see the commit for this ticket.
