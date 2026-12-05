import type { Client } from '@modelcontextprotocol/client'
import { largeDataset } from '@watchdog-sec/core/testing'
import { describe, expect, it } from 'vitest'
import { connect, dataOf, fakeFeed, sweptFiles, textOf } from './harness.ts'

// The Client checks every structuredContent against the tool's outputSchema, and throws when it
// doesn't match, so each successful call below also checks the schema.
const call = (client: Client, name: string, args: Record<string, unknown>) =>
  client.callTool({ name, arguments: args })
type Compact = { id: string; mine?: boolean; exploited: boolean; severity: string }
type Search = { total: number; offset: number; truncated: boolean; threats: Compact[] }
const ids = (r: Awaited<ReturnType<typeof call>>) => dataOf<Search>(r).threats.map(t => t.id)

describe('get_threat', () => {
  it('returns the full Threat, matched case-insensitively', async () => {
    const { client } = await connect()
    const r = await call(client, 'get_threat', { id: 'cve-2021-44228' })
    const t = dataOf<{ threat: Record<string, unknown> }>(r).threat
    expect(t).toMatchObject({
      id: 'CVE-2021-44228',
      exploited: true,
      affected: '2.0-beta9 – 2.14.1',
      url: 'https://tinesoft.github.io/watchdog/#CVE-2021-44228',
      fixCommands: [
        { label: 'Maven', cmd: expect.stringContaining('-DdepVersion=2.17.1') },
        {
          label: 'Gradle: update the version in build.gradle',
          cmd: 'implementation("org.apache.logging.log4j:log4j-core:2.17.1")',
        },
      ],
    })
    expect(t).not.toHaveProperty('mine')
    expect(textOf(r)).toContain('KEV required action:')
    expect(textOf(r)).toContain('Gradle: update the version in build.gradle: implementation(')
  })

  it("carries the Threat's Exploit likelihood, or none when FIRST gives none", async () => {
    const { client } = await connect()
    const scored = await call(client, 'get_threat', { id: 'CVE-2021-44228' })
    expect(dataOf<{ threat: { epss?: unknown } }>(scored).threat.epss).toEqual({
      score: 0.9447,
      percentile: 0.9999,
    })
    expect(textOf(scored)).toContain('10.0 critical · exploit likelihood 94% · Exploited')

    const unscored = await call(client, 'get_threat', { id: 'CVE-2025-32711' })
    expect(dataOf<{ threat: object }>(unscored).threat).not.toHaveProperty('epss')
    expect(textOf(unscored)).not.toContain('exploit likelihood')
  })

  it('joins the Field reports that name the Threat', async () => {
    const { client } = await connect()
    const r = await call(client, 'get_threat', { id: 'CVE-2024-3094' })
    expect(dataOf<{ threat: { reports: unknown[] } }>(r).threat.reports).toEqual([
      {
        lab: 'Kaspersky Securelist',
        title: 'The xz backdoor story',
        date: '2024-04',
        url: 'https://securelist.com/',
      },
    ])
    expect(textOf(r)).toContain('Field reports (1):')
  })

  it("carries the Threat's Discussions, in its structured content and its text", async () => {
    const discussions = [
      {
        site: 'hn' as const,
        title: 'Log4j RCE found',
        url: 'https://news.ycombinator.com/item?id=101',
        points: 1561,
        comments: 712,
        date: '2021-12-10',
      },
    ]
    const threats = sweptFiles().threats.items.map(t =>
      t.id === 'CVE-2021-44228' ? { ...t, discussions } : t,
    )
    const { client } = await connect({ feed: fakeFeed(sweptFiles(undefined, threats)) })
    const r = await call(client, 'get_threat', { id: 'CVE-2021-44228' })
    expect(dataOf<{ threat: { discussions: unknown[] } }>(r).threat.discussions).toEqual([
      {
        site: 'hn',
        title: 'Log4j RCE found',
        url: 'https://news.ycombinator.com/item?id=101',
        points: 1561,
        comments: 712,
        date: '2021-12-10',
      },
    ])
    expect(textOf(r)).toContain(
      'Discussions (1):\n  hn, 1561 points, 712 comments: Log4j RCE found https://news.ycombinator.com/item?id=101',
    )
  })

  it('marks Mine when a Stack is given', async () => {
    const { client } = await connect()
    const r = await call(client, 'get_threat', { id: 'CVE-2025-29927', stack: ['next'] })
    expect(dataOf<{ threat: { mine: boolean } }>(r).threat.mine).toBe(true)
  })

  it('answers an unknown CVE with threat: null, not an error', async () => {
    const { client } = await connect()
    const r = await call(client, 'get_threat', { id: 'CVE-1999-0001' })
    expect(r.isError).toBeFalsy()
    expect(dataOf(r).threat).toBeNull()
    expect(textOf(r)).toBe("watchdog's feed doesn't list CVE-1999-0001.")
  })

  it('suggests the CVE for a non-CVE id', async () => {
    const { client } = await connect()
    const r = await call(client, 'get_threat', { id: 'GHSA-abcd-efgh-ijkl' })
    expect(textOf(r)).toContain('watchdog keys Threats by CVE where one exists; try the CVE')
  })
})

