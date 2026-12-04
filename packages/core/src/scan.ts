import { fixCommand, fixTarget } from './fixcmd.ts'
import { risk } from './risk.ts'
import { bunLock, JS_LOCKFILES, pnpmLock, sniffJsLockfile, yarnLock } from './scan-js.ts'
import type { Threat } from './types.ts'
import {
  isPipfileLock,
  PYTHON_LOCK_FORMATS,
  pypiName,
  pythonLockParsers,
  sniffPythonToml,
} from './scan-python.ts'
import { affectedVerdict, isAffected } from './version.ts'
import {
  type NotChecked,
  SBOM_NAMES,
  type SbomFormat,
  type SbomRead,
  sbomParsers,
  sniffSbom,
} from './scan-sbom.ts'

export type Ecosystem =
  'npm' | 'PyPI' | 'Maven' | 'Go' | 'crates.io' | 'RubyGems' | 'Packagist' | 'NuGet'
export interface Dep {
  name: string
  version: string
  eco: Ecosystem
  /** The file format it came from, which picks between the Maven and the Gradle command. */
  format?: ScanFormat
  /**
   * Whether the file lists it as a Direct dependency (true) or it was pulled in by another package
   * (false). Absent when the file's format can't tell. A parser that can tell sets it on every
   * package it returns.
   */
  direct?: boolean
}

export const SCAN_FORMATS = [
  'package.json',
  'package-lock.json',
  'requirements.txt',
  'go.mod',
  'Cargo.lock',
  'Gemfile.lock',
  'composer.lock',
  'pom.xml',
  'gradle.lockfile',
  'packages.lock.json',
  '*.csproj',
  ...JS_LOCKFILES,
  ...PYTHON_LOCK_FORMATS,
] as const
/** A lockfile or manifest format, named by its file name, or an SBOM format. */
export type ScanFormat = (typeof SCAN_FORMATS)[number] | SbomFormat

/** Every file name the Scan reads: lockfiles and manifests, then SBOMs. */
export const SCAN_NAMES = [...SCAN_FORMATS, ...SBOM_NAMES] as const

const baseName = (fileName: string) => fileName.toLowerCase().split(/[\\/]/).pop() ?? ''
/** Whether a base name fits a pattern: an exact name, or `*.` and an ending. */
const fits = (f: string, pattern: string) =>
  pattern.startsWith('*.') ? f.endsWith(pattern.slice(1)) : pattern.toLowerCase() === f

/** The format a file name stands for: its base name, or for `*.csproj` its extension. */
export function scanFormatOf(fileName: string): ScanFormat | null {
  const f = baseName(fileName)
  return SCAN_FORMATS.find(x => fits(f, x)) ?? null
}

/** Whether the Scan reads a file by this name: a lockfile, a manifest or an SBOM name. */
export function isScanName(fileName: string): boolean {
  const f = baseName(fileName)
  return SCAN_NAMES.some(x => fits(f, x))
}

const isSbomName = (fileName: string) => SBOM_NAMES.some(x => fits(baseName(fileName), x))
const parseJson = (t: string): unknown => {
  try {
    return JSON.parse(t)
  } catch {
    return null
  }
}

const clean = (v: string) =>
  v
    .trim()
    .replace(/^[\^~>=<v\s]+/, '')
    .split(/[\s,|]/)[0] ?? ''
/** Each package once; one listed both directly and as pulled in is direct. */
function unique(deps: Dep[]): Dep[] {
  const out = new Map<string, Dep>()
  for (const d of deps) {
    const key = `${d.eco}:${d.name}@${d.version}`
    const seen = out.get(key)
    out.set(key, seen?.direct ? { ...d, direct: true } : d)
  }
  return [...out.values()]
}

