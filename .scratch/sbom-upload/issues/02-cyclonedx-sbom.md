# 02: CycloneDX SBOM, end to end

**What to build:** The first SBOM slice. A developer drops or pastes a CycloneDX JSON SBOM (1.4 and later) into the Scan view, or an agent passes it through MCP `contents` or `paths` or the Page tool, and gets findings for its components, plus a **not checked** line saying how many components the Scan could not check and why. See [spec](../spec.md): "SBOM formats", "Package URL to Dep", "File names", "OSV.dev", "Text summary".

**Blocked by:** 01

**Status:** resolved

- [x] Recognised by content (`bomFormat: "CycloneDX"`) and by the names `bom.json`, `sbom.json`, `*.cdx.json`, `*.spdx.json`, `*.sbom.json`
- [x] MCP `paths` reads files with those names; a file with an SBOM name whose content is not a supported SBOM is skipped as not parseable
- [x] Package URLs map to all eight ecosystems: scoped npm as `@scope/name`, PyPI names normalised, Maven `namespace:name`, Go and Packagist `namespace/name`, with percent-encoding decoded; the version falls back to the component's version field
- [x] Nested components are scanned; `metadata.component` is not a dependency
- [x] Findings from an SBOM give the ecosystem's default fix command
- [x] The shared Scan's result carries `notChecked` per file, keyed by reason: unsupported package-URL type (by type, such as `deb`), `no version`, `no package URL`; empty for lockfiles and manifests
- [x] The text summary gives one not-checked line with its breakdown, after findings; the web Scan view shows the same line
- [x] With "Check with OSV.dev", not-checked components are never sent
- [x] Tested at the shared core Scan with inline contents, plus one MCP `paths` test for the file names and the skipped fake SBOM
- [x] The web format hint lists CycloneDX
