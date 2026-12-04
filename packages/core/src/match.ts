import { fixOnMajor } from './fixcmd.ts'
import type { Ecosystem } from './scan.ts'
import { splitStackEntry } from './stack.ts'
import type { Threat } from './types.ts'
import { affectedVerdict } from './version.ts'

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** What `matchStack` reads of a Threat. The version fields are optional: without them a versioned entry is Unconfirmed. */
export type MatchableThreat = Pick<Threat, 'title' | 'product' | 'pkg'> &
  Partial<Pick<Threat, 'eco' | 'affected' | 'fixed'>>

interface Named {
  /** The Stack entry as the Stack keeps it, e.g. `next@15.1.0`. */
  entry: string
  name: string
  /** '' for a plain entry. */
  version: string
}

/** How one Stack entry that names a Threat reads it. */
export type EntryVerdict = Named &
  (
    | { verdict: 'plain' }
    /** `fixTarget`: the lowest fix above the version on its major, '' when there is none. */
    | { verdict: 'affected'; fixTarget: string }
    | { verdict: 'not affected' }
    /** `range`: the affected versions are missing or unreadable. `name`: the entry's name is not the Threat's exact package. */
    | { verdict: 'unconfirmed'; reason: 'range' | 'name' }
  )

export interface StackMatch {
  /** One per Stack entry that names the Threat as a whole word, in Stack order. */
  entries: EntryVerdict[]
  /** Some entry is plain, affected or unconfirmed. */
  mine: boolean
  /** Mine, and no entry is plain or affected. */
  unconfirmed: boolean
  /** Some entry names the Threat, and none makes it Mine: the user's versions cleared it. */
  cleared: boolean
}

/** The ecosystems with a package registry, where a Threat names one exact package. */
export const REGISTRIES: readonly string[] = [
  'npm',
  'PyPI',
  'Maven',
  'Go',
  'crates.io',
  'RubyGems',
  'Packagist',
  'NuGet',
] satisfies Ecosystem[]

/**
 * The names a Threat's package goes by exactly, lowercased: the package; for Maven, also the
 * artifact id; for Go, also the module's last segment without `/vN`; with no registry ecosystem,
 * also the product and its last word.
 */
export function exactNames(t: MatchableThreat): string[] {
  const pkg = t.pkg.toLowerCase()
  const out = [pkg]
  if (t.eco === 'Maven' && pkg.includes(':')) out.push(pkg.split(':').pop()!)
  if (t.eco === 'Go')
    out.push(
      pkg
        .replace(/\/v\d+$/, '')
        .split('/')
        .pop()!,
    )
  if (!REGISTRIES.includes(t.eco ?? '')) {
    const product = t.product.toLowerCase().trim()
    out.push(product, product.split(/\s+/).pop()!)
  }
  return out.filter(Boolean)
}

/**
 * The name to give a version so it is checked against a Threat: its exact package, in the short
 * form where one counts (Maven artifact id, Go module's last segment). '' when the package has a
 * space, as a Stack entry naming it couldn't be suggested.
 */
export function versionName(t: MatchableThreat): string {
  const ex = exactNames(t)
  const name = (t.eco === 'Maven' || t.eco === 'Go' ? ex[1] : undefined) ?? ex[0] ?? ''
  return /\s/.test(name) ? '' : name
}

/**
 * How the Stack reads a Threat. An entry names the Threat when its name is a whole word of the
 * title, product or package. A plain entry makes it Mine. A versioned entry is checked, with
 * Scan's comparison and affected grammar, only when its name is one of the Threat's exact names
 * (ADR 0004); any other match, or an unreadable range, is Unconfirmed.
 */
export function matchStack(t: MatchableThreat, stack: readonly string[]): StackMatch {
  const hay = `${t.title} ${t.product} ${t.pkg}`.toLowerCase()
  const names = exactNames(t)
  const entries = stack.flatMap((raw): EntryVerdict[] => {
    const entry = raw.toLowerCase()
    const { name, version } = splitStackEntry(entry)
    if (!name || !new RegExp(`(^|[^\\w.])${escape(name)}($|[^\\w])`).test(hay)) return []
    const at = { entry, name, version }
    if (!version) return [{ ...at, verdict: 'plain' }]
    if (!names.includes(name)) return [{ ...at, verdict: 'unconfirmed', reason: 'name' }]
    const v = affectedVerdict(version, t.affected ?? null)
    if (v === 'affected')
      return [{ ...at, verdict: 'affected', fixTarget: fixOnMajor(version, t.fixed) }]
    if (v === 'unknown') return [{ ...at, verdict: 'unconfirmed', reason: 'range' }]
    return [{ ...at, verdict: 'not affected' }]
  })
  const has = (v: EntryVerdict['verdict']) => entries.some(e => e.verdict === v)
  const sure = has('plain') || has('affected')
  const mine = sure || has('unconfirmed')
  return { entries, mine, unconfirmed: mine && !sure, cleared: entries.length > 0 && !mine }
}

/** Whether a Threat is Mine: some Stack entry names it, and the user's versions don't clear it. See `matchStack`. */
export function isMine(t: MatchableThreat, stack: readonly string[]): boolean {
  return matchStack(t, stack).mine
}
