import { describe, expect, it } from 'vitest'
import { NO_PRODUCT, type Threat } from '@watchdog-sec/core'
import {
  clearedSeen,
  defaults,
  filtered,
  firstSeen,
  migrateSeen,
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
