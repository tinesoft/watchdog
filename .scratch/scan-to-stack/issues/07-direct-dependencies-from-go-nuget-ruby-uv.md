# 07: Direct dependencies from go.mod, packages.lock.json, Gemfile.lock and uv.lock

Status: ready-for-agent
Blocked by: 03

**What to build:** scanning a `go.mod`, `packages.lock.json`, `Gemfile.lock` or `uv.lock` tells which packages are Direct dependencies, so the checklist starts with them ticked.

- [ ] `go.mod`: a requirement without a `// indirect` comment is direct
- [ ] `packages.lock.json`: `"type": "Direct"` is direct, in any target framework
- [ ] `Gemfile.lock`: gems in the `DEPENDENCIES` section are direct
- [ ] `uv.lock`: the root package's (and workspace members') dependencies are direct
- [ ] Tests for each format in the style of the existing format tests