describe('search_threats', () => {
  it("carries each Threat's Discussions, and their top thread in its line", async () => {
    const discussions = [
      {
        site: 'hn' as const,
        title: 'Log4j RCE found',
        url: 'https://news.ycombinator.com/item?id=101',
        points: 1561,
        comments: 712,
        date: '2021-12-10',
      },
    ]
    const threats = sweptFiles().threats.items.map(t =>
      t.id === 'CVE-2021-44228' ? { ...t, discussions } : t,
    )
    const { client } = await connect({ feed: fakeFeed(sweptFiles(undefined, threats)) })
    const r = await call(client, 'search_threats', { query: 'log4j' })
    const found = dataOf<{ threats: { id: string; discussions: unknown[] }[] }>(r).threats
    expect(found.find(t => t.id === 'CVE-2021-44228')?.discussions).toEqual(discussions)
    expect(textOf(r)).toContain('discussed on HN, top thread 1561 points')
  })

  it('ranks by Risk: Exploited, then a high Exploit likelihood, then CVSS, then Exploit likelihood', async () => {
    const { client } = await connect()
    const r = await call(client, 'search_threats', {})
    expect(ids(r)).toEqual([
      // Exploited
      'CVE-2021-44228',
      'CVE-2024-4577',
      'CVE-2023-4863',
      'CVE-2023-44487',
      // Exploit likelihood of at least 10%, by CVSS: 10, 9.1 and 8.1
      'CVE-2024-3094',
      'CVE-2025-29927',
      'CVE-2024-6387',
      // By CVSS; the 9.8 tie goes to the higher Exploit likelihood, not the later published
      'CVE-2024-24790',
      'CVE-2024-38063',
      'CVE-2025-49596',
      'CVE-2025-32711',
      'CVE-2024-21626',
      'CVE-2024-28849',
    ])
    expect(dataOf<Search>(r)).toMatchObject({ total: 13, offset: 0, truncated: false })
    expect(textOf(r).split('\n')[1]).toBe(
      'CVE-2021-44228 · 10.0 critical · exploit likelihood 94% · Exploited · Maven org.apache.logging.log4j:log4j-core · fixed 2.17.1 (Java 8+) · Log4Shell: JNDI lookup remote code execution',
    )
  })

  it('lets Mine count in the Risk order when a Stack is given', async () => {
    const { client } = await connect()
    const r = await call(client, 'search_threats', { stack: ['next'], exploited: false })
    expect(ids(r)[0]).toBe('CVE-2025-29927')
    expect(dataOf<Search>(r).threats[0]!.mine).toBe(true)
    expect(textOf(r)).toContain(' · Mine · ')
  })

  it('matches free text word by word over title, product and package', async () => {
    const { client } = await connect()
    expect(ids(await call(client, 'search_threats', { query: 'next middleware' }))).toEqual([
      'CVE-2025-29927',
    ])
    expect(ids(await call(client, 'search_threats', { query: 'LOG4J' }))).toEqual([
      'CVE-2021-44228',
    ])
  })

  it('filters by exact ecosystem and package, case-insensitively', async () => {
    const { client } = await connect()
    expect(
      ids(await call(client, 'search_threats', { ecosystem: 'NPM', package: 'Next' })),
    ).toEqual(['CVE-2025-29927'])
    expect(ids(await call(client, 'search_threats', { package: 'nex' }))).toEqual([])
    expect(ids(await call(client, 'search_threats', { ecosystem: 'go' }))).toEqual([
      'CVE-2024-24790',
    ])
  })

  it('filters by category, Exploited and a minimum severity', async () => {
    const { client } = await connect()
    expect(ids(await call(client, 'search_threats', { category: 'supply' }))).toEqual([
      'CVE-2024-3094',
    ])
    expect(dataOf<Search>(await call(client, 'search_threats', { exploited: true })).total).toBe(4)
    const high = dataOf<Search>(await call(client, 'search_threats', { severity: 'high' }))
    expect(high.total).toBe(12)
    expect(high.threats.every(t => t.severity !== 'medium')).toBe(true)
    const r = await call(client, 'search_threats', { severity: 'critical', exploited: true })
    expect(ids(r)).toEqual(['CVE-2021-44228', 'CVE-2024-4577'])
  })

  it('counts a month-only published date as the 1st', async () => {
    const { client } = await connect()
    // CVE-2025-49596 and CVE-2025-32711 were published "2025-06".
    expect(
      ids(await call(client, 'search_threats', { publishedSince: '2025-06-01' })).sort(),
    ).toEqual(['CVE-2025-32711', 'CVE-2025-49596'])
    expect(ids(await call(client, 'search_threats', { publishedSince: '2025-06-02' }))).toEqual([])
    expect(
      dataOf<Search>(await call(client, 'search_threats', { publishedSince: '2025-03' })).total,
    ).toBe(3)
  })

  it('rejects a malformed publishedSince with a hint', async () => {
    const { client } = await connect()
    const r = await call(client, 'search_threats', { publishedSince: 'last week' })
    expect(r.isError).toBe(true)
    expect(textOf(r)).toContain('a date such as 2026-11-01')
  })

  it('filters by Mine, and asks for `stack` without one', async () => {
    const { client } = await connect()
    const r = await call(client, 'search_threats', { mine: true, stack: ['log4j', 'next'] })
    expect(ids(r).sort()).toEqual(['CVE-2021-44228', 'CVE-2025-29927'])
    expect(
      dataOf<Search>(await call(client, 'search_threats', { mine: false, stack: ['next'] })).total,
    ).toBe(12)
    const bad = await call(client, 'search_threats', { mine: true })
    expect(bad.isError).toBe(true)
    expect(textOf(bad)).toContain('pass `stack`')
  })

  it('asks for `stack` before reading the feed, so the hint comes even when the feed is down', async () => {
    const feed = fakeFeed()
    feed.fail = true
    const { client } = await connect({ feed })
    const bad = await call(client, 'search_threats', { mine: true })
    expect(bad.isError).toBe(true)
    expect(textOf(bad)).toContain('pass `stack`')
    expect(feed.requests).toEqual([])
  })

  it('pages with limit and offset, and says how to get the rest', async () => {
    const { client } = await connect()
    const first = await call(client, 'search_threats', { limit: 5 })
    expect(dataOf<Search>(first)).toMatchObject({ total: 13, truncated: true })
    expect(textOf(first)).toMatch(/8 more: call again with offset=5\.$/)
    const last = await call(client, 'search_threats', { limit: 5, offset: 10 })
    expect(ids(last)).toHaveLength(3)
    expect(dataOf<Search>(last).truncated).toBe(false)
    const past = await call(client, 'search_threats', { offset: 50 })
    expect(dataOf<Search>(past)).toMatchObject({
      total: 13,
      offset: 50,
      truncated: false,
      threats: [],
    })
    expect(textOf(past)).toContain('13 Threats match, all before offset=50.')
  })

  it('caps limit at 100', async () => {
    const { client } = await connect()
    expect((await call(client, 'search_threats', { limit: 101 })).isError).toBe(true)
  })
})