/** Pick a parser from the file name, falling back to sniffing the content. */
export function detectFormat(text: string, fileName = ''): ScanFormat | null {
  const hit = scanFormatOf(fileName)
  if (hit) return hit
  // An SBOM name is confirmed by the content: anything else under it is not parseable.
  if (isSbomName(fileName)) return sniffSbom(parseJson(text))
  const t = text.trimStart()
  const js = sniffJsLockfile(t)
  if (js) return js
  if (t.startsWith('{')) {
    try {
      const j = JSON.parse(t) as Record<string, unknown>
      const sbom = sniffSbom(j)
      if (sbom) return sbom
      if ('lockfileVersion' in j) return 'package-lock.json'
      if (isPipfileLock(j)) return 'Pipfile.lock'
      if (isNugetLock(j)) return 'packages.lock.json'
      // Any other JSON with packages is no format the Scan reads, such as SPDX 3.0.
      if ('content-hash' in j || 'packages' in j) return isComposerLock(j) ? 'composer.lock' : null
      return 'package.json'
    } catch {
      return null
    }
  }
  if (/<Project[\s>]/.test(t) && t.includes('<PackageReference')) return '*.csproj'
  if (/^\s*<project[\s>]/m.test(t) || t.includes('<dependencies>')) return 'pom.xml'
  if (/^module\s+\S+/m.test(t) || /^require\s/m.test(t)) return 'go.mod'
  const py = sniffPythonToml(t)
  if (py) return py
  if (/^\[\[package\]\]/m.test(t)) return 'Cargo.lock'
  if (/dependency locking/.test(t) || /^[\w.-]+:[\w.-]+:[^=\s:]+=/m.test(t))
    return 'gradle.lockfile'
  if (/^\s+specs:/m.test(t) || /^GEM$/m.test(t)) return 'Gemfile.lock'
  if (/^[A-Za-z0-9_.[\]-]+\s*==\s*\S+/m.test(t)) return 'requirements.txt'
  return null
}

/** Never throws: a file that cannot be read gives no dependencies. */
export function parseDeps(text: string, fileName = ''): Dep[] {
  return readDeps(text, fileName) ?? []
}

/** The dependencies in a file, or null when its format is unknown or it cannot be parsed. */
export function readDeps(text: string, fileName = ''): Dep[] | null {
  return readScan(text, fileName)?.deps ?? null
}

/** A file the Scan read: its format, its dependencies and the components it could not check. */
export interface ScanRead {
  format: ScanFormat
  deps: Dep[]
  /** Empty for lockfiles and manifests, which only hold packages the Scan supports. */
  notChecked: NotChecked
  /**
   * Whether the file says which packages are Direct dependencies: then each Dep's `direct` is set.
   * A parser can tell by setting `direct` on every Dep it returns.
   */
  tellsDirect: boolean
}

/** What a file holds, or null when its format is unknown or it cannot be parsed. Never throws. */
export function readScan(text: string, fileName = ''): ScanRead | null {
  const format = detectFormat(text, fileName)
  if (!format) return null
  try {
    const { deps, notChecked } = parsers[format](text)
    const tellsDirect = deps.length > 0 && deps.every(d => typeof d.direct === 'boolean')
    return {
      format,
      deps: unique(deps).map(d =>
        tellsDirect ? { ...d, format } : { name: d.name, version: d.version, eco: d.eco, format },
      ),
      notChecked,
      tellsDirect,
    }
  } catch {
    return null
  }
}

/** A lockfile or manifest parser: these hold only packages the Scan supports. */
const lock =
  (parse: (text: string) => Dep[]) =>
  (text: string): SbomRead => ({ deps: parse(text), notChecked: {} })
/** A manifest parser: a manifest lists only its project's own packages, so each is direct. */
const manifest = (parse: (text: string) => Dep[]) =>
  lock(text => parse(text).map(d => ({ ...d, direct: true })))

