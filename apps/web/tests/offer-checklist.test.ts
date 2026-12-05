import { describe, expect, it } from 'vitest'
import type { Dep, OfferRow } from '@watchdog-sec/core'
import { addOfferToStack, stackOffer } from '@watchdog-sec/core/tools'
import {
  createOfferChecklist,
  OFFER_DRAWN,
  type OfferChecklist,
  type OfferListGroup,
} from '../src/scripts/offer-checklist'
import type { ScanOffer } from '../src/scripts/state'

const dep = (name: string, direct?: boolean): Dep => ({
  name,
  version: '1.0.0',
  eco: 'npm',
  ...(direct === undefined ? {} : { direct }),
})

/** A lockfile's offer rows: `direct` names, then `pulled` names pulled in by them. */
const lockRows = (direct: string[], pulled: string[], stack: string[] = []) =>
  stackOffer({
    deps: [...direct.map(n => dep(n, true)), ...pulled.map(n => dep(n, false))],
    tellsDirect: true,
    findings: [],
    unconfirmed: [],
    stack,
  })

/** An open checklist over `rows`. */
function open(rows: OfferRow[]) {
  let changes = 0
  const offer: ScanOffer = {
    file: 'package-lock.json',
    input: () => ({ deps: [], tellsDirect: true, findings: [], unconfirmed: [] }),
    rows: () => rows,
    add: (stack, ticked) => addOfferToStack(stack, ticked).stack,
  }
  const c = createOfferChecklist(
    () => offer,
    () => changes++,
  )
  c.toggle()
  return { c, changes: () => changes }
}

const groups = (c: OfferChecklist) => c.view([])!.groups
const drawn = (g: OfferListGroup) => g.rows.map(d => d.row.entry)
/** The ticked entries, read with the filter cleared and every group shown. */
function ticked(c: OfferChecklist): string[] {
  const { q } = c.view([])!
  if (q) c.filter('')
  const expanded = groups(c).find(g => g.group === 'pulled in')?.shown ?? true
  if (!expanded) c.toggleMore()
  const entries = groups(c).flatMap(g => g.rows.filter(d => d.ticked).map(d => d.row.entry))
  if (!expanded) c.toggleMore()
  if (q) c.filter(q)
  return entries
}

/** `n` names that sort in the order they are numbered. */
const many = (prefix: string, n: number) =>
  Array.from({ length: n }, (_, i) => `${prefix}-${String(i).padStart(4, '0')}`)

