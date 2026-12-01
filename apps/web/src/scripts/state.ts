import {
  isMine,
  NO_PRODUCT,
  risk,
  type Category,
  type Dataset,
  type Dep,
  type FieldReport,
  type Finding,
  type OsvHit,
  type Severity,
  type SweepStatus,
  type Threat,
  type TriageStatus,
} from '@watchdog-sec/core'

export type View =
  'inbox' | 'all' | 'stack-feed' | 'triage' | 'scan' | 'stack' | 'reports' | 'sources'
export type AlertLevel = 'exploited' | 'critical' | 'stack'
export type Theme = 'dark' | 'light'
export type SettingsTab = 'appearance' | 'github' | 'data'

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

export interface ScanOutcome {
  deps: Dep[]
  findings: Finding[]
  osv: OsvHit[] | null
  note: string
}

export interface Ephemeral {
  view: View
  sel: string | null
  cat: 'all' | Category
  exp: boolean
  q: string
  lab: string
  acQuery: string
  acIndex: number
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
  scanOsv: boolean
  scanBusy: boolean
  scan: ScanOutcome | null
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

const STATUSES: readonly string[] = ['investigating', 'patched', 'not_affected', 'ignored']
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
    stack: isStrings(o.stack)
      ? [...new Set(o.stack.map(s => s.trim().toLowerCase()).filter(Boolean))]
      : [],
    triage: record(o.triage, x => STATUSES.includes(x)),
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

export interface Row extends Threat {
  mine: boolean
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
  const seen = new Set(p.seen)
  // Not migrated yet: count every seen Threat as seen Exploited, so none comes back by mistake.
  const seenExploited = p.seenExploited ? new Set(p.seenExploited) : seen
  return threats.map(t => {
    const status = p.triage[t.id] ?? ''
    const mine = isMine(t, p.stack)
    const worthIt = t.exploited || mine || t.product !== NO_PRODUCT
    const hay = `${t.id} ${t.title} ${t.product}`.toLowerCase()
    const unseen = !seen.has(t.id) || (t.exploited && !seenExploited.has(t.id))
    return { ...t, mine, status, isNew: !status && unseen && worthIt, hay }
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

export function filtered(base: Row[], e: Pick<Ephemeral, 'cat' | 'exp' | 'q'>): Row[] {
  const q = e.q.toLowerCase()
  return base
    .filter(v => {
      if (e.cat !== 'all' && v.category !== e.cat) return false
      if (e.exp && !v.exploited) return false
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
