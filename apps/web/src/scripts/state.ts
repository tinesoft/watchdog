import {
  inboxRule,
  isTriageStatus,
  matchStack,
  risk,
  type Category,
  type Dataset,
  type FieldReport,
  type OfferRow,
  type StackOfferInput,
  type Severity,
  type SweepStatus,
  type Threat,
  cleanStack,
  type TriageStatus,
} from '@watchdog-sec/core'
import type { OsvFinding, ScanOutput } from '@watchdog-sec/core/tools'

export type View =
  'inbox' | 'all' | 'stack-feed' | 'triage' | 'scan' | 'stack' | 'reports' | 'sources'
export type AlertLevel = 'exploited' | 'critical' | 'stack'
export type Theme = 'dark' | 'light'
export type SettingsTab = 'appearance' | 'github' | 'data' | 'webmcp'

/** Everything the user owns. Lives in localStorage, exportable as JSON. */
export interface Persisted {
  theme: Theme | null
  sideCollapsed: boolean
  stack: string[]
  triage: Record<string, TriageStatus>
  notes: Record<string, string>
  seen: string[]
  /**
   * The seen Threats that were already Exploited when seen. Null in state saved before it
   * existed, until the data arrives (see `migrateSeen`).
   */
  seenExploited: string[] | null
  repo: string
  labels: string
  alertsOn: boolean
  alertLevel: AlertLevel
  /** Threat IDs already shown as a browser notification. */
  notified: string[]
  /** Show Discussions in the UI. Off, the app looks as it did before them. */
  showDiscussions: boolean
}

/** The shared Scan's answer for the dropped or pasted file, then OSV.dev's when asked. */
export interface ScanOutcome {
  /** How many dependencies the file held. */
  deps: number
  findings: ScanOutput['findings']
  /** Dependencies whose Threats' affected versions are unknown, after the findings. */
  unconfirmed: ScanOutput['unconfirmed']
  /** How many dependencies have Unconfirmed Threats, including any left out of `unconfirmed`. */
  unconfirmedTotal: number
  osv: OsvFinding[] | null
  note: string
  /** The line on the SBOM components the Scan could not check, or '' when there are none. */
  notChecked: string
  /** What the Scan offers the Stack, or null when it found no packages to offer. */
  offer: ScanOffer | null
}

/** The offer's input, less the Stack: see `offerOfFiles`. */
export type OfferInput = Omit<StackOfferInput, 'stack'>

/** What a Scan offers the Stack behind "Add to my stack". */
export interface ScanOffer {
  /** The file's name as the checklist names it. */
  file: string
  /** Read on first ask and kept, so a Scan nobody adds from costs nothing more. */
  input: () => OfferInput
  /** The checklist's rows against `stack`, worked out again only when the Stack changes. */
  rows: (stack: string[]) => OfferRow[]
  /** The Stack with the ticked rows added: see `addOfferToStack`. */
  add: (stack: string[], ticked: OfferRow[]) => string[]
}

/**
 * The checklist behind "Add to my stack", while the Scan is on show. Never persisted: closing it,
 * a new Scan or Clear puts it back to `closedOffer()`.
 */
export interface OfferView {
  open: boolean
  /** The filter box's text. */
  q: string
  /** Whether the "Pulled in by them" group is expanded. A filter shows its rows either way. */
  expanded: boolean
  /** The entries the user ticked or unticked away from their starting tick. */
  flipped: ReadonlySet<string>
}

export const closedOffer = (): OfferView => ({
  open: false,
  q: '',
  expanded: false,
  flipped: new Set(),
})

/** Whether the filter `q` keeps a row: a case-insensitive match anywhere in its `name@version`. */
export function offerFilter(q: string): (r: OfferRow) => boolean {
  const needle = q.trim().toLowerCase()
  return r => !needle || r.entry.toLowerCase().includes(needle)
}

/** Whether a row is ticked now: its starting tick, flipped if the user flipped it. Never "in your stack". */
export const isTicked = (r: OfferRow, o: OfferView): boolean =>
  r.state !== 'in your stack' && r.ticked !== o.flipped.has(r.entry)