describe('the checklist behind "Add to my stack"', () => {
  it('shows nothing until opened, and nothing once closed', () => {
    const { c } = open(lockRows(['react'], []))
    expect(c.open).toBe(true)
    c.close()
    expect(c.open).toBe(false)
    expect(c.view([])).toBeNull()
  })

  it('shows nothing when the Scan offers nothing', () => {
    const c = createOfferChecklist(
      () => null,
      () => {},
    )
    c.toggle()
    expect(c.view([])).toBeNull()
  })

  it('lists the Direct dependencies, then the packages pulled in by them, collapsed', () => {
    const { c } = open(lockRows(['react', 'next'], ['scheduler', 'loose-envify', 'js-tokens']))
    const [direct, pulled, ...rest] = groups(c)
    expect(rest).toEqual([])
    expect(direct).toMatchObject({ group: 'direct', total: 2, ticked: 2, shown: true, more: 0 })
    expect(drawn(direct!)).toEqual(['next@1.0.0', 'react@1.0.0'])
    expect(pulled).toMatchObject({ group: 'pulled in', total: 3, ticked: 0, shown: false })
    expect(drawn(pulled!)).toEqual([])
    expect(c.view([])!.count).toBe(2)
  })

  it('draws a 1,000-package Pulled in group, once expanded, up to its cap and counts the rest', () => {
    const rows = lockRows(['react'], many('dep', 1000))
    const { c } = open(rows)
    c.toggleMore()
    const pulled = groups(c)[1]!
    expect(pulled).toMatchObject({ total: 1000, shown: true, more: 1000 - OFFER_DRAWN })
    expect(pulled.rows).toHaveLength(OFFER_DRAWN)
    // Each row keeps its index in the whole offer, which names its checkbox.
    expect(pulled.rows[0]).toEqual({ row: rows[1], index: 1, ticked: false })
  })

  it('narrows every group by name and version, whatever the collapse, and keeps every tick', () => {
    const { c } = open(
      lockRows(['react', 'react-dom', 'next'], ['scheduler', 'use-sync-external-store']),
    )
    const before = ticked(c)
    c.filter(' REACT')
    const [direct, pulled] = groups(c)
    expect(drawn(direct!)).toEqual(['react-dom@1.0.0', 'react@1.0.0'])
    expect(direct).toMatchObject({ total: 3, ticked: 3 })
    expect(pulled).toMatchObject({ shown: true, total: 2 })
    expect(drawn(pulled!)).toEqual([])
    expect(ticked(c)).toEqual(before)
    c.filter('store@1.0')
    expect(drawn(groups(c)[1]!)).toEqual(['use-sync-external-store@1.0.0'])
  })

  it('caps a narrowed group too, and counts the matches it leaves undrawn', () => {
    const { c } = open(lockRows([], [...many('dep', 300), ...many('other', 10)]))
    c.filter('dep-')
    expect(groups(c)[0]).toMatchObject({ group: 'pulled in', total: 310, more: 300 - OFFER_DRAWN })
  })

  it('flips a tick, and forgets its ticks, filter and expansion when closed', () => {
    const { c } = open(lockRows(['react', 'next'], ['scheduler']))
    c.tick('react@1.0.0')
    c.tick('scheduler@1.0.0')
    expect(ticked(c)).toEqual(['next@1.0.0', 'scheduler@1.0.0'])
    c.filter('sch')
    c.toggleMore()
    c.close()
    c.toggle()
    expect(c.view([])!.q).toBe('')
    expect(groups(c)[1]!.shown).toBe(false)
    expect(ticked(c)).toEqual(['next@1.0.0', 'react@1.0.0'])
  })

  it('draws after every step the user takes', () => {
    const { c, changes } = open(lockRows(['react'], []))
    c.filter('r')
    c.toggleMore()
    c.tick('react@1.0.0')
    c.select(true, [])
    c.close()
    expect(changes()).toBe(6)
  })

  describe('Select all and Select none', () => {
    // next@1.0.0 replaces next@14.2.0, zod is in your stack: it has no box.
    const rows = () =>
      lockRows(['next', 'react', 'zod'], ['scheduler', 'js-tokens'], ['next@14.2.0', 'zod@1.0.0'])

    it('tick every row that has a box, the collapsed Pulled in group included', () => {
      const { c } = open(rows())
      c.tick('react@1.0.0')
      c.select(true, [])
      expect(ticked(c)).toEqual(['next@1.0.0', 'react@1.0.0', 'js-tokens@1.0.0', 'scheduler@1.0.0'])
      c.select(false, [])
      expect(ticked(c)).toEqual([])
    })

    it('change only the rows the filter keeps, and leave the others as they were', () => {
      const { c } = open(rows())
      c.filter('s') // js-tokens, scheduler
      c.select(true, [])
      expect(ticked(c)).toEqual(['react@1.0.0', 'js-tokens@1.0.0', 'scheduler@1.0.0'])
      c.filter('')
      c.select(true, [])
      c.filter('NEXT')
      c.select(false, [])
      expect(ticked(c)).toEqual(['react@1.0.0', 'js-tokens@1.0.0', 'scheduler@1.0.0'])
    })
  })

  describe('adding to the Stack', () => {
    it('adds the ticked rows, replacing the versions they replace, and closes', () => {
      const { c } = open(lockRows(['next', 'react'], [], ['next@14.2.0']))
      c.tick('react@1.0.0')
      c.tick('next@1.0.0')
      expect(c.add(['next@14.2.0'])).toEqual({ stack: ['next@1.0.0'], added: 1 })
      expect(c.open).toBe(false)
    })

    it('adds nothing when nothing is ticked, and stays open', () => {
      const { c } = open(lockRows(['react'], []))
      c.select(false, [])
      expect(c.add([])).toBeNull()
      expect(c.open).toBe(true)
    })
  })
})
