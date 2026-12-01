import { describe, expect, it } from 'vitest'
import { isOverdue, lastSweeps } from '../src/sweep.ts'

describe('overdue', () => {
  it('lists the scheduled Sweep times before now, latest first', () =>
    expect(lastSweeps(new Date('2026-11-25T10:00:00Z'), 4).map(d => d.toISOString())).toEqual([
      '2026-11-25T09:23:00.000Z',
      '2026-11-25T01:23:00.000Z',
      '2026-11-24T17:23:00.000Z',
      '2026-11-24T09:23:00.000Z',
    ]))
  it('is overdue once two scheduled Sweeps passed after collectedAt', () => {
    const at = '2026-11-24T17:30:00Z'
    // 01:23 was missed, but 09:23 hasn't come yet.
    expect(isOverdue(at, new Date('2026-11-25T09:00:00Z'))).toBe(false)
    // 01:23 and 09:23 have both passed with no Sweep.
    expect(isOverdue(at, new Date('2026-11-25T09:30:00Z'))).toBe(true)
  })
  it('is not overdue for a Sweep that ran late', () =>
    expect(isOverdue('2026-11-25T02:10:00Z', new Date('2026-11-25T09:40:00Z'))).toBe(false))
  it('is never overdue without a collectedAt (sample data)', () =>
    expect(isOverdue(null, new Date('2030-01-01T00:00:00Z'))).toBe(false))
})