/**
 * Select all (`tick`) or Select none: every row that has a box, or only those the filter keeps.
 * The rows the filter hides keep their ticks.
 */
export function selectOffer(rows: readonly OfferRow[], o: OfferView, tick: boolean): OfferView {
  const flipped = new Set(o.flipped)
  const matches = offerFilter(o.q)
  for (const r of rows) {
    if (r.state === 'in your stack' || !matches(r)) continue
    if (r.ticked === tick) flipped.delete(r.entry)
    else flipped.add(r.entry)
  }
  return { ...o, flipped }
}

/**
 * The most rows a checklist group draws. Each tick redraws the view, so a 1,000-package group draws
 * this many and the filter reaches the rest.
 */
export const OFFER_DRAWN = 200

/** One group of the checklist as it is drawn. */
export interface OfferListGroup {
  group: OfferRow['group']
  /** Every row in the group, and how many of them are ticked. */
  total: number
  ticked: number
  /** Whether its rows show: a collapsed Pulled in group shows only its heading, until a filter. */
  shown: boolean
  /** The rows drawn, the filter's matches, each with its index in the offer, which names its checkbox. */
  rows: (readonly [OfferRow, number])[]
  /** The matching rows left undrawn past `OFFER_DRAWN`. */
  more: number
}

/** The checklist's groups: Direct dependencies then Pulled in, or the single list. */
export function offerGroups(rows: readonly OfferRow[], o: OfferView): OfferListGroup[] {
  const groups: OfferListGroup[] = []
  const matches = offerFilter(o.q)
  const shown = (group: OfferRow['group']) => group !== 'pulled in' || o.expanded || !!o.q.trim()
  rows.forEach((r, i) => {
    let g = groups.at(-1)
    if (g?.group !== r.group) {
      g = { group: r.group, total: 0, ticked: 0, shown: shown(r.group), rows: [], more: 0 }
      groups.push(g)
    }
    g.total++
    if (isTicked(r, o)) g.ticked++
    if (!g.shown || !matches(r)) return
    if (g.rows.length < OFFER_DRAWN) g.rows.push([r, i])
    else g.more++
  })
  return groups
}

export interface Ephemeral {
  view: View
  sel: string | null
  cat: 'all' | Category
  exp: boolean
  /** Only the Threats the user's versions cleared: "Not affected by your versions". */
  clearedOnly: boolean
  q: string
  lab: string
  acQuery: string
  acIndex: number
  /** Why the last entry typed in the Stack add box was refused; '' when it wasn't. */
  acErr: string
  /** The Stack name whose chip has its version field open; null when none is. */
  versionEdit: string | null
  /** Text typed in that version field. */
  versionDraft: string
  /** Why the version typed in a chip was refused; '' when it wasn't. */
  versionError: string
  /** Text typed in the Settings label field that is not a chip yet. */
  labelDraft: string
  alertsOpen: boolean
  settingsOpen: boolean
  /** The Settings tab on show; opening Settings starts on Appearance. */
  settingsTab: SettingsTab
  mobileNav: boolean
  offline: boolean
  scanText: string
  scanFile: string
  /**
   * The component count of a dropped file too large for the paste box: its text stays in
   * `scanText` but is never drawn. Null when the paste box shows the text.
   */
  scanHeld: number | null
  scanOsv: boolean
  scanBusy: boolean
  scan: ScanOutcome | null
  offer: OfferView
  /** How many rows a Threat list draws; "Show more" raises it by PAGE. */
  limit: number
  /** The Threat ID just copied from the detail pane; its button shows a tick until it clears. */
  copiedId: string | null
}

/** Rows a Threat list draws before "Show more". */
export const PAGE = 100

export const KEY = 'watchdog:v1'

/** The issue labels, stored as one comma-separated string, as distinct chips. */
export const labelList = (labels: string): string[] => [
  ...new Set(
    labels
      .split(',')
      .map(l => l.trim())
      .filter(Boolean),
  ),
]

