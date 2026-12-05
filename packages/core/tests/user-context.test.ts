import { afterEach, describe, expect, it, vi } from 'vitest'
import { matchDeps, parseDeps } from '../src/index.ts'
import { seedReports, seedThreats } from '../src/testing/index.ts'
import {
  dispatch,
  PAGE_TOOL_NAMES,
  TOOL_NAMES,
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

  it('refuses a `stack` override with an invalid entry, naming it', () => {
    for (const r of [
      dispatch('get_threat', { id: 'CVE-2025-29927', stack: ['next@7.x'] }, sweep(), user()),
      dispatch('search_threats', { stack: ['NEXT@latest'] }, sweep(), user()),
    ])
      expect(r).toEqual({
        error: expect.stringMatching(
          /^Can't use next@(7\.x|latest) in `stack`: A version must be exact/,
        ),
      })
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

type Inbox = ToolResult<PageToolOutput<'get_inbox'>>
const inboxOf = (r: Inbox) => {
  if ('error' in r) throw new Error(r.error)
  return r.structured
}

describe('get_inbox', () => {
  it('is a Page tool only: the stdio server has no Inbox to read', () => {
    expect(TOOL_NAMES).not.toContain('get_inbox')
    expect(PAGE_TOOL_NAMES).toContain('get_inbox')
  })

  it('gives the Inbox in Risk order, untriaged only, by the same rule as the Inbox view', () => {
    const fresh = user({ seen: [], seenExploited: [] })
    const all = inboxOf(dispatch('get_inbox', { limit: 100 }, sweep(), fresh))
    expect(all.total).toBe(11)
    expect(all.threats.every(t => t.inInbox && t.status === null)).toBe(true)
    expect(all.threats.map(t => t.id)).not.toContain('CVE-2024-3094')
    expect(all.threats.map(t => t.id)).not.toContain('CVE-2021-44228')
    expect(all.threats.map(t => t.id)).toEqual([
      // Exploited
      'CVE-2024-4577',
      'CVE-2023-4863',
      'CVE-2023-44487',
      // Mine
      'CVE-2025-29927',
      // Exploit likelihood of at least 10%, above a higher CVSS
      'CVE-2024-6387',
      // CVSS, then Exploit likelihood
      'CVE-2024-24790',
      'CVE-2024-38063',
      'CVE-2025-49596',
      'CVE-2025-32711',
      'CVE-2024-21626',
      'CVE-2024-28849',
    ])
  })

  it('brings back a Threat that became Exploited after it was seen, and leaves seen ones out', () => {
    expect(inboxOf(dispatch('get_inbox', {}, sweep(), user()))).toMatchObject({
      total: 0,
      threats: [],
    })
    const nowExploited = seedThreats.items.map(t =>
      t.id === 'CVE-2024-28849' ? { ...t, exploited: true } : t,
    )
    const r = inboxOf(dispatch('get_inbox', {}, sweep({ threats: nowExploited }), user()))
    expect(r.threats.map(t => t.id)).toEqual(['CVE-2024-28849'])
  })

  it('leaves out a triaged Threat even when it became Exploited after it was seen', () => {
    // Seen before any was Exploited: every Exploited one comes back, except the triaged Log4Shell.
    const r = inboxOf(dispatch('get_inbox', {}, sweep(), user({ seenExploited: [] })))
    expect(r.threats.map(t => t.id)).toEqual(['CVE-2024-4577', 'CVE-2023-4863', 'CVE-2023-44487'])
  })

  it('pages like search_threats, with the freshness envelope', () => {
    const fresh = user({ seen: [], seenExploited: [] })
    const first = dispatch('get_inbox', { limit: 2 }, sweep({ stale: true }), fresh)
    expect(first).toMatchObject({
      structured: { total: 11, offset: 0, truncated: true, stale: true, collectedAt: COLLECTED_AT },
    })
    expect('text' in first && first.text).toContain('call again with offset=2')
    const last = inboxOf(dispatch('get_inbox', { limit: 2, offset: 10 }, sweep(), fresh))
    expect(last).toMatchObject({ offset: 10, truncated: false })
    expect(last.threats).toHaveLength(1)
  })

  it('never marks anything seen', () => {
    const u = user({ seen: [], seenExploited: [] })
    const before = structuredClone(u)
    dispatch('get_inbox', { limit: 100 }, sweep(), Object.freeze(u))
    expect(u).toEqual(before)
  })

  it("needs the user's context", () => {
    // The types refuse it; a caller that gets round them still gets an error, not a throw.
    expect(dispatch('get_inbox' as never, {} as never, sweep())).toMatchObject({
      error: expect.stringContaining('Inbox'),
    })
  })
})

describe('scan_dependencies in the page', () => {
  afterEach(() => vi.unstubAllGlobals())

  /** The Scan view's design example. */
  const pkg = JSON.stringify({
    dependencies: {
      next: '14.1.0',
      'follow-redirects': '1.15.5',
      '@modelcontextprotocol/inspector': '0.13.0',
      'left-pad': '1.3.0',
    },
  })
  const reqs = 'left-pad==1.0.0\n'

  it('finds the same Threats as the Scan view, with no network', () => {
    const fetch = vi.fn(() => {
      throw new Error('no network in a page Scan')
    })
    vi.stubGlobal('fetch', fetch)
    const r = dispatch(
      'scan_dependencies',
      {
        contents: [
          { fileName: 'package.json', text: pkg },
          { fileName: 'requirements.txt', text: reqs },
          { fileName: 'notes.txt', text: 'hello' },
        ],
      },
      sweep(),
      user(),
    )
    if ('error' in r) throw new Error(r.error)
    expect(fetch).not.toHaveBeenCalled()

    const view = matchDeps(parseDeps(pkg, 'package.json'), seedThreats.items)
    expect(view).toHaveLength(3)
    const pairs = (xs: { dep: { name: string }; threats: { id: string }[] }[]) =>
      xs.map(f => [f.dep.name, f.threats.map(t => t.id).sort()]).sort()
    expect(pairs(r.structured.findings)).toEqual(pairs(view))
    expect(r.structured.findings.find(f => f.dep.name === 'next')).toMatchObject({
      file: 'package.json',
      cmd: 'npm install next@14.2.25',
      threats: [{ id: 'CVE-2025-29927', mine: true, status: null, inInbox: false }],
    })
    expect(r.structured.files).toEqual([
      { path: 'package.json', format: 'package.json', deps: 4 },
      { path: 'requirements.txt', format: 'requirements.txt', deps: 1 },
    ])
    expect(r.structured.unparsed).toEqual(['notes.txt'])
    expect(r.structured).not.toHaveProperty('osv')
  })

  it("gives Unconfirmed Threats the user's context too", () => {
    const leftPad = {
      ...seedThreats.items.find(t => t.eco === 'npm')!,
      id: 'CVE-2026-9001',
      pkg: 'left-pad',
      affected: 'Cloud service',
      fixed: 'see vendor advisory',
    }
    const r = dispatch(
      'scan_dependencies',
      { contents: [{ fileName: 'package.json', text: pkg }] },
      sweep({ threats: [...seedThreats.items, leftPad] }),
      user({ triage: { 'CVE-2026-9001': 'investigating' } }),
    )
    if ('error' in r) throw new Error(r.error)
    expect(r.structured.unconfirmed).toMatchObject([
      {
        dep: { name: 'left-pad', version: '1.3.0' },
        file: 'package.json',
        threats: [{ id: 'CVE-2026-9001', fixed: 'see vendor advisory', status: 'investigating' }],
      },
    ])
    expect(r.structured.unconfirmedTotal).toBe(1)
  })

  it('takes file contents with their names, never paths, and has no OSV.dev check', () => {
    expect(
      dispatch('scan_dependencies', { paths: ['package.json'] } as never, sweep(), user()),
    ).toMatchObject({ error: expect.stringContaining('contents') })
    expect(
      dispatch('scan_dependencies', { contents: [{ text: pkg }] } as never, sweep(), user()),
    ).toMatchObject({ error: expect.stringContaining('fileName') })
    const defs = pageToolDefinitions()
    const scan = defs.find(d => d.name === 'scan_dependencies')!
    const props = (scan.inputSchema as { properties: Record<string, unknown> }).properties
    expect(Object.keys(props)).toEqual(['contents'])
    expect(JSON.stringify(scan.outputSchema)).not.toContain('osv')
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
  it('offers the read tools, as JSON Schema, marked read-only and untrusted', () => {
    const defs = pageToolDefinitions()
    expect(defs.map(d => d.name)).toEqual(PAGE_TOOL_NAMES)
    const reads = ['search_threats', 'get_threat', 'sweep_status', 'get_inbox', 'scan_dependencies']
    expect(PAGE_TOOL_NAMES).toEqual([...reads, 'set_triage_status', 'update_stack', 'set_note'])
    for (const d of defs.filter(d => reads.includes(d.name))) {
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

  it('says, in each description and output schema, that a failure comes back as { error }', () => {
    for (const d of pageToolDefinitions()) {
      expect(d.description).toContain('{ error }')
      expect(d.outputSchema).toMatchObject({
        anyOf: [
          { type: 'object' },
          { type: 'object', properties: { error: { type: 'string' } }, required: ['error'] },
        ],
      })
    }
  })
})
