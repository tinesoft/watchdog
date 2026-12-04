// SBOMs: CycloneDX JSON and SPDX 2.x JSON. Components become Deps through their package URL; the rest are counted
// as not checked, by reason. Hand-written, like the other parsers.
import type { Dep, Ecosystem } from './scan.ts'
import { pypiName } from './scan-python.ts'

export const SBOM_FORMATS = ['CycloneDX', 'SPDX'] as const
export type SbomFormat = (typeof SBOM_FORMATS)[number]

/** File names an SBOM goes by. The content still decides whether it is one. */
export const SBOM_NAMES = [
  'bom.json',
  'sbom.json',
  '*.cdx.json',
  '*.spdx.json',
  '*.sbom.json',
] as const

/**
 * Components the Scan could not check, counted by reason: a package-URL type it does not support
 * (such as `deb`), `no version` or `no package URL`.
 */
export type NotChecked = Record<string, number>

/** An SBOM's Deps, and what it held that the Scan could not check. */
export interface SbomRead {
  deps: Dep[]
  notChecked: NotChecked
}

/** A component as any SBOM format gives it: its package URL and its own version field. */
export interface SbomComponent {
  purl?: string
  version?: string
}

/** The SBOM format a parsed JSON document is, or null. */
export function sniffSbom(j: unknown): SbomFormat | null {
  if (typeof j !== 'object' || j === null) return null
  const o = j as Record<string, unknown>
  if (o.bomFormat === 'CycloneDX') return 'CycloneDX'
  if (typeof o.spdxVersion === 'string' && o.spdxVersion.startsWith('SPDX-2')) return 'SPDX'
  return null
}

/**
 * The Scan ecosystem of each supported package-URL type, and how its namespace and name make the
 * package name the lockfile parsers write.
 */
const ECOSYSTEMS: Record<string, { eco: Ecosystem; name: (ns: string[], name: string) => string }> =
  {
    npm: { eco: 'npm', name: (ns, n) => [...ns, n].join('/') },
    pypi: { eco: 'PyPI', name: (_, n) => pypiName(n) },
    maven: { eco: 'Maven', name: (ns, n) => [ns.join('.'), n].filter(Boolean).join(':') },
    golang: { eco: 'Go', name: (ns, n) => [...ns, n].join('/') },
    cargo: { eco: 'crates.io', name: (_, n) => n },
    gem: { eco: 'RubyGems', name: (_, n) => n },
    composer: { eco: 'Packagist', name: (ns, n) => [...ns, n].join('/') },
    nuget: { eco: 'NuGet', name: (_, n) => n },
  }

const decode = (s: string) => {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

/** The Dep a component stands for, or why it could not be checked. */
export function componentDep(c: SbomComponent): Dep | string {
  const m = typeof c.purl === 'string' ? /^pkg:\/*([^/]+)\/(.+)$/i.exec(c.purl.trim()) : null
  if (!m) return 'no package URL'
  const type = m[1]!.toLowerCase()
  const known = Object.hasOwn(ECOSYSTEMS, type) ? ECOSYSTEMS[type] : undefined
  if (!known) return type
  // pkg:type/namespace/name@version?qualifiers#subpath
  const path = m[2]!.split(/[?#]/)[0]!
  const at = path.lastIndexOf('@')
  const segments = (at > 0 ? path.slice(0, at) : path).split('/').filter(Boolean).map(decode)
  const name = segments.pop()
  const raw = at > 0 ? decode(path.slice(at + 1)) : typeof c.version === 'string' ? c.version : ''
  const version = known.eco === 'Go' ? raw.replace(/^v/, '') : raw
  if (!name) return 'no package URL'
  if (!version.trim()) return 'no version'
  return { name: known.name(segments, name), version: version.trim(), eco: known.eco }
}

/** The Deps of a list of components, with the rest counted as not checked. */
export function sbomDeps(components: SbomComponent[]): SbomRead {
  const deps: Dep[] = []
  const notChecked: NotChecked = {}
  for (const c of components) {
    const d = componentDep(c)
    if (typeof d === 'string') notChecked[d] = (notChecked[d] ?? 0) + 1
    else deps.push(d)
  }
  return { deps, notChecked }
}

type CdxComponent = SbomComponent & { 'bom-ref'?: string; components?: CdxComponent[] }

/**
 * The bom-refs the main component's dependency graph entry lists, or null when there is no main
 * component, it has no bom-ref, or the graph has no entry for it.
 */
function cdxDirectRefs(j: {
  metadata?: { component?: { 'bom-ref'?: string } }
  dependencies?: { ref?: string; dependsOn?: string[] }[]
}): Set<string> | null {
  const main = j.metadata?.component?.['bom-ref']
  if (typeof main !== 'string') return null
  const entry = (Array.isArray(j.dependencies) ? j.dependencies : []).find(d => d?.ref === main)
  if (!entry) return null
  return new Set(Array.isArray(entry.dependsOn) ? entry.dependsOn : [])
}

/**
 * Every component, nested ones included. The document's own subject is not one. When the
 * dependency graph has an entry for the main component, the components it lists are direct.
 */
function cycloneDx(text: string): SbomRead {
  const j = JSON.parse(text) as Parameters<typeof cdxDirectRefs>[0] & {
    components?: CdxComponent[]
  }
  const direct = cdxDirectRefs(j)
  const deps: Dep[] = []
  const notChecked: NotChecked = {}
  const walk = (cs: CdxComponent[] | undefined) => {
    for (const c of Array.isArray(cs) ? cs : []) {
      const d = componentDep(c)
      if (typeof d === 'string') notChecked[d] = (notChecked[d] ?? 0) + 1
      else deps.push(direct ? { ...d, direct: direct.has(c['bom-ref'] ?? '') } : d)
      walk(c.components)
    }
  }
  walk(j.components)
  return { deps, notChecked }
}

interface SpdxPackage {
  SPDXID?: string
  versionInfo?: string
  externalRefs?: { referenceType?: string; referenceLocator?: string }[]
}

/**
 * Every package, its package URL taken from its `purl` external reference. The packages the
 * document describes are its own subject, not dependencies.
 */
function spdx(text: string): SbomRead {
  const j = JSON.parse(text) as {
    SPDXID?: string
    documentDescribes?: string[]
    packages?: SpdxPackage[]
    relationships?: {
      spdxElementId?: string
      relationshipType?: string
      relatedSpdxElement?: string
    }[]
  }
  const doc = j.SPDXID ?? 'SPDXRef-DOCUMENT'
  const subjects = new Set(Array.isArray(j.documentDescribes) ? j.documentDescribes : [])
  for (const r of Array.isArray(j.relationships) ? j.relationships : []) {
    if (r?.spdxElementId === doc && r.relationshipType === 'DESCRIBES' && r.relatedSpdxElement)
      subjects.add(r.relatedSpdxElement)
  }
  const all: SbomComponent[] = []
  for (const p of Array.isArray(j.packages) ? j.packages : []) {
    if (typeof p !== 'object' || p === null) continue
    if (p.SPDXID && subjects.has(p.SPDXID)) continue
    const refs = Array.isArray(p.externalRefs) ? p.externalRefs : []
    const purl = refs.find(r => r?.referenceType?.toLowerCase() === 'purl')?.referenceLocator
    all.push({ purl, version: p.versionInfo })
  }
  return sbomDeps(all)
}

export const sbomParsers: Record<SbomFormat, (text: string) => SbomRead> = {
  CycloneDX: cycloneDx,
  SPDX: spdx,
}