export const defaults = (): Persisted => ({
  theme: null,
  sideCollapsed: false,
  stack: [],
  triage: {},
  notes: {},
  seen: [],
  seenExploited: [],
  repo: '',
  labels: 'security',
  alertsOn: false,
  alertLevel: 'stack',
  notified: [],
  showDiscussions: true,
})

export function load(storage: Storage): Persisted {
  try {
    const raw = storage.getItem(KEY)
    return raw ? sanitize(JSON.parse(raw)) : defaults()
  } catch {
    return defaults()
  }
}

export function save(storage: Storage, p: Persisted): void {
  try {
    storage.setItem(KEY, JSON.stringify(p))
  } catch {
    /* storage full or blocked: the session still works, nothing persists */
  }
}

const isStrings = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every(x => typeof x === 'string')

/** Imported or stored JSON is untrusted: keep only well-typed fields. */
export function sanitize(input: unknown): Persisted {
  const d = defaults()
  if (!input || typeof input !== 'object') return d
  const o = input as Record<string, unknown>
  const str = (v: unknown, f: string) => (typeof v === 'string' ? v : f)
  const record = (v: unknown, ok: (x: string) => boolean) =>
    Object.fromEntries(
      Object.entries(v && typeof v === 'object' ? v : {}).filter(
        ([, x]) => typeof x === 'string' && ok(x),
      ),
    ) as Record<string, never>
  return {
    theme: o.theme === 'dark' || o.theme === 'light' ? o.theme : null,
    sideCollapsed: o.sideCollapsed === true,
    stack: isStrings(o.stack) ? cleanStack(o.stack) : [],
    triage: record(o.triage, isTriageStatus),
    notes: record(o.notes, () => true),
    seen: isStrings(o.seen) ? o.seen : [],
    seenExploited: isStrings(o.seenExploited) ? o.seenExploited : isStrings(o.seen) ? null : [],
    repo: str(o.repo, d.repo),
    labels: str(o.labels, d.labels),
    alertsOn: o.alertsOn === true,
    alertLevel:
      o.alertLevel === 'exploited' || o.alertLevel === 'critical' ? o.alertLevel : 'stack',
    notified: isStrings(o.notified) ? o.notified : [],
    showDiscussions: o.showDiscussions !== false,
  }
}

/** The export format this build writes and the newest it reads. */
export const EXPORT_VERSION = 1

/** Your data as a file to move to another device: all of `Persisted`, marked as a watchdog export. */
export function writeExport(p: Persisted, now: Date): { name: string; text: string } {
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map(n => String(n).padStart(2, '0'))
    .join('-')
  return {
    name: `watchdog-data-${day}.json`,
    text: JSON.stringify({ format: 'watchdog', version: EXPORT_VERSION, ...p }, null, 2),
  }
}

export type ReadExport =
  | { ok: true; next: Persisted; counts: { stack: number; triage: number; notes: number } }
  | { ok: false; reason: 'not-export' | 'newer' }

/**
 * Reads an exported file as the state that replaces `here`'s. This device keeps its own theme,
 * sidebar and alerts: notification permission is granted per browser.
 */
export function readExport(text: string, here: Persisted): ReadExport {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, reason: 'not-export' }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    return { ok: false, reason: 'not-export' }
  const o = raw as Record<string, unknown>
  if ('format' in o) {
    if (o.format !== 'watchdog') return { ok: false, reason: 'not-export' }
    if (typeof o.version !== 'number') return { ok: false, reason: 'not-export' }
    if (o.version > EXPORT_VERSION) return { ok: false, reason: 'newer' }
  } else if (!Object.keys(defaults()).some(k => k in o)) {
    // An export from before the marker: it has at least one field of the stored state.
    return { ok: false, reason: 'not-export' }
  }
  const read = sanitize(o)
  const next: Persisted = {
    ...read,
    theme: here.theme,
    sideCollapsed: here.sideCollapsed,
    alertsOn: here.alertsOn,
    notified: here.notified,
  }
  const counts = {
    stack: next.stack.length,
    triage: Object.keys(next.triage).length,
    notes: Object.keys(next.notes).length,
  }
  return { ok: true, next, counts }
}

