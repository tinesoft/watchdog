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

/** A user who tracks xz and next, patched xz with a note. */
function user(over: Partial<UserContext> = {}): UserContext {
  return {
    stack: ['xz', 'next'],
    triage: { 'CVE-2024-3094': 'patched' },
    notes: { 'CVE-2024-3094': 'Pinned liblzma' },
    seen: [],
    seenExploited: [],
    ...over,
  }
}

const ok = <R extends object>(r: R | { error: string }): R => {
  if ('error' in r) throw new Error(r.error)
  return r
}

/** A write's answer, which carries the next user context. */
const written = <R extends object>(r: R | { error: string }): Extract<R, { next: unknown }> => {
  const a = ok(r)
  if (!('next' in a)) throw new Error('the call wrote nothing')
  return a as Extract<R, { next: unknown }>
}

const mine = (u: UserContext, id: string) =>
  ok(dispatch('get_threat', { id }, sweep, u)).structured.threat?.mine

describe('update_stack', () => {
  it('adds a term, so its Threats become Mine, and returns the new Stack', () => {
    const before = user()
    expect(mine(before, 'CVE-2024-21626')).toBe(false)
    const r = written(dispatch('update_stack', { add: ['runc'] }, sweep, before))
    expect(r.structured).toEqual({ stack: ['xz', 'next', 'runc'], added: ['runc'], removed: [] })
    expect(r.next.stack).toEqual(['xz', 'next', 'runc'])
    expect(r.next.triage).toEqual(before.triage)
    expect(r.change).toBe('updated your Stack: added runc')
    expect(r.text).toBe('Added runc. Your Stack: xz, next, runc.')
    expect(mine(r.next, 'CVE-2024-21626')).toBe(true)
    expect(before.stack).toEqual(['xz', 'next'])
  })
})

describe('update_stack, more', () => {
  it('removes a term, so its Threats are no longer Mine', () => {
    const r = written(dispatch('update_stack', { remove: ['next'] }, sweep, user()))
    expect(r.structured).toEqual({ stack: ['xz'], added: [], removed: ['next'] })
    expect(r.change).toBe('updated your Stack: removed next')
    expect(mine(r.next, 'CVE-2025-29927')).toBe(false)
  })

  it('adds and removes in one call', () => {
    const r = written(
      dispatch('update_stack', { add: ['runc', 'openssh'], remove: ['xz'] }, sweep, user()),
    )
    expect(r.structured).toEqual({
      stack: ['next', 'runc', 'openssh'],
      added: ['runc', 'openssh'],
      removed: ['xz'],
    })
    expect(r.change).toBe('updated your Stack: added runc, openssh; removed xz')
    expect(r.text).toBe('Added runc, openssh. Removed xz. Your Stack: next, runc, openssh.')
  })

  it('trims, lowercases and keeps each term once, as the app does', () => {
    const r = ok(
      dispatch(
        'update_stack',
        { add: ['  Redis ', 'REDIS', 'XZ', '   ', 'nginx'], remove: [' NEXT'] },
        sweep,
        user(),
      ),
    )
    expect(r.structured).toEqual({
      stack: ['xz', 'redis', 'nginx'],
      added: ['redis', 'nginx'],
      removed: ['next'],
    })
  })

  it("succeeds without a write when nothing changes, as when removing a term that isn't there", () => {
    for (const input of [
      { remove: ['redis'] },
      { add: ['XZ'] },
      { add: ['next'], remove: ['nginx'] },
    ]) {
      const r = ok(dispatch('update_stack', input, sweep, user()))
      expect(r.structured).toEqual({ stack: ['xz', 'next'], added: [], removed: [] })
      expect(r).not.toHaveProperty('next')
      expect(r).not.toHaveProperty('change')
      expect(r.text).toBe('Nothing changed. Your Stack: xz, next.')
    }
  })

  it('rejects a call with no terms, or a term both added and removed', () => {
    expect(dispatch('update_stack', {}, sweep, user())).toHaveProperty('error')
    expect(dispatch('update_stack', { add: [' '] }, sweep, user())).toHaveProperty('error')
    expect(dispatch('update_stack', { add: ['Redis'], remove: ['redis '] }, sweep, user())).toEqual(
      { error: expect.stringContaining('redis') },
    )
  })

  it('is offered as a Page tool with no read-only hint', () => {
    const def = pageToolDefinitions().find(d => d.name === 'update_stack')!
    expect(def.title).toBe('Update Stack')
    expect(def.annotations).toEqual({})
    expect(def.inputSchema).toMatchObject({ properties: { add: {}, remove: {} } })
    expect(TOOL_NAMES).not.toContain('update_stack')
  })
})

