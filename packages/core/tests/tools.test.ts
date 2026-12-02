import { describe, expect, it } from 'vitest'
import { seedReports, seedThreats } from '../src/testing/index.ts'
import { dispatch, type SweepData } from '../src/tools/index.ts'

const COLLECTED_AT = '2026-11-26T07:05:00Z'
const FEED_URL = 'https://tinesoft.github.io/watchdog/data/'

function sweep(over: Partial<SweepData> = {}): SweepData {
  return {
    threats: seedThreats.items,
    reports: seedReports.items,
    status: {
      collectedAt: COLLECTED_AT,
      sources: [
        { id: 'nvd', ok: true, count: 812 },
        { id: 'cisa-kev', ok: false, count: 0, error: 'HTTP 503' },
      ],
    },
    collectedAt: COLLECTED_AT,
    sample: false,
    stale: false,
    feedUrl: FEED_URL,
    now: new Date('2026-11-26T10:05:00Z'),
    ...over,
  }
}

describe('sweep_status', () => {
  it('gives the envelope, the next Sweep and each Source', () => {
    const r = dispatch('sweep_status', {}, sweep())
    expect(r).toEqual({
      structured: {
        collectedAt: COLLECTED_AT,
        stale: false,
        overdue: false,
        sample: false,
        feedUrl: FEED_URL,
        nextSweep: '2026-11-26T17:23:00.000Z',
        sources: [
          { id: 'nvd', ok: true, count: 812 },
          { id: 'cisa-kev', ok: false, count: 0, error: 'HTTP 503' },
        ],
      },
      text: 'Last Sweep 3 h ago (2026-11-26T07:05:00Z). Next in 7h18.\n1/2 Sources ok; failed: cisa-kev (HTTP 503)',
    })
  })
})

describe('get_threat', () => {
  it('returns the full Threat, matched case-insensitively, with its Field reports', () => {
    const r = dispatch('get_threat', { id: 'cve-2024-3094' }, sweep())
    if ('error' in r) throw new Error(r.error)
    expect(r.structured.threat).toMatchObject({
      id: 'CVE-2024-3094',
      url: 'https://tinesoft.github.io/watchdog/#CVE-2024-3094',
      reports: [
        {
          lab: 'Kaspersky Securelist',
          title: 'The xz backdoor story',
          date: '2024-04',
          url: 'https://securelist.com/',
        },
      ],
    })
    expect(r.structured.threat).not.toHaveProperty('mine')
    expect(r.text).toContain('Field reports (1):')
  })

  it('says when the feed does not list the id, and hints at the CVE', () => {
    const r = dispatch('get_threat', { id: 'GHSA-xxxx' }, sweep())
    expect(r).toMatchObject({
      structured: { threat: null },
      text: "watchdog's feed doesn't list GHSA-xxxx.\nwatchdog keys Threats by CVE where one exists; try the CVE.",
    })
  })

  it('sets mine from a given stack, and names a foreign feed in the footer', () => {
    const r = dispatch(
      'get_threat',
      { id: 'CVE-2024-3094', stack: ['xz'] },
      sweep({ feedUrl: 'https://example.org/data/' }),
    )
    expect(r).toMatchObject({
      structured: { threat: { mine: true, url: 'https://example.org/#CVE-2024-3094' } },
    })
    expect('text' in r && r.text.endsWith('\nFeed: example.org')).toBe(true)
  })
})

