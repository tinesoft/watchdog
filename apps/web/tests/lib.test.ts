import { describe, expect, it } from 'vitest'
import { isAffected, type Threat } from '@watchdog-sec/core'
import { seedThreats as seed } from '@watchdog-sec/core/testing'

import { csvCell, issueUrl, toCsv } from '../src/lib/export'
import { sanitize } from '../src/scripts/state'

const t = {
  id: 'CVE-1',
  title: '=cmd|x',
  summary: 's',
  cvss: 9.1,
  severity: 'critical',
  published: '2025',
  product: 'p',
  exploited: true,
  category: 'tools',
  threat: 'bug',
  eco: null,
  pkg: 'p',
  affected: null,
  fixed: null,
  kevAction: null,
} as const

describe('export', () => {
  it('neutralises spreadsheet formulas and quotes', () => {
    expect(csvCell('=1+1')).toBe(`"'=1+1"`)
    expect(csvCell('a"b')).toBe('"a""b"')
    expect(toCsv([{ ...t, mine: false, status: '' }]).split('\n')[1]).toContain(`"'=cmd|x"`)
  })
  it('builds a prefilled issue link only for owner/repo', () => {
    expect(issueUrl('nope', 'security', t, 'x')).toBeNull()
    const u = new URL(issueUrl('acme/api', 'security, vuln', t, 'https://x')!)
    expect(u.pathname).toBe('/acme/api/issues/new')
    expect(u.searchParams.get('labels')).toBe('security,vuln')
  })
  it("says the Threat's Exploit likelihood in the issue body, or that there is none", () => {
    const body = (v: Threat) =>
      new URL(issueUrl('acme/api', '', v, 'https://x')!).searchParams.get('body')
    expect(body({ ...t, epss: { score: 0.9204, percentile: 0.9969 } })).toContain(
      '- **Exploit likelihood:** 92% · top <1%\n',
    )
    expect(body(t)).toContain('- **Exploit likelihood:** no estimate\n')
  })
})

describe('sanitize', () => {
  it('keeps well-typed state and drops the rest', () => {
    const p = sanitize({
      stack: ['Next', 'next', 3],
      triage: { a: 'patched', b: 'bogus' },
      theme: 'neon',
      alertLevel: 'critical',
    })
    expect(p.theme).toBeNull()
    expect(p.triage).toEqual({ a: 'patched' })
    expect(p.alertLevel).toBe('critical')
    expect(p.stack).toEqual([])
  })
  it('keeps a Stack with versions, and drops the entries that can’t be checked', () => {
    expect(
      sanitize({ stack: ['next@15.1.0', 'tar@7.x', '@1.2.3', 'Redis', '@theia/core@1.73.0'] })
        .stack,
    ).toEqual(['next@15.1.0', 'redis', '@theia/core@1.73.0'])
  })
  it('survives garbage', () => expect(sanitize(null).stack).toEqual([]))
})

import { mergeThreat } from '../scripts/collect/merge.ts'
import { rangeOf, toCandidate as ghsaCandidate } from '../scripts/collect/ghsa.ts'
import { parseFeed, cvesIn } from '../scripts/collect/feed.ts'
import { buildFeed } from '../scripts/collect/rss.ts'
import { threatTypeOf, categoryOf, severityOf } from '../scripts/collect/enrich.ts'

describe('collector: merge', () => {
  const kev = {
    id: 'CVE-1',
    name: 'Foo RCE',
    vendor: 'Foo',
    product: 'Bar',
    summary: 's',
    action: 'Patch',
    dateAdded: '2026-11-01',
  }
  it('combines sources: GHSA package data, NVD score, KEV exploited flag', () => {
    const t = mergeThreat(
      'CVE-1',
      [
        { id: 'CVE-1', source: 'nvd', cvss: 9.8, published: '2026-10-30', summary: 'nvd text' },
        {
          id: 'CVE-1',
          source: 'ghsa',
          title: 'Remote code execution in bar',
          eco: 'npm',
          pkg: 'bar',
          affected: '< 2.0.0',
          fixed: '2.0.0',
          published: '2026-11-02',
        },
      ],
      kev,
      undefined,
    )!
    expect(t).toMatchObject({
      id: 'CVE-1',
      cvss: 9.8,
      severity: 'critical',
      exploited: true,
      eco: 'npm',
      pkg: 'bar',
      affected: '< 2.0.0',
      published: '2026-10-30',
      threat: 'virus',
      category: 'packages',
      kevAction: 'Patch',
    })
    expect(t.sources).toEqual(['ghsa', 'nvd', 'cisa-kev'])
  })
  it('waits for a score rather than publishing a threat it cannot rank', () =>
    expect(
      mergeThreat('CVE-2', [{ id: 'CVE-2', source: 'cisa-kev' }], undefined, undefined),
    ).toBeNull())
  it('lets a curated override win for text and type but not for the score', () => {
    const t = mergeThreat(
      'CVE-3',
      [{ id: 'CVE-3', source: 'nvd', cvss: 7.5, title: 'auto' }],
      undefined,
      { title: 'Curated', threat: 'trojan' },
    )!
    expect(t.title).toBe('Curated')
    expect(t.threat).toBe('trojan')
    expect(t.cvss).toBe(7.5)
  })
})

