# Where the MCP package lives and how it shares watchdog's logic

Type: grilling
Status: resolved
Blocked by: 01, 02

## Question

What is the workspace layout for the MCP server: its path and Nx project (`apps/mcp` vs `packages/mcp`), and the seam for sharing `match`, `scan`, `risk`, `osv`, `fixcmd` and `types` from `apps/web/src/lib` (extract to a shared lib, or import across projects)? How are the App views' HTML built and bundled into the package so that one `npx` install runs offline of the repo? What build tooling does it use (tsc, a bundler), and what does it cost the web app's build and CI?

## Answer

Decided with the maintainer on 2026-11-27.

- **Shared logic**: extract a private workspace package `packages/core`, named `@watchdog-sec/core`. It holds `types`, `match` (Mine), `risk`, `scan`, `version`, `fixcmd`, `osv` and `sweep` from `apps/web/src/lib`. The web-only modules (`debounce`, `export`, `favicon`, `icons`) stay in `apps/web`. `apps/web` (including `scripts/collect`, which imports `types`) and `apps/mcp` depend on it via `workspace:*`. It ships as TypeScript source with no build of its own: Astro/Vite compile it for web, and esbuild bundles it into mcp. It stays pure logic plus types. Its only I/O is `queryOsv`, which takes its `fetch` as a parameter. `pnpm-workspace.yaml` gains `packages/*`.
  - Rejected: importing `../web/src/lib` across projects (Nx can't see the dependency, and web internals become an interface), and copying the modules (they drift).
  - Rejected names: `@watchdog-sec/feed` (too close to "Source", which the glossary says to avoid), `@watchdog-sec/threats` (too narrow).
- **The MCP server**: `apps/mcp`, Nx project `mcp`. Its commitlint scope `mcp` comes automatically from `config-nx-scopes`. The npm name is decided in [How the MCP server is published and installed](06-distribution-and-install.md).
- **Server build**: esbuild bundles the server plus `@watchdog-sec/core` into one ESM `dist/index.js` with a `#!/usr/bin/env node` shebang. `@modelcontextprotocol/server`, `@modelcontextprotocol/ext-apps` and `zod` stay as regular npm dependencies, kept external. Rejected: bundling every dependency (users can't audit or patch the SDK separately), and `tsc` per-file output (it would need extension changes in core plus a core build).
- **App views**: vanilla TypeScript using the ext-apps view client, with no framework, matching the web app. At build time esbuild bundles each view's JS and CSS and inlines them into a single HTML string, which goes inside the server bundle. The server serves views from memory and reads no files at runtime, which suits views that have no network access. Rejected: Vite with a single-file plugin (a second build tool for two small views).
- **Design tokens**: the token layer (CSS custom properties) moves from `apps/web/src/styles/design.css` into `@watchdog-sec/core`, imported by web and by the views. Which tokens the views use is left to [What the Scan results and Threat detail App views look like](05-prototype-app-views.md). Hosts also pass their theme in as CSS variables.
- **CI**: `mcp` gets `lint`, `typecheck` (`tsc --noEmit`), `test` (vitest) and `build` (esbuild) targets. The existing `nx affected` steps pick them up with no workflow change. A change to `@watchdog-sec/core` marks `web` affected too. There is no `e2e` target for mcp until the testing strategy is settled. Release wiring belongs to [How the MCP server is published and installed](06-distribution-and-install.md).
- No new glossary terms and no ADR: this is reversible structure, not a domain change.
