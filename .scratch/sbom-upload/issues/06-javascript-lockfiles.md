# 06: JavaScript lockfiles: yarn.lock, pnpm-lock.yaml, bun.lock

**What to build:** A developer or agent can Scan a Yarn, pnpm or Bun project from its lockfile, through the web Scan view, MCP (`paths` and `contents`) and the Page tool, and each finding suggests that tool's own command. See [spec](../spec.md), "New lockfiles" and "Fix commands".

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] `yarn.lock` classic (v1) and Berry are recognised by name and content and parsed to npm Deps, scoped packages included
- [x] `pnpm-lock.yaml` v6 to v9 is recognised by name and content and parsed to npm Deps
- [x] `bun.lock` (text) is recognised by name and content and parsed to npm Deps; `bun.lockb` is not read
- [x] Findings give `yarn add`, `pnpm add` or `bun add`, pinned to the target version
- [x] Hand-written parsers, no new runtime dependency in core, never throwing
- [x] MCP `paths` reads the three names; the web format hint lists them
- [x] Tested at the shared core Scan with inline contents