describe('collector: GHSA ranges', () => {
  it('maps GitHub ranges to the shared grammar', () => {
    expect(rangeOf('< 1.2.3')).toBe('< 1.2.3')
    expect(rangeOf('>= 1.0.0, < 1.2.3')).toBe('1.0.0 < 1.2.3')
    expect(rangeOf('>= 1.0.0, <= 1.2.3')).toBe('1.0.0 – 1.2.3')
    expect(rangeOf('<= 2.0')).toBe('≤ 2.0')
    expect(rangeOf('= 1.5.0')).toBe('1.5.0')
    expect(rangeOf('>= 3.0')).toBe('≥ 3.0')
    expect(rangeOf(null)).toBe('')
  })
  it('round-trips through the matcher', () => {
    expect(isAffected('1.1.0', rangeOf('>= 1.0.0, < 1.2.3'))).toBe(true)
    expect(isAffected('1.2.3', rangeOf('>= 1.0.0, < 1.2.3'))).toBe(false)
    expect(isAffected('9.0.0', rangeOf('>= 3.0'))).toBe(true)
  })
})

describe('collector: GHSA branches', () => {
  const advisory = {
    ghsa_id: 'GHSA-1',
    cve_id: 'CVE-2026-1',
    summary: 'RCE in next',
    description: null,
    published_at: '2026-11-01T00:00:00Z',
    cvss: { score: 9.8 },
    cwes: null,
    vulnerabilities: [
      {
        package: { ecosystem: 'npm', name: 'next' },
        vulnerable_version_range: '>= 13.0.0, < 13.5.9',
        first_patched_version: '13.5.9',
      },
      {
        package: { ecosystem: 'npm', name: 'next' },
        vulnerable_version_range: '>= 14.0.0, < 14.2.25',
        first_patched_version: '14.2.25',
      },
      {
        package: { ecosystem: 'npm', name: 'other' },
        vulnerable_version_range: '< 9.0.0',
        first_patched_version: '9.0.0',
      },
    ],
  }
  it('keeps every range of the first package, joined with ·', () => {
    const c = ghsaCandidate(advisory)
    expect(c).toMatchObject({
      pkg: 'next',
      affected: '13.0.0 < 13.5.9 · 14.0.0 < 14.2.25',
      fixed: '13.5.9 · 14.2.25',
    })
    expect(isAffected('14.1.0', c.affected!)).toBe(true)
  })
})

describe('collector: feeds', () => {
  it('reads RSS and Atom, strips markup, and drops nothing silently', () => {
    const rss =
      '<rss version="2.0"><channel><item><title>A &amp; B</title><link>https://x/1</link><pubDate>Tue, 24 Nov 2026 14:15:18 +0000</pubDate><description><![CDATA[<p>See CVE-2026-1234 and cve-2026-1234.</p>]]></description></item></channel></rss>'
    const atom =
      '<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>T</title><link href="https://x/2" rel="alternate"/><updated>2026-11-01T00:00:00Z</updated><summary>s</summary></entry></feed>'
    expect(parseFeed(rss)).toEqual([
      {
        title: 'A & B',
        link: 'https://x/1',
        date: '2026-11-24',
        text: 'See CVE-2026-1234 and cve-2026-1234.',
      },
    ])
    expect(parseFeed(atom)[0]).toMatchObject({ link: 'https://x/2', date: '2026-11-01' })
    expect(cvesIn('See CVE-2026-1234 and cve-2026-1234.')).toEqual(['CVE-2026-1234'])
    expect(parseFeed('<html>nope</html>')).toEqual([])
  })
  it('escapes everything in the published RSS', () => {
    const t = {
      ...(seed.items[0] as never as Record<string, unknown>),
      title: '<script>"x"</script>',
      exploited: true,
      severity: 'critical',
      published: '2026-11-01',
    } as never
    const xml = buildFeed([t], 'https://s', new Date('2026-11-02T00:00:00Z'))
    expect(xml).not.toContain('<script>')
    expect(xml).toContain('&lt;script&gt;')
    expect(xml).toContain('[EXPLOITED]')
  })
})