describe('both tools', () => {
  it('never use the word "new"', async () => {
    const { client } = await connect()
    const texts = await Promise.all([
      call(client, 'search_threats', { limit: 100 }),
      call(client, 'search_threats', { query: 'nothing matches this' }),
      call(client, 'get_threat', { id: 'CVE-2021-44228' }),
      call(client, 'get_threat', { id: 'nope' }),
      call(client, 'sweep_status', {}),
    ])
    for (const r of texts) expect(textOf(r)).not.toMatch(/\bnew\b/i)
    const { tools } = await client.listTools()
    expect(JSON.stringify(tools)).not.toMatch(/\bnew\b/i)
  })

  it('stay under 40,000 characters of text and 150,000 in total on the 2,534-Threat feed', async () => {
    const big = largeDataset()
    const feed = fakeFeed(sweptFiles(big.collectedAt, big.items))
    const { client } = await connect({ feed })
    for (const r of [
      await call(client, 'search_threats', { limit: 100 }),
      await call(client, 'search_threats', { limit: 100, stack: ['linux', 'next', 'log4j'] }),
      await call(client, 'get_threat', { id: 'CVE-2026-10012' }),
    ]) {
      expect(r.isError).toBeFalsy()
      expect(textOf(r).length).toBeLessThan(40_000)
      expect(JSON.stringify(r).length).toBeLessThan(150_000)
    }
  })
})