const parsers: Record<ScanFormat, (text: string) => SbomRead> = {
  'package.json': manifest(packageJson),
  'package-lock.json': lock(packageLock),
  'requirements.txt': manifest(requirements),
  'go.mod': lock(goMod),
  'Cargo.lock': lock(cargoLock),
  'Gemfile.lock': lock(gemfileLock),
  'composer.lock': lock(composerLock),
  'pom.xml': manifest(pomXml),
  'gradle.lockfile': lock(gradleLock),
  'packages.lock.json': lock(nugetLock),
  '*.csproj': manifest(csproj),
  'yarn.lock': lock(yarnLock),
  'pnpm-lock.yaml': lock(pnpmLock),
  'bun.lock': lock(bunLock),
  'poetry.lock': lock(pythonLockParsers['poetry.lock']),
  'uv.lock': lock(pythonLockParsers['uv.lock']),
  'Pipfile.lock': lock(pythonLockParsers['Pipfile.lock']),
  ...sbomParsers,
}

/** The dependency lists a package.json, or a project in a lockfile, can carry: each is direct. */
const DEP_LISTS = [
  'dependencies',
  'devDependencies',
  'optionalDependencies',
  'peerDependencies',
] as const

function packageJson(text: string): Dep[] {
  const j = JSON.parse(text) as Record<string, Record<string, string> | undefined>
  const out: Dep[] = []
  for (const key of DEP_LISTS) {
    for (const [name, range] of Object.entries(j[key] ?? {})) {
      const version = clean(String(range))
      if (/^\d/.test(version)) out.push({ name, version, eco: 'npm' })
    }
  }
  return out
}

type LockPackage = { version?: string } & Partial<
  Record<(typeof DEP_LISTS)[number], Record<string, string>>
>

/**
 * v2 and v3 key each package by its install path. A path without `node_modules/` is a project (the
 * root, or a workspace): the packages it lists are direct, at the path Node resolves them to, its
 * own `node_modules` first, then the root's. v1 nests packages under `dependencies` and can't tell.
 */
function packageLock(text: string): Dep[] {
  const j = JSON.parse(text) as {
    packages?: Record<string, LockPackage>
    dependencies?: Record<string, { version?: string; dependencies?: unknown }>
  }
  const out: Dep[] = []
  if (j.packages) {
    const packages = j.packages
    const projects = Object.keys(packages).filter(path => !path.includes('node_modules/'))
    const directPaths = new Set(
      projects.flatMap(project =>
        DEP_LISTS.flatMap(list => Object.keys(packages[project]![list] ?? {})).map(
          name =>
            [`${project ? `${project}/` : ''}node_modules/${name}`, `node_modules/${name}`].find(
              path => path in packages,
            ) ?? '',
        ),
      ),
    )
    for (const [path, info] of Object.entries(packages)) {
      const name = path.split('node_modules/').pop()
      if (path.includes('node_modules/') && name && info.version)
        out.push({ name, version: info.version, eco: 'npm', direct: directPaths.has(path) })
    }
  }
  const walk = (deps: Record<string, { version?: string; dependencies?: unknown }> | undefined) => {
    for (const [name, info] of Object.entries(deps ?? {})) {
      if (info.version) out.push({ name, version: info.version, eco: 'npm' })
      walk(info.dependencies as typeof deps)
    }
  }
  if (!j.packages) walk(j.dependencies)
  return out
}

function requirements(text: string): Dep[] {
  const out: Dep[] = []
  for (const line of text.split('\n')) {
    const m = /^\s*([A-Za-z0-9_.-]+)(?:\[[^\]]*\])?\s*===?\s*([^\s;#]+)/.exec(line)
    if (m) out.push({ name: pypiName(m[1]!), version: m[2]!, eco: 'PyPI' })
  }
  return out
}

/**
 * A go.mod's modules: a requirement marked `// indirect` is pulled in, the rest are direct. The
 * Go version it names counts as the `stdlib` module, direct: the project picks it.
 */
function goMod(text: string): Dep[] {
  const out: Dep[] = []
  const go = /^go\s+(\d+\.\d+(?:\.\d+)?)/m.exec(text)
  const tc = /^toolchain\s+go(\d+\.\d+(?:\.\d+)?)/m.exec(text)
  const std = tc?.[1] ?? go?.[1]
  if (std)
    out.push({
      name: 'stdlib',
      version: std.split('.').length === 2 ? `${std}.0` : std,
      eco: 'Go',
      direct: true,
    })
  for (const m of text.matchAll(
    /^\s*(?:require\s+)?([\w.~-]+\.[\w./~-]+)\s+v(\d[\w.+-]*)(.*)$/gm,
  )) {
    out.push({
      name: m[1]!,
      version: m[2]!,
      eco: 'Go',
      direct: !/\/\/\s*indirect\b/.test(m[3]!),
    })
  }
  return out
}

function cargoLock(text: string): Dep[] {
  return text
    .split(/^\[\[package\]\]/m)
    .slice(1)
    .flatMap(block => {
      const name = /^name\s*=\s*"([^"]+)"/m.exec(block)?.[1]
      const version = /^version\s*=\s*"([^"]+)"/m.exec(block)?.[1]
      return name && version ? [{ name, version, eco: 'crates.io' as const }] : []
    })
}

