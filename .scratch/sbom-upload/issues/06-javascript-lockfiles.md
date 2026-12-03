# 06: JavaScript lockfiles: yarn.lock, pnpm-lock.yaml, bun.lock

**What to build:** A developer or agent can Scan a Yarn, pnpm or Bun project from its lockfile, through the web Scan view, MCP (`paths` and `contents`) and the Page tool, and each finding suggests that tool's own command. See [spec](../spec.md), "New lockfiles" and "Fix commands".

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] `yarn.lock` classic (v1) and Berry are recognised by name and content and parsed to npm Deps, scoped packages included
- [ ] `pnpm-lock.yaml` v6 to v9 is recognised by name and content and parsed to npm Deps
- [ ] `bun.lock` (text) is recognised by name and content and parsed to npm Deps; `bun.lockb` is not read
- [ ] Findings give `yarn add`, `pnpm add` or `bun add`, pinned to the target version
- [ ] Hand-written parsers, no new runtime dependency in core, never throwing
- [ ] MCP `paths` reads the three names; the web format hint lists them
- [ ] Tested at the shared core Scan with inline contents
