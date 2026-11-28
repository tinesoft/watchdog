# Extract the shared logic into @watchdog-sec/core

Status: done
Blocked by:

## Why

The MCP server needs the same Mine, Risk, Scan, version, fix-command, OSV and Sweep-timing logic as the web app, without forking it. See spec §1.

## What to build

- Create `packages/core` (`@watchdog-sec/core`): private, TypeScript source only, `exports` for `.`, `./tokens.css` and `./testing`. Add `packages/*` to `pnpm-workspace.yaml`.
- Move `types`, `match`, `risk`, `scan`, `version`, `fixcmd`, `osv` and `sweep` from `apps/web/src/lib`, with their tests. `debounce`, `export`, `favicon` and `icons` stay in web.
- Move the colour-token layer (`body, .wd-dark` and `.wd-light` blocks) from `apps/web/src/styles/design.css` into `packages/core/tokens.css`, and import it from web.
- Move the 2,534-Threat generator (`apps/web/e2e/large.ts`) and expose it, with the seed fixtures, through `@watchdog-sec/core/testing`.
- Point `apps/web` (including `scripts/collect` and `scripts/shot.ts`) at `@watchdog-sec/core` (`workspace:*`).
- Give core Nx targets `lint`, `typecheck` and `test`.
- No behaviour change.

## Acceptance criteria

- [ ] `pnpm nx run-many -t lint typecheck test build` passes, and the web e2e suite passes unchanged.
- [ ] `apps/web/src/lib` holds only the web-only modules, and nothing imports across `../web/src/lib`.
- [ ] `nx graph` shows `web → core`. A change in `packages/core` marks `web` as affected.
- [ ] A screenshot of the web app (`scripts/shot.ts`) matches the one taken before the move, in both themes.

## Comments

- 2026-11-28: Implemented on `feat/mcp-server`; see the commit for this ticket.
