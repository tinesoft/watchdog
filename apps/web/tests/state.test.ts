import { describe, expect, it } from 'vitest'
import { type Dep, NO_PRODUCT, type OfferRow, stackOffer, type Threat } from '@watchdog-sec/core'
import {
  clearedSeen,
  closedOffer,
  defaults,
  filtered,
  firstSeen,
  isTicked,
  migrateSeen,
  OFFER_DRAWN,
  offerGroups,
  type OfferView,
  selectOffer,
  rowsCache,
  rowsOf,
  readExport,
  sanitize,
  writeExport,
} from '../src/scripts/state'

const threat = (id: string, over: Partial<Threat> = {}): Threat => ({
  id,
  title: `Threat ${id}`,
  summary: '',
  cvss: 9.8,
  severity: 'critical',
  published: '2026-11-26',
  product: NO_PRODUCT,
  exploited: false,
  category: 'os',
  threat: 'bug',
  eco: null,
  pkg: NO_PRODUCT,
  affected: null,
  fixed: null,
  kevAction: null,
  ...over,
})

describe('the Inbox rule', () => {
  const inbox = (t: Threat, stack: string[] = []) => rowsOf([t], { ...defaults(), stack })[0]!.isNew

  it('keeps out a new Threat that is not Exploited, not Mine and names no product', () =>
    expect(inbox(threat('a'))).toBe(false))
  it('lets in an Exploited one', () => expect(inbox(threat('a', { exploited: true }))).toBe(true))
  it('lets in a Mine one, even through its title only', () =>
    expect(inbox(threat('a', { title: 'In the Linux kernel, a flaw' }), ['linux'])).toBe(true))
  it('lets in one that names a product', () =>
    expect(inbox(threat('a', { product: 'OpenSSH', pkg: 'openssh' }))).toBe(true))
  it('keeps out a seen or triaged one', () => {
    const t = threat('a', { exploited: true })
    expect(rowsOf([t], { ...defaults(), seen: ['a'], seenExploited: ['a'] })[0]!.isNew).toBe(false)
    expect(rowsOf([t], { ...defaults(), triage: { a: 'patched' } })[0]!.isNew).toBe(false)
  })
})

describe('rowsCache', () => {
  it('reuses the rows until the threats, Stack, triage or seen change', () => {
    const rows = rowsCache()
    const threats = [threat('a')]
    const p = defaults()
    const first = rows(threats, p)
    expect(rows(threats, { ...p, theme: 'light' })).toBe(first)
    expect(rows(threats, { ...p, stack: ['linux'] })).not.toBe(first)
    expect(rows([...threats], p)).not.toBe(first)
  })
})

describe('seen', () => {
  const threats = [threat('a', { exploited: true }), threat('b')]
  it('starts a first visit with only the Exploited Threats unseen', () =>
    expect(firstSeen(threats)).toEqual({ seen: ['b'], seenExploited: [] }))
  it('clearing keeps only the IDs in the current data, and which were Exploited', () =>
    expect(clearedSeen(threats)).toEqual({ seen: ['a', 'b'], seenExploited: ['a'] }))
})

describe('a Threat that becomes Exploited after it was seen', () => {
  const was = threat('a', { product: 'OpenSSH', pkg: 'openssh' })
  const now = { ...was, exploited: true }
  const seenWhile = (t: Threat) => ({ ...defaults(), ...clearedSeen([t]) })

  it('comes back to the Inbox', () => expect(rowsOf([now], seenWhile(was))[0]!.isNew).toBe(true))
  it('stays out when it was already Exploited when seen', () =>
    expect(rowsOf([now], seenWhile(now))[0]!.isNew).toBe(false))
  it('stays out once it has a Triage status', () =>
    expect(rowsOf([now], { ...seenWhile(was), triage: { a: 'not_affected' } })[0]!.isNew).toBe(
      false,
    ))
})

describe('old saved state, with seen but no seenExploited', () => {
  const old = sanitize({ seen: ['a', 'b'] })
  const threats = [threat('a', { exploited: true }), threat('b')]

  it('loads without error, waiting for data to fill seenExploited', () =>
    expect(old.seenExploited).toBeNull())
  it('reads seen as "seen with its current Exploited state", so the Inbox does not change', () => {
    const p = migrateSeen(old, threats)
    expect(p.seenExploited).toEqual(['a'])
    expect(rowsOf(threats, p).filter(r => r.isNew)).toEqual([])
  })
  it('leaves new state alone', () => {
    const p = { ...defaults(), seenExploited: [] }
    expect(migrateSeen(p, threats)).toBe(p)
  })
})

