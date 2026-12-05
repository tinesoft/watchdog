import type { OfferRow } from '@watchdog-sec/core'
import type { ScanOffer } from './state'

/**
 * The most rows a checklist group draws. Each tick redraws the view, so a 1,000-package group draws
 * this many and the filter reaches the rest.
 */
export const OFFER_DRAWN = 200

/** A row as the checklist draws it. */
export interface DrawnRow {
  row: OfferRow
  /** Its index in the whole offer, which names its checkbox. */
  index: number
  ticked: boolean
}

/** One group of the checklist as it is drawn. */
export interface OfferListGroup {
  group: OfferRow['group']
  /** Every row in the group, and how many of them are ticked. */
  total: number
  ticked: number
  /** Whether its rows show: a collapsed Pulled in group shows only its heading, until a filter. */
  shown: boolean
  /** The rows drawn: the filter's matches, up to `OFFER_DRAWN`. */
  rows: DrawnRow[]
  /** The matching rows left undrawn past `OFFER_DRAWN`. */
  more: number
}

/** The open checklist, ready to draw. */
export interface ChecklistView {
  /** The filter box's text. */
  q: string
  /** Direct dependencies then Pulled in, or the single list. */
  groups: OfferListGroup[]
  /** How many rows are ticked, across every group: the add button's count. */
  count: number
}

/** The checklist behind "Add to my stack", while the Scan is on show. Never persisted. */
export interface OfferChecklist {
  readonly open: boolean
  /** The checklist against `stack`; null while closed, or when the Scan offers nothing. */
  view(stack: string[]): ChecklistView | null
  /** Opens the checklist afresh, or closes it. */
  toggle(): void
  /** Closes the checklist, which forgets its filter, expansion and ticks. */
  close(): void
  filter(q: string): void
  /** Expands or collapses the "Pulled in by them" group. A filter shows its rows either way. */
  toggleMore(): void
  /** Flips a row's tick. */
  tick(entry: string): void
  /**
   * Select all (`all`) or Select none: every row that has a box, or only those the filter keeps.
   * The rows the filter hides keep their ticks.
   */
  select(all: boolean, stack: string[]): void
  /**
   * `stack` with the ticked rows added: out go the entries the ticked "replaces" rows replace, in go
   * the ticked entries. The checklist closes. Null, and it stays open, when nothing is ticked.
   * Not drawn: the caller saves the returned Stack, which draws.
   */
  add(stack: string[]): { stack: string[]; added: number } | null
}

interface State {
  open: boolean
  q: string
  expanded: boolean
  /** The entries the user ticked or unticked away from their starting tick. */
  flipped: ReadonlySet<string>
}

const closed = (): State => ({ open: false, q: '', expanded: false, flipped: new Set() })

/** Whether the filter `q` keeps a row: a case-insensitive match anywhere in its `name@version`. */
function matcher(q: string): (r: OfferRow) => boolean {
  const needle = q.trim().toLowerCase()
  return r => !needle || r.entry.toLowerCase().includes(needle)
}

/** Whether a row is ticked now: its starting tick, flipped if the user flipped it. Never "in your stack". */
const isTicked = (r: OfferRow, s: State): boolean =>
  r.state !== 'in your stack' && r.ticked !== s.flipped.has(r.entry)

function groupsOf(rows: readonly OfferRow[], s: State): OfferListGroup[] {
  const groups: OfferListGroup[] = []
  const matches = matcher(s.q)
  const shown = (group: OfferRow['group']) => group !== 'pulled in' || s.expanded || !!s.q.trim()
  rows.forEach((row, index) => {
    let g = groups.at(-1)
    if (g?.group !== row.group) {
      g = { group: row.group, total: 0, ticked: 0, shown: shown(row.group), rows: [], more: 0 }
      groups.push(g)
    }
    const ticked = isTicked(row, s)
    g.total++
    if (ticked) g.ticked++
    if (!g.shown || !matches(row)) return
    if (g.rows.length < OFFER_DRAWN) g.rows.push({ row, index, ticked })
    else g.more++
  })
  return groups
}

/**
 * The checklist over what the Scan on show offers; `onChange` draws it after every step. `reset`
 * closes it without drawing, for the session that forgets the Scan.
 */
export function createOfferChecklist(
  offer: () => ScanOffer | null,
  onChange: () => void,
): OfferChecklist & { reset(): void } {
  let s = closed()

  function rows(stack: string[]): OfferRow[] | null {
    const o = offer()
    return s.open && o ? o.rows(stack) : null
  }

  function set(next: State): void {
    s = next
    onChange()
  }

  const close = () => set(closed())

  return {
    get open() {
      return s.open
    },
    view(stack) {
      const rs = rows(stack)
      if (!rs) return null
      return { q: s.q, groups: groupsOf(rs, s), count: rs.filter(r => isTicked(r, s)).length }
    },
    toggle() {
      if (s.open) close()
      else set({ ...closed(), open: true })
    },
    close,
    filter(q) {
      set({ ...s, q })
    },
    toggleMore() {
      set({ ...s, expanded: !s.expanded })
    },
    tick(entry) {
      const flipped = new Set(s.flipped)
      if (!flipped.delete(entry)) flipped.add(entry)
      set({ ...s, flipped })
    },
    select(all, stack) {
      const flipped = new Set(s.flipped)
      const matches = matcher(s.q)
      for (const r of rows(stack) ?? []) {
        if (r.state === 'in your stack' || !matches(r)) continue
        if (r.ticked === all) flipped.delete(r.entry)
        else flipped.add(r.entry)
      }
      set({ ...s, flipped })
    },
    add(stack) {
      const o = offer()
      const ticked = rows(stack)?.filter(r => isTicked(r, s)) ?? []
      if (!o || !ticked.length) return null
      s = closed()
      return { stack: o.add(stack, ticked), added: ticked.length }
    },
    reset() {
      s = closed()
    },
  }
}
