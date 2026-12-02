import { describe, expect, it } from 'vitest'
import { seedReports, seedThreats } from '../src/testing/index.ts'
import {
  dispatch,
  pageToolDefinitions,
  TOOL_NAMES,
  type SweepData,
  type UserContext,
} from '../src/tools/index.ts'

const COLLECTED_AT = '2026-11-26T07:05:00Z'

const sweep: SweepData = {
  threats: seedThreats.items,
  reports: seedReports.items,
  status: { collectedAt: COLLECTED_AT, sources: [{ id: 'nvd', ok: true, count: 812 }] },
  collectedAt: COLLECTED_AT,
  sample: false,
  stale: false,
  feedUrl: 'https://tinesoft.github.io/watchdog/data/',
  now: new Date('2026-11-26T10:05:00Z'),
}

/** A user who tracks xz, patched it, and is investigating Log4Shell. */
function user(over: Partial<UserContext> = {}): UserContext {
  return {
    stack: ['xz'],
    triage: { 'CVE-2024-3094': 'patched', 'CVE-2021-44228': 'investigating' },
    notes: { 'CVE-2024-3094': 'Pinned liblzma' },
    seen: [],
    seenExploited: [],
    ...over,
  }
}

const set = (input: { ids: string[]; status: string }, u = user()) => {
  const r = dispatch('set_triage_status', input as never, sweep, u)
  if ('error' in r) throw new Error(r.error)
  if (!('next' in r)) throw new Error('set_triage_status wrote nothing')
  return r
}

describe('set_triage_status', () => {
  it("sets one Threat's Triage status and returns the next user context", () => {
    const before = user()
    const r = set({ ids: ['CVE-2023-4863'], status: 'not_affected' }, before)
    expect(r.next.triage).toEqual({
      'CVE-2024-3094': 'patched',
      'CVE-2021-44228': 'investigating',
      'CVE-2023-4863': 'not_affected',
    })
    expect(r.next.stack).toEqual(['xz'])
    expect(r.next.notes).toEqual({ 'CVE-2024-3094': 'Pinned liblzma' })
    expect(r.change).toBe('marked CVE-2023-4863 not affected')
    expect(r.structured).toEqual({ status: 'not_affected', ids: ['CVE-2023-4863'], changed: 1 })
    expect(r.text).toBe('Marked CVE-2023-4863 Not affected.')
    // The context it was given is left alone: the caller's previous state is its Undo.
    expect(before.triage).not.toHaveProperty('CVE-2023-4863')
  })
})

describe('set_triage_status, more', () => {
  it('marks many Threats in one call, counting only those it changes', () => {
    const r = set({
      ids: ['CVE-2024-3094', 'CVE-2023-4863', 'CVE-2023-44487', 'CVE-2024-4577'],
      status: 'patched',
    })
    expect(r.structured).toEqual({
      status: 'patched',
      ids: ['CVE-2024-3094', 'CVE-2023-4863', 'CVE-2023-44487', 'CVE-2024-4577'],
      changed: 3,
    })
    expect(r.change).toBe('marked 4 Threats patched')
    expect(r.text).toBe('Marked 4 Threats Patched.')
    expect(r.next.triage).toEqual({
      'CVE-2024-3094': 'patched',
      'CVE-2021-44228': 'investigating',
      'CVE-2023-4863': 'patched',
      'CVE-2023-44487': 'patched',
      'CVE-2024-4577': 'patched',
    })
  })

  it('clears a Triage status, so the Threat can come back to the Inbox', () => {
    const before = user()
    const inInbox = (u: UserContext) => {
      const r = dispatch('get_threat', { id: 'CVE-2021-44228' }, sweep, u)
      if ('error' in r) throw new Error(r.error)
      return r.structured.threat?.inInbox
    }
    expect(inInbox(before)).toBe(false)

    const r = set({ ids: ['CVE-2021-44228'], status: 'clear' }, before)
    expect(r.next.triage).toEqual({ 'CVE-2024-3094': 'patched' })
    expect(r.change).toBe('cleared the Triage status of CVE-2021-44228')
    expect(r.structured).toEqual({ status: 'clear', ids: ['CVE-2021-44228'], changed: 1 })
    expect(inInbox(r.next)).toBe(true)
  })

  it('matches ids case-insensitively, as the feed spells them, once each', () => {
    const r = set({ ids: ['cve-2023-4863', ' CVE-2023-4863', 'Cve-2021-44228'], status: 'ignored' })
    expect(r.structured.ids).toEqual(['CVE-2023-4863', 'CVE-2021-44228'])
    expect(r.next.triage).toMatchObject({
      'CVE-2023-4863': 'ignored',
      'CVE-2021-44228': 'ignored',
    })
    expect(Object.keys(r.next.triage)).not.toContain('cve-2023-4863')
  })

  it('rejects the whole call when any id is unknown, and changes nothing', () => {
    const before = user()
    const copy = structuredClone(before)
    const r = dispatch(
      'set_triage_status',
      { ids: ['CVE-2023-4863', 'CVE-1999-0001', 'GHSA-nope'], status: 'patched' },
      sweep,
      before,
    )
    expect(r).toEqual({ error: expect.stringContaining('CVE-1999-0001, GHSA-nope') })
    expect(r).not.toHaveProperty('next')
    expect(before).toEqual(copy)
  })

  it('rejects an empty list and an unknown status', () => {
    expect(
      dispatch('set_triage_status', { ids: [], status: 'patched' }, sweep, user()),
    ).toHaveProperty('error')
    expect(
      dispatch(
        'set_triage_status',
        { ids: ['CVE-2023-4863'], status: 'fixed' as never },
        sweep,
        user(),
      ),
    ).toHaveProperty('error')
  })

  it('is offered as a Page tool the browser asks the user to confirm', () => {
    const def = pageToolDefinitions().find(d => d.name === 'set_triage_status')!
    expect(def.title).toBe('Set Triage status')
    expect(def.annotations).toEqual({})
    expect(def.inputSchema).toMatchObject({
      required: ['ids', 'status'],
      properties: {
        status: { enum: ['investigating', 'patched', 'not_affected', 'ignored', 'clear'] },
      },
    })
    expect(TOOL_NAMES).not.toContain('set_triage_status')
  })

  it('succeeds without a write when every Threat already has that status', () => {
    for (const input of [
      { ids: ['CVE-2024-3094'], status: 'patched' },
      { ids: ['cve-2021-44228'], status: 'investigating' },
      { ids: ['CVE-2023-4863'], status: 'clear' },
    ]) {
      const r = dispatch('set_triage_status', input as never, sweep, user())
      if ('error' in r) throw new Error(r.error)
      expect(r).not.toHaveProperty('next')
      expect(r).not.toHaveProperty('change')
      expect(r.structured).toMatchObject({ changed: 0 })
      expect(r.text).toMatch(/^Nothing changed: /)
    }
  })
})
