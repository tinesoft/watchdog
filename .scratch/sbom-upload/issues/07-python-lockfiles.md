# 07: Python lockfiles: poetry.lock, uv.lock, Pipfile.lock

**What to build:** A developer or agent can Scan a Poetry, uv or Pipenv project from its lockfile, through the web Scan view, MCP (`paths` and `contents`) and the Page tool, and each finding suggests that tool's own command. See [spec](../spec.md), "New lockfiles" and "Fix commands".

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] `poetry.lock` is recognised by name and content and parsed to PyPI Deps, names normalised as for `requirements.txt`
- [ ] `uv.lock` is recognised by name and content and parsed to PyPI Deps; the project itself is not a dependency
- [ ] `Pipfile.lock` is recognised by name and content, with both `default` and `develop` packages
- [ ] Findings give `poetry add`, `uv add` or `pipenv install`, pinned to the target version
- [ ] Hand-written parsers, no new runtime dependency in core, never throwing
- [ ] MCP `paths` reads the three names; the web format hint lists them
- [ ] Tested at the shared core Scan with inline contents
