# Release @watchdog-sec/mcp and document the install

Status: done
Blocked by: 18

## Why

Users get the server through npm and one snippet for their agent. See spec §8.

## What to build

- **`nx.json` `release`**: groups `web` (`v{version}`, as today) and `mcp` (`mcp-v{version}`, `apps/mcp/CHANGELOG.md`, GitHub Release). Conventional commits scoped `mcp` or `core` bump `mcp`.
- **`release.yml`**:
  - Keep `web` unpublished.
  - Publish the `mcp` group to npm with provenance through trusted publishing (`id-token: write`, no token), only when its version was bumped.
  - Handle the first release the same way web's was: by hand, with `specifier`.
- **`apps/mcp/package.json`**: `repository`, `homepage`, `license`, `keywords` and `files` (`dist`, `README.md`, `CHANGELOG.md`).
- **Install docs**: the "Use from your coding agent" section in the root README and in `apps/mcp/README.md`:
  - every host in spec §8, with config keys checked against each host's current docs;
  - the generic stdio line;
  - the Claude Desktop note about absolute paths;
  - `WATCHDOG_FEED_URL` for forks;
  - `nx run mcp:inspect` for contributors.

## Acceptance criteria

- [ ] `pnpm nx release --dry-run` shows separate plans for `web` and `mcp`, and a `feat(mcp)` commit bumps only `mcp`.
- [ ] `npm pack` in `apps/mcp` holds only `dist/`, `README.md`, `CHANGELOG.md` and `package.json`, and `npx ./watchdog-sec-mcp-*.tgz` starts and answers `sweep_status` through the Inspector CLI.
- [ ] Every snippet in the README has been checked against its host's docs, with the date of the check in the PR description.

## Comments

- 2026-11-28: Implemented on `feat/mcp-server`; see the commit for this ticket.
- Host snippets checked against each host's docs on 2026-11-28. `pnpm pack` also ships the repo's LICENSE, which the MIT licence expects copies to carry. npm trusted publishing has to be configured for the package before the first publish (ticket 20).
