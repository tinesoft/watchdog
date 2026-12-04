# 08: Direct dependencies from a CycloneDX dependency graph

Status: ready-for-agent
Blocked by: 03

**What to build:** scanning a CycloneDX SBOM that has a dependency graph tells which components are Direct dependencies of the main component, so the checklist starts with them ticked. An SBOM without a graph still says it can't tell.

- [ ] The components that the `dependencies` entry for `metadata.component` lists are direct
- [ ] A CycloneDX SBOM with no main component, or no graph entry for it, says it can't tell
- [ ] SPDX still says it can't tell
- [ ] Only components the Scan checks are affected: not-checked components stay out of the offer
- [ ] Tests in the style of the existing SBOM tests