describe('collector: enrichment', () => {
  it('classifies by keywords, then CWE', () => {
    expect(threatTypeOf('Remote code execution in x', [])).toBe('virus')
    expect(threatTypeOf('Denial of service', [])).toBe('worm')
    expect(threatTypeOf('Authentication bypass', [])).toBe('hacker')
    expect(threatTypeOf('Backdoor in release', [])).toBe('trojan')
    expect(threatTypeOf('something odd', ['CWE-79'])).toBe('hacker')
    expect(threatTypeOf('something odd', [])).toBe('bug')
  })
  it('classifies the category and severity bands', () => {
    expect(categoryOf('MCP server flaw', 'npm', 'x')).toBe('ai')
    expect(categoryOf('x', undefined, 'stdlib')).toBe('languages')
    expect(categoryOf('Windows kernel flaw', undefined, 'Windows')).toBe('os')
    expect(categoryOf('Foo appliance', undefined, 'Foo')).toBe('tools')
    expect(categoryOf('Malicious versions published to npm', 'npm', 'x')).toBe('supply')
    expect(categoryOf('x', 'PyPI', 'django')).toBe('packages')
    expect([severityOf(9), severityOf(7), severityOf(5)]).toEqual(['critical', 'high', 'medium'])
  })
})

import { fetchNvdCritical, toCandidate } from '../scripts/collect/nvd.ts'
import { get } from '../scripts/collect/http.ts'
describe('collector: NVD', () => {
  const metric = (type: 'Primary' | 'Secondary', baseScore: number) => ({
    type,
    cvssData: { baseScore },
  })
  const raw = (id: string, metrics: Record<string, ReturnType<typeof metric>[]>) => ({
    cve: {
      id,
      published: '2026-11-19T15:17:47.803',
      descriptions: [{ lang: 'en', value: `${id}. In the Linux kernel, a bug.` }],
      metrics,
    },
  })

  it('keeps a CVE whose only critical score comes from its assigner (CVE-2026-99362)', async () => {
    const urls: string[] = []
    const page = {
      totalResults: 3,
      vulnerabilities: [
        raw('CVE-2026-99362', { cvssMetricV31: [metric('Secondary', 9.8)] }),
        raw('CVE-HIGH', { cvssMetricV31: [metric('Primary', 7.5)] }),
        raw('CVE-NVD', { cvssMetricV31: [metric('Primary', 9.1)] }),
      ],
    }
    const out = await fetchNvdCritical(undefined, new Date(0), new Date(1), 10, {
      getPage: async url => (urls.push(url), page),
      gapMs: 0,
    })
    expect(out.map(c => c.id)).toEqual(['CVE-2026-99362', 'CVE-NVD'])
    expect(urls[0]).not.toContain('cvssV3Severity')
  })

  it('shows the highest score of any version and any scorer', () => {
    const c = toCandidate(
      raw('CVE-1', {
        cvssMetricV40: [metric('Secondary', 8.7)],
        cvssMetricV31: [metric('Primary', 7.5), metric('Secondary', 9.8)],
      }),
    )
    expect(c.cvss).toBe(9.8)
  })

  it('reads every page before it caps', async () => {
    const pages = [
      {
        totalResults: 2,
        vulnerabilities: [raw('CVE-A', { cvssMetricV31: [metric('Primary', 5)] })],
      },
      {
        totalResults: 2,
        vulnerabilities: [raw('CVE-B', { cvssMetricV31: [metric('Secondary', 10)] })],
      },
    ]
    let n = 0
    const out = await fetchNvdCritical(undefined, new Date(0), new Date(1), 1, {
      getPage: async () => pages[n++]!,
      gapMs: 0,
    })
    expect(out.map(c => c.id)).toEqual(['CVE-B'])
  })
})

describe('collector: http retries', () => {
  const answers = (...codes: number[]) => {
    let i = 0
    return (async () => new Response('', { status: codes[i++] ?? 200 })) as unknown as typeof fetch
  }
  it('retries a status the caller names as a rate limit, such as NVD 403', async () => {
    const res = await get('https://x', {
      retryOn: [403],
      backoffMs: 0,
      fetchImpl: answers(403, 429, 200),
    })
    expect(res.status).toBe(200)
  })
  it('does not retry 403 by default', async () => {
    await expect(get('https://x', { backoffMs: 0, fetchImpl: answers(403, 200) })).rejects.toThrow(
      '403',
    )
  })
})

import { plainText } from '../scripts/collect/feed.ts'
describe('collector: markdown', () => {
  it('keeps the words and drops the syntax', () =>
    expect(plainText('### Impact\nIn `foo` before [v2](https://x), **bad**.\n```\ncode\n```')).toBe(
      'Impact In foo before v2, bad.',
    ))
})

import { ALARM_COLOR, faviconDataUri } from '../src/lib/favicon'
describe('favicon', () => {
  const svg = (dot: boolean) => decodeURIComponent(faviconDataUri(ALARM_COLOR.dark, dot))
  it('draws the tab icon in the alarm colour', () => {
    expect(svg(false).startsWith('data:image/svg+xml,<svg')).toBe(true)
    expect(svg(false)).toContain('#FF5A4E')
    expect(svg(false)).not.toContain('#C6FF3D')
  })
  it('adds an alert dot without moving or shrinking the dog', () => {
    const calm = svg(false)
    const alarm = svg(true)
    expect(alarm).toContain(calm.replace('</svg>', ''))
    expect(alarm).not.toContain('<text')
    expect(alarm).not.toContain('scale(')
  })
})