describe('the Discussions setting', () => {
  it('starts on', () => expect(defaults().showDiscussions).toBe(true))
  it('reads saved state from before it existed as on', () =>
    expect(sanitize({ stack: ['next'] }).showDiscussions).toBe(true))
  it('keeps an explicit off through a save and an import', () => {
    const off = { ...defaults(), showDiscussions: false }
    expect(sanitize(JSON.parse(JSON.stringify(off))).showDiscussions).toBe(false)
  })
})

describe('the "Not affected by your versions" filter', () => {
  const redirects = threat('cleared', {
    product: 'npm · follow-redirects',
    eco: 'npm',
    pkg: 'follow-redirects',
    affected: '< 1.15.6',
  })
  const other = threat('other')
  const rows = rowsOf([redirects, other], { ...defaults(), stack: ['follow-redirects@1.15.9'] })
  const show = (clearedOnly: boolean) =>
    filtered(rows, { cat: 'all', exp: false, q: '', clearedOnly }).map(v => v.id)

  it("shows only the Threats the user's versions cleared", () =>
    expect(show(true)).toEqual(['cleared']))
  it('shows every Threat when off', () => expect(show(false)).toEqual(['cleared', 'other']))
})

describe('the checklist behind "Add to my stack"', () => {
  const dep = (name: string, direct?: boolean): Dep => ({
    name,
    version: '1.0.0',
    eco: 'npm',
    ...(direct === undefined ? {} : { direct }),
  })
  /** A lockfile's offer: `direct` names, then `pulled` names pulled in by them. */
  const lockOffer = (direct: string[], pulled: string[], stack: string[] = []) =>
    stackOffer({
      deps: [...direct.map(n => dep(n, true)), ...pulled.map(n => dep(n, false))],
      tellsDirect: true,
      findings: [],
      unconfirmed: [],
      stack,
    })
  const open = { ...closedOffer(), open: true }
  const drawn = (g: { rows: (readonly [OfferRow, number])[] }) => g.rows.map(([r]) => r.entry)

  it('lists the Direct dependencies, then the packages pulled in by them, collapsed', () => {
    const rows = lockOffer(['react', 'next'], ['scheduler', 'loose-envify', 'js-tokens'])
    const [direct, pulled, ...rest] = offerGroups(rows, open)
    expect(rest).toEqual([])
    expect(direct).toMatchObject({ group: 'direct', total: 2, ticked: 2, shown: true, more: 0 })
    expect(drawn(direct!)).toEqual(['next@1.0.0', 'react@1.0.0'])
    expect(pulled).toMatchObject({ group: 'pulled in', total: 3, ticked: 0, shown: false })
    expect(drawn(pulled!)).toEqual([])
  })

  /** `n` names that sort in the order they are numbered. */
  const many = (prefix: string, n: number) =>
    Array.from({ length: n }, (_, i) => `${prefix}-${String(i).padStart(4, '0')}`)

  it('draws a 1,000-package Pulled in group, once expanded, up to its cap and counts the rest', () => {
    const rows = lockOffer(['react'], many('dep', 1000))
    const pulled = offerGroups(rows, { ...open, expanded: true })[1]!
    expect(pulled).toMatchObject({ total: 1000, shown: true, more: 1000 - OFFER_DRAWN })
    expect(pulled.rows).toHaveLength(OFFER_DRAWN)
    // Each row keeps its index in the whole offer, which names its checkbox.
    expect(pulled.rows[0]).toEqual([rows[1], 1])
  })

  it('narrows every group by name and version, whatever the collapse, and keeps every tick', () => {
    const rows = lockOffer(['react', 'react-dom', 'next'], ['scheduler', 'use-sync-external-store'])
    const ticked = (o: OfferView) => rows.filter(r => isTicked(r, o)).map(r => r.entry)
    const before = ticked(open)
    const narrowed = { ...open, q: ' REACT' }
    const [direct, pulled] = offerGroups(rows, narrowed)
    expect(drawn(direct!)).toEqual(['react-dom@1.0.0', 'react@1.0.0'])
    expect(direct).toMatchObject({ total: 3, ticked: 3 })
    expect(pulled).toMatchObject({ shown: true, total: 2 })
    expect(drawn(pulled!)).toEqual([])
    expect(drawn(offerGroups(rows, { ...open, q: 'store@1.0' })[1]!)).toEqual([
      'use-sync-external-store@1.0.0',
    ])
    expect(ticked(narrowed)).toEqual(before)
  })

  it('caps a narrowed group too, and counts the matches it leaves undrawn', () => {
    const rows = lockOffer([], [...many('dep', 300), ...many('other', 10)])
    const pulled = offerGroups(rows, { ...open, q: 'dep-' })[0]!
    expect(pulled).toMatchObject({ group: 'pulled in', total: 310, more: 300 - OFFER_DRAWN })
  })

  describe('Select all and Select none', () => {
    // next@1.0.0 replaces next@14.2.0, zod is in your stack: it has no box.
    const rows = lockOffer(
      ['next', 'react', 'zod'],
      ['scheduler', 'js-tokens'],
      ['next@14.2.0', 'zod@1.0.0'],
    )
    const ticked = (o: OfferView) => rows.filter(r => isTicked(r, o)).map(r => r.entry)

    it('tick every row that has a box, the collapsed Pulled in group included', () => {
      const flippedOne = { ...open, flipped: new Set(['react@1.0.0']) }
      expect(ticked(selectOffer(rows, flippedOne, true))).toEqual([
        'next@1.0.0',
        'react@1.0.0',
        'js-tokens@1.0.0',
        'scheduler@1.0.0',
      ])
      expect(ticked(selectOffer(rows, flippedOne, false))).toEqual([])
    })

    it('change only the rows the filter keeps, and leave the others as they were', () => {
      const o = { ...open, q: 's' } // js-tokens, scheduler
      expect(ticked(selectOffer(rows, o, true))).toEqual([
        'react@1.0.0',
        'js-tokens@1.0.0',
        'scheduler@1.0.0',
      ])
      const all = selectOffer(rows, open, true)
      expect(ticked(selectOffer(rows, { ...all, q: 'NEXT' }, false))).toEqual([
        'react@1.0.0',
        'js-tokens@1.0.0',
        'scheduler@1.0.0',
      ])
    })
  })
})