export interface Row extends Threat {
  mine: boolean
  /** How each Stack entry that names this Threat reads it; `mine` is its roll-up. */
  stackMatch: ReturnType<typeof matchStack>
  status: TriageStatus | ''
  /** In the Inbox: see GLOSSARY.md. */
  isNew: boolean
  /** What the search matches against, lowercased once. */
  hay: string
}

export interface Data {
  threats: Dataset<Threat> | null
  reports: Dataset<FieldReport> | null
  status: SweepStatus | null
}

export function rowsOf(threats: Threat[], p: Persisted): Row[] {
  const inInbox = inboxRule(p)
  return threats.map(t => {
    const status = p.triage[t.id] ?? ''
    const stackMatch = matchStack(t, p.stack)
    const mine = stackMatch.mine
    const hay = `${t.id} ${t.title} ${t.product}`.toLowerCase()
    return { ...t, mine, stackMatch, status, isNew: inInbox(t, mine, !!status), hay }
  })
}

/**
 * rowsOf, recomputed only when the threats, Stack, triage or seen (either list) change. Persisted is
 * replaced rather than mutated, so comparing those four by identity is enough.
 */
export function rowsCache(): (threats: Threat[], p: Persisted) => Row[] {
  let key: unknown[] = []
  let rows: Row[] = []
  return (threats, p) => {
    const next = [threats, p.stack, p.triage, p.seen, p.seenExploited]
    if (next.some((x, i) => x !== key[i])) {
      key = next
      rows = rowsOf(threats, p)
    }
    return rows
  }
}

type Seen = Pick<Persisted, 'seen' | 'seenExploited'>

/** On a first visit only the Threats that are Exploited right now start in the Inbox. */
export const firstSeen = (threats: Threat[]): Seen => ({
  seen: threats.filter(t => !t.exploited).map(t => t.id),
  seenExploited: [],
})

/** "Mark all as read": every Threat in the data is seen, and IDs no longer in it are dropped. */
export const clearedSeen = (threats: Threat[]): Seen => ({
  seen: threats.map(t => t.id),
  seenExploited: threats.filter(t => t.exploited).map(t => t.id),
})

/** State saved before seenExploited existed: each seen Threat counts as seen in its current Exploited state. */
export function migrateSeen(p: Persisted, threats: Threat[]): Persisted {
  if (p.seenExploited) return p
  const seen = new Set(p.seen)
  return { ...p, seenExploited: threats.filter(t => t.exploited && seen.has(t.id)).map(t => t.id) }
}

export const byRisk = (a: Row, b: Row) => risk(b, b.mine) - risk(a, a.mine)

export function inView(all: Row[], view: View): Row[] {
  switch (view) {
    case 'inbox':
      return all.filter(v => v.isNew)
    case 'stack-feed':
      return all.filter(v => v.mine)
    case 'triage':
      return all.filter(v => v.status)
    default:
      return all
  }
}

export function filtered(
  base: Row[],
  e: Pick<Ephemeral, 'cat' | 'exp' | 'q' | 'clearedOnly'>,
): Row[] {
  const q = e.q.toLowerCase()
  return base
    .filter(v => {
      if (e.cat !== 'all' && v.category !== e.cat) return false
      if (e.exp && !v.exploited) return false
      if (e.clearedOnly && !v.stackMatch.cleared) return false
      return !q || v.hay.includes(q)
    })
    .sort(byRisk)
}

/** New Mine Threats the user asked to hear about. */
export function alertList(inbox: Row[], level: AlertLevel): Row[] {
  return inbox
    .filter(v => {
      if (!v.mine) return false
      if (level === 'exploited') return v.exploited
      if (level === 'critical') return v.exploited || v.severity === ('critical' as Severity)
      return true
    })
    .sort(byRisk)
}
