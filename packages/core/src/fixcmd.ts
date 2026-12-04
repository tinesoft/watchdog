import type { Threat } from './types.ts'
import { JS_ADD } from './scan-js.ts'
import { pythonLockFixCommand } from './scan-python.ts'
import { compareVersions } from './version.ts'

const TOKEN = /v?(\d+(?:\.\d+)+(?:p\d+)?(?:-[0-9A-Za-z.-]+)?)/

/**
 * The versions a free-text `fixed` field names: it splits on "·" or ",", and takes the first
 * version-shaped token of each part, without a leading "v". Prose adds nothing.
 */
export function fixVersions(fixed: string | null | undefined): string[] {
  return String(fixed ?? '')
    .split(/[·,]/)
    .flatMap(part => {
      const m = TOKEN.exec(part)
      return m ? [m[1]!] : []
    })
}

/** The major a version runs: "15" for 15.1.0 and v15.1.0. */
export const versionMajor = (v: string): string => v.replace(/^v/i, '').split(/[.\-+_]/)[0]!
const lowest = (vs: string[]) => [...vs].sort(compareVersions)[0]

/**
 * The version to upgrade to. For each Threat: the lowest fix above `installed` on the same major,
 * else the lowest fix above `installed`. The dependency's target is the highest of those, the
 * lowest version that fixes them all. '' when no version can be picked.
 */
export function fixTarget(installed: string, threats: Pick<Threat, 'fixed'>[]): string {
  const targets = threats.flatMap(t => {
    const above = fixVersions(t.fixed).filter(v => compareVersions(v, installed) > 0)
    const pick =
      lowest(above.filter(v => versionMajor(v) === versionMajor(installed))) ??
      lowest(above) ??
      undefined
    return pick ? [pick] : []
  })
  return targets.sort(compareVersions).at(-1) ?? ''
}

/**
 * The lowest version `fixed` names above `installed` on the major `installed` runs, as Scan picks
 * it, with no fallback to another major. '' when there is none on that major.
 */
export function fixOnMajor(installed: string, fixed: string | null | undefined): string {
  const on = fixVersions(fixed).filter(
    v => versionMajor(v) === versionMajor(installed) && compareVersions(v, installed) > 0,
  )
  return lowest(on) ?? ''
}

/** The file a Maven dependency came from decides between the Maven and the Gradle command. */
export type FixFormat = 'pom.xml' | 'gradle.lockfile' | (string & {})

/** The command that moves a package to `version`, or '' when there is no package manager for it. */
export function fixCommand(
  t: Pick<Threat, 'eco' | 'pkg'>,
  version: string,
  format?: FixFormat,
): string {
  if (!version || !t.eco) return ''
  const name = t.pkg
  switch (t.eco) {
    case 'npm':
      return `${(format && JS_ADD[format as keyof typeof JS_ADD]) || 'npm install'} ${name}@${version}`
    case 'PyPI':
      return pythonLockFixCommand(name, version, format) ?? `pip install ${name}==${version}`
    case 'Go':
      return name === 'stdlib'
        ? `go mod edit -toolchain=go${version}`
        : `go get ${name}@v${version}`
    case 'Maven':
      return format === 'gradle.lockfile'
        ? `implementation("${name}:${version}")`
        : `mvn versions:use-dep-version -Dincludes=${name} -DdepVersion=${version} -DforceVersion=true`
    case 'NuGet':
      return `dotnet add package ${name} --version ${version}`
    case 'crates.io':
      return `cargo update -p ${name} --precise ${version}`
    case 'Packagist':
      return `composer require "${name}:^${version}"`
    case 'RubyGems':
      return `bundle update --conservative ${name}`
    default:
      return ''
  }
}

/** What to say beside a command that does not name the version itself. */
export function fixNote(t: Pick<Threat, 'eco' | 'pkg'>, version: string, format?: FixFormat) {
  if (t.eco === 'Maven' && format === 'gradle.lockfile') return 'update the version in build.gradle'
  if (t.eco === 'RubyGems') return `moves ${t.pkg} to ${version} or later`
  return ''
}

export interface FixCommand {
  label: string
  cmd: string
}

/**
 * The release lines a `fixed` field names, each with its highest fixed version, in version order.
 * A line is the major ("14.x") when the majors differ, else the minor ("1.21.x"). '' names the line
 * when there is only one.
 */
function fixLines(fixed: string | null | undefined): { line: string; version: string }[] {
  const vs = [...new Set(fixVersions(fixed))].sort(compareVersions)
  const majors = vs.map(versionMajor)
  const byMajor = new Set(majors).size === vs.length
  const lines = new Map<string, string>()
  for (const v of vs) {
    const key = byMajor
      ? versionMajor(v)
      : v
          .split(/[.\-+_]/)
          .slice(0, 2)
          .join('.')
    lines.set(`${key}.x`, v) // sorted, so the last one kept is the line's highest
  }
  if (lines.size <= 1) return vs.length ? [{ line: '', version: vs.at(-1)! }] : []
  return [...lines].map(([line, version]) => ({ line, version }))
}

/**
 * The commands for a Threat on its own, with no installed version to go by: one for each release
 * line it names a fix on, so nobody is told to jump a major. A Maven Threat gets a Maven and a Gradle
 * line for each.
 */
export function fixCommands(t: Pick<Threat, 'eco' | 'pkg' | 'fixed'>): FixCommand[] {
  return fixLines(t.fixed).flatMap(({ line, version }) => {
    const on = (label: string) => (line ? `${label} ${line}` : label)
    if (t.eco === 'Maven') {
      return [
        { label: on('Maven'), cmd: fixCommand(t, version, 'pom.xml') },
        {
          label: `${on('Gradle')}: ${fixNote(t, version, 'gradle.lockfile')}`,
          cmd: fixCommand(t, version, 'gradle.lockfile'),
        },
      ].filter(c => c.cmd)
    }
    const cmd = fixCommand(t, version)
    if (!cmd) return []
    const label = t.eco === 'RubyGems' ? `${on('Bundler')}: ${fixNote(t, version)}` : on(t.eco!)
    return [{ label, cmd }]
  })
}
