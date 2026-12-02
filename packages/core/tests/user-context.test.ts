import { describe, expect, it } from 'vitest'
import { seedReports, seedThreats } from '../src/testing/index.ts'
import {
  dispatch,
  PAGE_TOOL_NAMES,
  type PageToolOutput,
  pageToolDefinitions,
  type ToolResult,
  type SweepData,
  type UserContext,
} from '../src/tools/index.ts'

const COLLECTED_AT = '2026-11-26T07:05:00Z'

function sweep(over: Partial<SweepData> = {}): SweepData {
  return {
    threats: seedThreats.items,
    reports: seedReports.items,
    status: { collectedAt: COLLECTED_AT, sources: [{ id: 'nvd', ok: true, count: 812 }] },
    collectedAt: COLLECTED_AT,
    sample: false,
    stale: false,
    feedUrl: 'https://tinesoft.github.io/watchdog/data/',
    now: new Date('2026-11-26T10:05:00Z'),
    ...over,
  }
}

const ALL = seedThreats.items.map(t => t.id)

/** A user who has seen everything, tracks xz and next, and triaged two Threats. */
function user(over: Partial<UserContext> = {}): UserContext {
  return {
    stack: ['xz', 'next'],
    triage: { 'CVE-2024-3094': 'patched', 'CVE-2021-44228': 'investigating' },
    notes: { 'CVE-2024-3094': 'Pinned liblzma 5.6.1 out of the base image' },
    seen: ALL,
    seenExploited: seedThreats.items.filter(t => t.exploited).map(t => t.id),
    ...over,
  }
}

type Search = ToolResult<PageToolOutput<'search_threats'>>
const threats = (r: Search) => {
  if ('error' in r) throw new Error(r.error)
  return r.structured.threats
}
const ids = (r: Search) => threats(r).map(t => t.id)

describe("with the user's context", () => {
  it("gives every Threat the user's Triage status, note and Inbox membership", () => {
    const r = dispatch('get_threat', { id: 'cve-2024-3094' }, sweep(), user())
    if ('error' in r) throw new Error(r.error)
    expect(r.structured.threat).toMatchObject({
      id: 'CVE-2024-3094',
      mine: true,
      status: 'patched',
      note: 'Pinned liblzma 5.6.1 out of the base image',
      inInbox: false,
    })
    expect(r.text).toContain('Patched')
    expect(r.text).toContain('Note: Pinned liblzma 5.6.1 out of the base image')

    const untouched = threats(
      dispatch('search_threats', { query: 'follow-redirects' }, sweep(), user()),
    )[0]
    expect(untouched).toMatchObject({ status: null, note: null, inInbox: false, mine: false })
  })

  it('puts a Threat in the Inbox by the same rule as the Inbox view', () => {
    const fresh = user({ seen: [], seenExploited: [] })
    const inbox = threats(dispatch('search_threats', { limit: 100 }, sweep(), fresh))
      .filter(t => t.inInbox)
      .map(t => t.id)
    // Every untriaged Threat is new; each one names a product, so all 11 count.
    expect(inbox).toHaveLength(11)
    expect(inbox).not.toContain('CVE-2024-3094')
    expect(inbox).not.toContain('CVE-2021-44228')

    // Seen while not Exploited, Exploited now: back in the Inbox.
    const nowExploited = seedThreats.items.map(t =>
      t.id === 'CVE-2024-28849' ? { ...t, exploited: true } : t,
    )
    const back = threats(
      dispatch(
        'search_threats',
        { query: 'follow-redirects' },
        sweep({ threats: nowExploited }),
        user(),
      ),
    )[0]
    expect(back).toMatchObject({ id: 'CVE-2024-28849', inInbox: true })
  })

  it("computes `mine` from the user's Stack, and Mine counts in the Risk order", () => {
    const r = dispatch('search_threats', { exploited: false, limit: 2 }, sweep(), user())
    expect(threats(r).map(t => [t.id, t.mine])).toEqual([
      ['CVE-2024-3094', true],
      ['CVE-2025-29927', true],
    ])
    expect(ids(dispatch('search_threats', { mine: true }, sweep(), user()))).toEqual([
      'CVE-2024-3094',
      'CVE-2025-29927',
    ])
  })

  it('lets `stack` override the user’s Stack for one call, leaving Inbox membership alone', () => {
    const r = dispatch('search_threats', { mine: true, stack: ['openssh'] }, sweep(), user())
    expect(threats(r).map(t => [t.id, t.mine])).toEqual([['CVE-2024-6387', true]])
    const xz = dispatch('get_threat', { id: 'CVE-2024-3094', stack: ['nginx'] }, sweep(), user())
    expect(xz).toMatchObject({ structured: { threat: { mine: false } } })
  })

  it('filters by Triage status, or by none', () => {
    expect(ids(dispatch('search_threats', { status: 'patched' }, sweep(), user()))).toEqual([
      'CVE-2024-3094',
    ])
    expect(ids(dispatch('search_threats', { status: 'not_affected' }, sweep(), user()))).toEqual([])
    const untriaged = ids(
      dispatch('search_threats', { status: 'untriaged', limit: 100 }, sweep(), user()),
    )
    expect(untriaged).toHaveLength(11)
    expect(untriaged).not.toContain('CVE-2021-44228')
    expect(
      ids(dispatch('search_threats', { status: 'untriaged', exploited: true }, sweep(), user())),
    ).toEqual(['CVE-2024-4577', 'CVE-2023-4863', 'CVE-2023-44487'])
  })

  it('answers sweep_status with the same envelope, stale when the data is a cached copy', () => {
    const r = dispatch('sweep_status', {}, sweep({ stale: true }), user())
    expect(r).toMatchObject({ structured: { stale: true, collectedAt: COLLECTED_AT } })
  })
})

describe('without a user context', () => {
  it('adds no user fields, and takes the stdio input, which has no status filter', () => {
    const r = dispatch('get_threat', { id: 'CVE-2024-3094' }, sweep())
    if ('error' in r) throw new Error(r.error)
    for (const k of ['status', 'note', 'inInbox', 'mine'])
      expect(r.structured.threat).not.toHaveProperty(k)
    const r2 = dispatch('search_threats', { status: 'patched' } as never, sweep())
    expect('structured' in r2 && r2.structured.total).toBe(13)
  })
})

describe('the Page tool definitions', () => {
  it('offers the three read tools, as JSON Schema, marked read-only and untrusted', () => {
    const defs = pageToolDefinitions()
    expect(defs.map(d => d.name)).toEqual(PAGE_TOOL_NAMES)
    expect(PAGE_TOOL_NAMES).toEqual(['search_threats', 'get_threat', 'sweep_status'])
    for (const d of defs) {
      expect(d.annotations).toEqual({ readOnlyHint: true, untrustedContentHint: true })
      expect(d.inputSchema).toMatchObject({ type: 'object' })
      expect(d.description).not.toBe('')
    }
    const search = defs.find(d => d.name === 'search_threats')!
    expect(search.inputSchema).toMatchObject({
      properties: {
        status: { enum: ['investigating', 'patched', 'not_affected', 'ignored', 'untriaged'] },
      },
    })
    expect(JSON.stringify(search.outputSchema)).toContain('inInbox')
  })
})