describe('search_threats', () => {
  const ids = (r: ReturnType<typeof dispatch<'search_threats'>>) =>
    'structured' in r ? r.structured.threats.map(t => t.id) : r.error

  it('ranks by Risk, pages, and says how to get the rest', () => {
    const r = dispatch('search_threats', { limit: 3 }, sweep())
    expect(ids(r)).toEqual(['CVE-2021-44228', 'CVE-2024-4577', 'CVE-2023-4863'])
    expect(r).toMatchObject({ structured: { total: 13, offset: 0, truncated: true } })
    expect('text' in r && r.text.split('\n')).toEqual([
      '13 Threats match; 1–3 in Risk order:',
      'CVE-2021-44228 · 10.0 critical · Exploited · Maven org.apache.logging.log4j:log4j-core · fixed 2.17.1 (Java 8+) · Log4Shell: JNDI lookup remote code execution',
      expect.stringMatching(/^CVE-2024-4577 · /),
      expect.stringMatching(/^CVE-2023-4863 · /),
      '10 more: call again with offset=3.',
    ])
  })

  it('combines filters, and lets Mine count in the Risk order when a Stack is given', () => {
    expect(ids(dispatch('search_threats', { ecosystem: 'NPM', package: 'Next' }, sweep()))).toEqual(
      ['CVE-2025-29927'],
    )
    expect(ids(dispatch('search_threats', { publishedSince: '2025-06-02' }, sweep()))).toEqual([])
    const mine = dispatch('search_threats', { stack: ['next'], exploited: false }, sweep())
    expect(ids(mine)[0]).toBe('CVE-2025-29927')
  })

  it('asks for `stack` when `mine` comes without one', () => {
    expect(dispatch('search_threats', { mine: true }, sweep())).toEqual({
      error:
        "`mine` needs the user's Stack: pass `stack` with the terms they track, or drop `mine`.",
    })
  })

  it('rejects input its schema refuses', () => {
    expect(dispatch('search_threats', { limit: 101 }, sweep())).toMatchObject({
      error: expect.stringContaining('limit'),
    })
  })
})

describe('scan_dependencies', () => {
  const lock = JSON.stringify({
    lockfileVersion: 3,
    packages: {
      '': {},
      'node_modules/next': { version: '14.1.0' },
      'node_modules/left-pad': { version: '1.3.0' },
    },
  })
  const pom =
    '<project><dependencies><dependency><groupId>org.apache.logging.log4j</groupId><artifactId>log4j-core</artifactId><version>2.14.1</version></dependency></dependencies></project>'

  it('Scans files passed inline, with no network, and gives a fix plan in Risk order', () => {
    const r = dispatch(
      'scan_dependencies',
      {
        contents: [
          { fileName: 'package-lock.json', text: lock },
          { fileName: 'pom.xml', text: pom },
          { text: '{ broken' },
        ],
      },
      sweep(),
    )
    if ('error' in r) throw new Error(r.error)
    expect(r.structured.files).toEqual([
      { path: 'package-lock.json', format: 'package-lock.json', deps: 2 },
      { path: 'pom.xml', format: 'pom.xml', deps: 1 },
    ])
    expect(r.structured.findings.map(f => [f.dep.name, f.file, f.cmd])).toEqual([
      [
        'org.apache.logging.log4j:log4j-core',
        'pom.xml',
        'mvn versions:use-dep-version -Dincludes=org.apache.logging.log4j:log4j-core -DdepVersion=2.17.1 -DforceVersion=true',
      ],
      ['next', 'package-lock.json', 'npm install next@14.2.25'],
    ])
    expect(r.structured).toMatchObject({ osv: [], unparsed: ['contents[2]'], truncated: false })
    expect(r.text).toContain('Scanned 2 files, 3 dependencies.')
    expect(r.text).toContain('Skipped: contents[2] (not parseable).')
  })

  it('asks for exactly one of paths or contents', () => {
    expect(dispatch('scan_dependencies', {}, sweep())).toEqual({
      error:
        'Pass exactly one of `paths` (files the server reads, preferred) or `contents` (files inline).',
    })
  })

  it('reads no paths and asks no OSV.dev: those need I/O the caller does', () => {
    expect(dispatch('scan_dependencies', { paths: ['package-lock.json'] }, sweep())).toMatchObject({
      error: expect.stringContaining('`contents`'),
    })
    expect(
      dispatch('scan_dependencies', { contents: [{ text: lock }], checkOsv: true }, sweep()),
    ).toMatchObject({ error: expect.stringContaining('OSV.dev') })
  })
})
