import { describe, expect, it } from 'vitest'
import { isOverdue, lastSweeps } from '../src/sweep.ts'

describe('overdue', () => {
  it('lists the scheduled Sweep times before now, latest first', () =>
    expect(lastSweeps(new Date('2026-11-25T08:00:00Z'), 3).map(d => d.toISOString())).toEqual([
      '2026-11-25T07:00:00.000Z',
      '2026-11-24T14:00:00.000Z',
      '2026-11-24T07:00:00.000Z',
    ]))
  it('is overdue once two scheduled Sweeps passed after collectedAt', () => {
    const at = '2026-11-24T14:05:00Z'
    // 07:00 was missed, but 14:00 hasn't come yet.
    expect(isOverdue(at, new Date('2026-11-25T13:00:00Z'))).toBe(false)
    // 07:00 and 14:00 have both passed with no Sweep.
    expect(isOverdue(at, new Date('2026-11-25T14:30:00Z'))).toBe(true)
  })
  it('is not overdue for a Sweep that ran late', () =>
    expect(isOverdue('2026-11-25T07:50:00Z', new Date('2026-11-25T14:10:00Z'))).toBe(false))
  it('is never overdue without a collectedAt (sample data)', () =>
    expect(isOverdue(null, new Date('2030-01-01T00:00:00Z'))).toBe(false))
})
