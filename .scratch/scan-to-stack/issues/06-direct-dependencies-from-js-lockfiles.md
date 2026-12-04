# 06: Direct dependencies from JS lockfiles

Status: ready-for-agent
Blocked by: 03

**What to build:** scanning a `package-lock.json` (v2 or v3), `pnpm-lock.yaml` or `bun.lock` tells which packages are Direct dependencies, so the checklist starts with them ticked.

- [ ] `package-lock.json` v2/v3: the root package's dependency lists (all kinds) are direct
- [ ] `package-lock.json` v1 says it can't tell
- [ ] `pnpm-lock.yaml`: the importers' dependencies are direct
- [ ] `bun.lock`: the workspaces' dependencies are direct
- [ ] In a monorepo or workspace lockfile, a package is direct when any project lists it
- [ ] A package that is both direct and pulled in, at the same version, is direct
- [ ] Tests for each format, including a workspace case, in the style of the existing JS lockfile tests
