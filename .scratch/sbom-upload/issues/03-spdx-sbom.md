# 03: SPDX 2.x JSON SBOM

**What to build:** A developer or agent can Scan an SPDX 2.x JSON SBOM exactly as a CycloneDX one: same file names, same package-URL mapping, same not-checked breakdown, through the web Scan view, MCP and the Page tool. See [spec](../spec.md), "SBOM formats".

**Blocked by:** 02

**Status:** ready-for-agent

- [ ] Recognised by content (`spdxVersion` starting `SPDX-2`) and by the SBOM file names
- [ ] Each package's package URL comes from its external references of type `purl`; a package without one counts as `no package URL`
- [ ] Packages map to Deps and not-checked reasons the same way as for CycloneDX
- [ ] SPDX 3.0, tag-value and RDF are not recognised as SBOMs
- [ ] Tested at the shared core Scan with inline contents
- [ ] The web format hint lists SPDX