describe('exporting your data', () => {
  it('names the file by the local date and marks it as a watchdog export', () => {
    const { name, text } = writeExport(
      { ...defaults(), stack: ['log4j'] },
      new Date(2026, 11, 5, 23, 30),
    )
    expect(name).toBe('watchdog-data-2026-12-05.json')
    expect(JSON.parse(text)).toMatchObject({ format: 'watchdog', version: 1, stack: ['log4j'] })
  })
})

describe('importing your data', () => {
  const laptop = {
    ...defaults(),
    stack: ['log4j', 'nginx@1.25.3'],
    triage: { 'CVE-1': 'patched' as const },
    notes: { 'CVE-1': 'Fixed in the March release', 'CVE-2': 'Ask ops' },
    repo: 'acme/app',
    theme: 'dark' as const,
    sideCollapsed: true,
    alertsOn: true,
    notified: ['CVE-1'],
  }
  const phone = { ...defaults(), theme: 'light' as const, stack: ['windows'] }
  const exported = writeExport(laptop, new Date()).text

  it('brings in the Stack, Triage statuses, Notes and settings, and says how many', () => {
    const r = readExport(exported, phone)
    expect(r).toMatchObject({ ok: true, counts: { stack: 2, triage: 1, notes: 2 } })
    if (!r.ok) return
    expect(r.next).toMatchObject({
      stack: laptop.stack,
      triage: laptop.triage,
      notes: laptop.notes,
      repo: 'acme/app',
    })
  })

  it("keeps this device's theme, sidebar and alerts", () => {
    const r = readExport(exported, phone)
    if (!r.ok) throw new Error('refused')
    expect(r.next).toMatchObject({
      theme: 'light',
      sideCollapsed: false,
      alertsOn: false,
      notified: [],
    })
  })
})

describe('a file that is not an export', () => {
  const here = defaults()
  it.each([
    ['a package.json', JSON.stringify({ name: 'app', dependencies: { react: '^19.0.0' } })],
    ['an array', '[]'],
    ['a number', '42'],
    ['text that is not JSON', 'name,version\nreact,19.0.0'],
    ['a file marked as something else', JSON.stringify({ format: 'other', stack: ['x'] })],
    ['a config file that shares a field name', JSON.stringify({ repo: 'acme/app', labels: 'bug' })],
  ])('is refused: %s', (_, text) =>
    expect(readExport(text, here)).toEqual({ ok: false, reason: 'not-export' }),
  )

  it('is refused when a newer watchdog wrote it', () =>
    expect(readExport(JSON.stringify({ format: 'watchdog', version: 2, stack: [] }), here)).toEqual(
      { ok: false, reason: 'newer' },
    ))

  it('is accepted when an older watchdog exported it, without a marker', () =>
    expect(readExport(JSON.stringify({ seen: [], stack: ['log4j'] }), here)).toMatchObject({
      ok: true,
      counts: { stack: 1 },
    }))
})

it('counts only the Notes that have text', () =>
  expect(
    readExport(
      JSON.stringify({ stack: [], notes: { 'CVE-1': 'Ask ops', 'CVE-2': '' } }),
      defaults(),
    ),
  ).toMatchObject({ ok: true, counts: { notes: 1 } }))