/** A Gemfile.lock's gems: those in its DEPENDENCIES section are direct, when it has one. */
function gemfileLock(text: string): Dep[] {
  const section = /^DEPENDENCIES\r?\n((?: {2}.*\r?\n?)*)/m.exec(text)?.[1]
  const named = section && new Set([...section.matchAll(/^ {2}([\w.-]+)/gm)].map(m => m[1]!))
  const out: Dep[] = []
  for (const m of text.matchAll(/^ {4}([\w.-]+) \((\d[^)\s,]*)\)/gm))
    out.push({
      name: m[1]!,
      version: m[2]!,
      eco: 'RubyGems',
      ...(named && { direct: named.has(m[1]!) }),
    })
  return out
}

/** A composer.lock: its content hash, or packages that each have a name and a version. */
function isComposerLock(j: Record<string, unknown>): boolean {
  if ('content-hash' in j) return true
  const named = (p: unknown) =>
    typeof (p as { name?: unknown })?.name === 'string' &&
    typeof (p as { version?: unknown })?.version === 'string'
  return Array.isArray(j.packages) && j.packages.length > 0 && j.packages.every(named)
}

function composerLock(text: string): Dep[] {
  const j = JSON.parse(text) as Record<string, { name?: string; version?: string }[] | undefined>
  return [...(j.packages ?? []), ...(j['packages-dev'] ?? [])].flatMap(p =>
    p.name && p.version
      ? [{ name: p.name, version: p.version.replace(/^v/, ''), eco: 'Packagist' as const }]
      : [],
  )
}

function pomXml(text: string): Dep[] {
  const out: Dep[] = []
  const props: Record<string, string> = {}
  for (const m of text.matchAll(/<([\w.-]+)>([^<$]+)<\/\1>/g)) props[m[1]!] = m[2]!.trim()
  for (const m of text.matchAll(/<dependency>([\s\S]*?)<\/dependency>/g)) {
    const body = m[1]!
    const g = /<groupId>\s*([^<\s]+)\s*<\/groupId>/.exec(body)?.[1]
    const a = /<artifactId>\s*([^<\s]+)\s*<\/artifactId>/.exec(body)?.[1]
    let v = /<version>\s*([^<\s]+)\s*<\/version>/.exec(body)?.[1]
    const ref = v && /^\$\{(.+)\}$/.exec(v)
    if (ref) v = props[ref[1]!]
    if (g && a && v && /^\d/.test(v)) out.push({ name: `${g}:${a}`, version: v, eco: 'Maven' })
  }
  return out
}

function gradleLock(text: string): Dep[] {
  const out: Dep[] = []
  for (const m of text.matchAll(/^([\w.-]+):([\w.-]+):([^=\s:]+)=/gm))
    out.push({ name: `${m[1]}:${m[2]}`, version: m[3]!, eco: 'Maven' })
  return out
}

type NugetLock = {
  dependencies?: Record<string, Record<string, { resolved?: string; type?: string }>>
}

function isNugetLock(j: Record<string, unknown>): boolean {
  const deps = (j as NugetLock).dependencies
  return (
    typeof j.version === 'number' &&
    !!deps &&
    Object.values(deps).some(
      fw =>
        typeof fw === 'object' &&
        Object.values(fw ?? {}).some(p => typeof p?.resolved === 'string'),
    )
  )
}

