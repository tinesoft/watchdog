import type { Threat } from './types.ts'
import { compareVersions } from './version.ts'

const TOKEN = /v?(\d+(?:\.\d+)+(?:-[0-9A-Za-z.-]+)?)/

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

const major = (v: string) => v.replace(/^v/i, '').split(/[.\-+_]/)[0]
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
      lowest(above.filter(v => major(v) === major(installed))) ?? lowest(above) ?? undefined
    return pick ? [pick] : []
  })
  return targets.sort(compareVersions).at(-1) ?? ''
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
      return `npm install ${name}@${version}`
    case 'PyPI':
      return `pip install ${name}==${version}`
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
 * The commands for a Threat on its own, with no file to go by: they move to its highest fixed
 * version. A Maven Threat gets both its Maven and its Gradle line.
 */
export function fixCommands(t: Pick<Threat, 'eco' | 'pkg' | 'fixed'>): FixCommand[] {
  const version = fixVersions(t.fixed).sort(compareVersions).at(-1) ?? ''
  if (t.eco === 'Maven') {
    return [
      { label: 'Maven', cmd: fixCommand(t, version, 'pom.xml') },
      {
        label: `Gradle: ${fixNote(t, version, 'gradle.lockfile')}`,
        cmd: fixCommand(t, version, 'gradle.lockfile'),
      },
    ].filter(c => c.cmd)
  }
  const cmd = fixCommand(t, version)
  if (!cmd) return []
  const label = t.eco === 'RubyGems' ? `Bundler: ${fixNote(t, version)}` : t.eco!
  return [{ label, cmd }]
}
