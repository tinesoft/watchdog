// The offer a Scan makes to the Stack: the checklist of its packages, as Stack entries, that the
// web app draws behind "Add to my stack".
import {
  byTopRisk,
  type Dep,
  type Finding,
  matchDeps,
  type UnconfirmedMatch,
  unconfirmedDeps,
} from './scan.ts'
import { editStack, entryName, type StackEdits, stackEntry, stackEntryError } from './stack.ts'
import type { Threat } from './types.ts'

/**
 * Where a row sits: with the Direct dependencies, with the packages pulled in by them, or, when
 * the file can't tell which are direct, in the single list.
 */
export type OfferGroup = 'direct' | 'pulled in' | 'all'

/**
 * What adding a row does to the Stack: adds a new entry, nothing (the exact entry is in your
 * stack), or replaces the entries of the same name with another version or no version.
 */
export type OfferState = 'new' | 'in your stack' | 'replaces'

/** One row of the offer. */
export interface OfferRow {
  /** The Stack entry it adds: `name@version`, with the full Maven and Go name, normalised. */
  entry: string
  /** The package the Scan found. */
  dep: Dep
  group: OfferGroup
  /** Whether it starts ticked. Never for "in your stack" or "replaces" rows. */
  ticked: boolean
  state: OfferState
  /** The entries it takes out of the Stack: empty unless its state is "replaces". */
  replaces: string[]
}

/** What the offer is built from: a Scan's packages, its findings and Unconfirmed matches, and the Stack. */
export interface StackOfferInput {
  deps: readonly Dep[]
  /** Whether the file says which packages are Direct dependencies (`ScanRead.tellsDirect`). */
  tellsDirect: boolean
  findings: readonly Finding[]
  unconfirmed: readonly UnconfirmedMatch[]
  stack: readonly string[]
}

const depKey = (d: Dep) => `${d.eco}:${d.name}@${d.version}`
const byEntry = (a: OfferRow, b: OfferRow) => a.entry.localeCompare(b.entry)

/**
 * The offer's rows, in the order the checklist lists them. When the file can tell, Direct
 * dependencies (ticked) then the packages pulled in, each by name. When it can't, the vulnerable
 * and Unconfirmed packages (ticked) in Risk order, then the rest by name. Packages whose entry the
 * Stack would refuse are left out, and each entry is offered once.
 */
export function stackOffer({
  deps,
  tellsDirect,
  findings,
  unconfirmed,
  stack,
}: StackOfferInput): OfferRow[] {
  const risky = [...findings, ...unconfirmed].sort(byTopRisk).map(m => depKey(m.dep))
  const rank = new Map<string, number>()
  risky.forEach((k, i) => rank.has(k) || rank.set(k, i))

  const seen = new Set<string>()
  const rows: OfferRow[] = []
  for (const dep of deps) {
    const entry = stackEntry(`${dep.name}@${dep.version}`)
    if (seen.has(entry) || stackEntryError(entry)) continue
    seen.add(entry)
    const group: OfferGroup = !tellsDirect ? 'all' : dep.direct ? 'direct' : 'pulled in'
    const worth = tellsDirect ? !!dep.direct : rank.has(depKey(dep))
    const name = entryName(entry)
    const replaces = stack.includes(entry)
      ? []
      : stack.filter(x => entryName(x) === name && x !== entry)
    const state: OfferState = stack.includes(entry)
      ? 'in your stack'
      : replaces.length
        ? 'replaces'
        : 'new'
    rows.push({ entry, dep, group, ticked: worth && state === 'new', state, replaces })
  }

  if (tellsDirect)
    return [
      ...rows.filter(r => r.group === 'direct').sort(byEntry),
      ...rows.filter(r => r.group === 'pulled in').sort(byEntry),
    ]
  const ranked = (r: OfferRow) => rank.get(depKey(r.dep)) ?? Infinity
  return rows.sort((a, b) => ranked(a) - ranked(b) || byEntry(a, b))
}

/**
 * The offer's input, less the Stack, for a Scan of several files read with `readScan`: all their
 * packages, matched against the Threats. It tells which packages are direct only when every file
 * tells; one file that can't makes the whole Scan a single list, ticked by risk.
 */
export function offerOfFiles(
  files: readonly { deps: readonly Dep[]; tellsDirect: boolean }[],
  threats: Threat[],
): Omit<StackOfferInput, 'stack'> {
  const deps = files.flatMap(f => f.deps)
  return {
    deps,
    tellsDirect: files.length > 0 && files.every(f => f.tellsDirect),
    findings: matchDeps(deps, threats),
    unconfirmed: unconfirmedDeps(deps, threats),
  }
}

/**
 * The Stack with the ticked rows added through `editStack`: first the entries the "replaces" rows
 * replace come out, then every ticked entry goes in. A new list.
 */
export function addOfferToStack(stack: readonly string[], ticked: readonly OfferRow[]): StackEdits {
  return editStack(
    stack,
    ticked.map(r => r.entry),
    ticked.flatMap(r => r.replaces),
  )
}