/** A packages.lock.json's packages: `"type": "Direct"` is direct, in any target framework. */
function nugetLock(text: string): Dep[] {
  const j = JSON.parse(text) as NugetLock
  return Object.values(j.dependencies ?? {}).flatMap(fw =>
    Object.entries(fw ?? {}).flatMap(([name, p]): Dep[] =>
      p?.resolved
        ? [
            {
              name,
              version: p.resolved,
              eco: 'NuGet',
              ...(typeof p.type === 'string' && { direct: p.type === 'Direct' }),
            },
          ]
        : [],
    ),
  )
}

function csproj(text: string): Dep[] {
  const out: Dep[] = []
  const attr = (tag: string, a: string) => new RegExp(`\\b${a}\\s*=\\s*"([^"]+)"`).exec(tag)?.[1]
  for (const m of text.matchAll(
    /<PackageReference\b([^>]*?)(?:\/>|>([\s\S]*?)<\/PackageReference>)/g,
  )) {
    const name = attr(m[1]!, 'Include')
    const version =
      attr(m[1]!, 'Version') ?? /<Version>\s*([^<\s]+)\s*<\/Version>/.exec(m[2] ?? '')?.[1]
    if (name && version && /^\d/.test(version)) out.push({ name, version, eco: 'NuGet' })
  }
  return out
}

// ---- matching -----------------------------------------------------------

export interface Finding {
  dep: Dep
  /** In Risk order. */
  threats: Threat[]
  /** The version to upgrade to (see `fixTarget`), or '' when none can be picked. */
  target: string
  /** The command that moves to `target`, or '' when there is none. */
  cmd: string
}

const byRisk = (a: Threat, b: Threat) => risk(b, false) - risk(a, false)
/** Risk order for matches, each with its Threats in Risk order: by its top Threat. */
export const byTopRisk = (a: { threats: Threat[] }, b: { threats: Threat[] }) =>
  byRisk(a.threats[0]!, b.threats[0]!)

/** Findings in Risk order: Exploited first, then CVSS, each with its Threats in Risk order. */
export function matchDeps(deps: Dep[], threats: Threat[]): Finding[] {
  const out: Finding[] = []
  for (const dep of deps) {
    const hits = threats
      .filter(
        t =>
          t.eco === dep.eco &&
          t.pkg.toLowerCase() === dep.name.toLowerCase() &&
          isAffected(dep.version, t.affected),
      )
      .sort(byRisk)
    if (!hits.length) continue
    const target = fixTarget(dep.version, hits)
    out.push({
      dep,
      threats: hits,
      target,
      cmd: target ? fixCommand({ eco: dep.eco, pkg: dep.name }, target, dep.format) : '',
    })
  }
  return out.sort(byTopRisk)
}

/** A dependency whose package some Threats name, but whose version they cannot be checked against. */
export interface UnconfirmedMatch {
  dep: Dep
  /** Its Unconfirmed Threats, in Risk order. */
  threats: Threat[]
}

/**
 * Dependencies with Unconfirmed Threats, in Risk order: the Threat's package matches, but its
 * affected versions are missing or unreadable, and no readable part covers the version.
 */
export function unconfirmedDeps(deps: Dep[], threats: Threat[]): UnconfirmedMatch[] {
  const out: UnconfirmedMatch[] = []
  for (const dep of deps) {
    const hits = threats
      .filter(
        t =>
          t.eco === dep.eco &&
          t.pkg.toLowerCase() === dep.name.toLowerCase() &&
          affectedVerdict(dep.version, t.affected) === 'unknown',
      )
      .sort(byRisk)
    if (hits.length) out.push({ dep, threats: hits })
  }
  return out.sort(byTopRisk)
}

// ---- alerts ---------------------------------------------------------------

/** Alerts not yet shown as a browser notification. */
export const pendingAlerts = <T extends { id: string }>(
  alerts: T[],
  notified: readonly string[],
): T[] => alerts.filter(a => !notified.includes(a.id))