const note = (u: UserContext, id: string) =>
  ok(dispatch('get_threat', { id }, sweep, u)).structured.threat?.note

describe('set_note', () => {
  it("writes a note on a Threat, matched case-insensitively, and leaves the user's context alone", () => {
    const before = user()
    const r = written(
      dispatch('set_note', { id: 'cve-2021-44228', text: 'No log4j in prod' }, sweep, before),
    )
    expect(r.structured).toEqual({ id: 'CVE-2021-44228', note: 'No log4j in prod' })
    expect(r.change).toBe('wrote a note on CVE-2021-44228')
    expect(r.text).toBe('Wrote a note on CVE-2021-44228.')
    expect(r.next.notes).toEqual({
      'CVE-2024-3094': 'Pinned liblzma',
      'CVE-2021-44228': 'No log4j in prod',
    })
    expect(note(r.next, 'CVE-2021-44228')).toBe('No log4j in prod')
    expect(before.notes).not.toHaveProperty('CVE-2021-44228')
  })

  it('replaces a note, and empty text clears it', () => {
    const r = written(
      dispatch('set_note', { id: 'CVE-2024-3094', text: 'Back to 5.4.6' }, sweep, user()),
    )
    expect(r.next.notes).toEqual({ 'CVE-2024-3094': 'Back to 5.4.6' })

    for (const text of ['', '   ']) {
      const c = written(dispatch('set_note', { id: 'CVE-2024-3094', text }, sweep, user()))
      expect(c.structured).toEqual({ id: 'CVE-2024-3094', note: null })
      expect(c.next.notes).toEqual({})
      expect(c.change).toBe('cleared the note on CVE-2024-3094')
      expect(note(c.next, 'CVE-2024-3094')).toBeNull()
    }
  })

  it('succeeds without a write when the note is already that text, or already empty', () => {
    for (const input of [
      { id: 'cve-2024-3094', text: 'Pinned liblzma' },
      { id: 'CVE-2021-44228', text: '' },
      { id: 'CVE-2021-44228', text: '  ' },
    ]) {
      const r = ok(dispatch('set_note', input, sweep, user()))
      expect(r).not.toHaveProperty('next')
      expect(r).not.toHaveProperty('change')
      expect(r.text).toMatch(/^Nothing changed: /)
    }
  })

  it('rejects an unknown id and changes nothing', () => {
    const before = user()
    const copy = structuredClone(before)
    const r = dispatch('set_note', { id: 'CVE-1999-0001', text: 'hi' }, sweep, before)
    expect(r).toEqual({ error: expect.stringContaining('CVE-1999-0001') })
    expect(r).not.toHaveProperty('next')
    expect(before).toEqual(copy)
  })

  it('is offered as a Page tool with no read-only hint', () => {
    const def = pageToolDefinitions().find(d => d.name === 'set_note')!
    expect(def.title).toBe('Set note')
    expect(def.annotations).toEqual({})
    expect(def.inputSchema).toMatchObject({ required: ['id', 'text'] })
    expect(TOOL_NAMES).not.toContain('set_note')
  })
})
