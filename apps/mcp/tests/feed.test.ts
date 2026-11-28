import { Client, InMemoryTransport } from '@modelcontextprotocol/client'
import { describe, expect, it } from 'vitest'
import { USER_AGENT } from '../src/config.ts'
import { createServer } from '../src/server.ts'
import {
  clock,
  COLLECTED_AT,
  connect,
  dataOf,
  FEED_URL,
  fakeFeed,
  sweptFiles,
  textOf,
} from './harness.ts'

const MIN = 60_000
const status = (client: Client) => client.callTool({ name: 'sweep_status', arguments: {} })

describe('the feed layer', () => {
  it('loads the three files on the first call, with the User-Agent and nothing else', async () => {
    const { client, feed } = await connect()
    const r = await status(client)
    expect(r.isError).toBeFalsy()
    expect(feed.names().sort()).toEqual(['reports', 'status', 'threats'])
    expect(feed.requests.every(q => q.userAgent === USER_AGENT)).toBe(true)
    expect(USER_AGENT).toMatch(
      /^watchdog-mcp\/\S+ \(\+https:\/\/github\.com\/tinesoft\/watchdog\)$/,
    )
    expect(dataOf(r)).toMatchObject({ collectedAt: COLLECTED_AT, stale: false, feedUrl: FEED_URL })
  })

  it('serves from memory within the TTL', async () => {
    const { client, feed, time } = await connect()
    await status(client)
    time.advance(9 * MIN)
    await status(client)
    expect(feed.requests).toHaveLength(3)
  })

  it('revalidates status.json with its ETag after the TTL, and a 304 restarts the TTL', async () => {
    const { client, feed, time } = await connect()
    await status(client)
    time.advance(10 * MIN)
    await status(client)
    expect(feed.requests.slice(3)).toEqual([
      expect.objectContaining({ name: 'status', ifNoneMatch: expect.stringMatching(/^"/) }),
    ])
    time.advance(9 * MIN)
    await status(client)
    expect(feed.requests).toHaveLength(4)
  })

  it('refetches both other files, with their ETags, when collectedAt moved', async () => {
    const { client, feed, time } = await connect()
    await status(client)
    feed.files = sweptFiles('2026-11-26T14:04:00Z')
    time.advance(10 * MIN)
    const r = await status(client)
    expect(feed.requests.slice(3).map(q => q.name)).toEqual(['status', 'threats', 'reports'])
    expect(feed.requests.slice(4).every(q => q.ifNoneMatch)).toBe(true)
    expect(dataOf(r).collectedAt).toBe('2026-11-26T14:04:00Z')
  })

  it('keeps the previous snapshot when the three files disagree, and tries again at the next TTL', async () => {
    const { client, feed, time } = await connect()
    await status(client)
    const next = sweptFiles('2026-11-26T14:04:00Z')
    feed.files = { ...next, reports: sweptFiles().reports }
    time.advance(10 * MIN)
    expect(dataOf(await status(client))).toMatchObject({ collectedAt: COLLECTED_AT, stale: false })
    feed.files = next
    time.advance(5 * MIN)
    await status(client)
    expect(feed.requests).toHaveLength(6)
    time.advance(5 * MIN)
    expect(dataOf(await status(client)).collectedAt).toBe('2026-11-26T14:04:00Z')
  })

  it('accepts a mismatched set on the very first load', async () => {
    const files = sweptFiles()
    const feed = fakeFeed({ ...files, reports: sweptFiles('2026-11-25T14:00:00Z').reports })
    const { client } = await connect({ feed })
    expect(dataOf(await status(client)).collectedAt).toBe(COLLECTED_AT)
  })

  it('serves the last snapshot as stale on a failure, backing off 1, 2, 4, 8 and then 10 minutes', async () => {
    const { client, feed, time } = await connect()
    await status(client)
    feed.fail = true
    time.advance(10 * MIN)
    const r = await status(client)
    expect(dataOf(r).stale).toBe(true)
    expect(textOf(r)).toContain(`⚠ Data from ${COLLECTED_AT}; refresh failed`)
    const tries = () => feed.requests.length
    for (const wait of [1, 2, 4, 8, 10, 10]) {
      const before = tries()
      time.advance(wait * MIN - 1)
      expect(dataOf(await status(client)).stale).toBe(true)
      expect(tries()).toBe(before)
      time.advance(1)
      await status(client)
      expect(tries()).toBe(before + 1)
    }
    feed.fail = false
    time.advance(10 * MIN)
    expect(dataOf(await status(client)).stale).toBe(false)
  })

  it('treats a status.json gone missing from a swept feed as a failure', async () => {
    const { client, feed, time } = await connect()
    await status(client)
    feed.files = { ...feed.files, status: null }
    time.advance(10 * MIN)
    expect(dataOf(await status(client))).toMatchObject({ stale: true, collectedAt: COLLECTED_AT })
  })

  it('fails the snapshot when any one file fails', async () => {
    const feed = fakeFeed()
    feed.fail = name => name === 'reports'
    const { client } = await connect({ feed })
    const r = await status(client)
    expect(r.isError).toBe(true)
    expect(textOf(r)).toBe("watchdog's feed is unreachable, try again")
  })

  it('times out a request after the timeout, with no retry', async () => {
    const feed = fakeFeed()
    feed.fetch = (async (_url: URL, init: RequestInit) =>
      new Promise((_, reject) =>
        init.signal!.addEventListener('abort', () => reject(init.signal!.reason)),
      )) as unknown as typeof fetch
    const { client } = await connect({ feed, timeoutMs: 20 })
    const r = await status(client)
    expect(r.isError).toBe(true)
  })

  it('shares one fetch between concurrent calls', async () => {
    const feed = fakeFeed()
    let release!: () => void
    feed.hold = new Promise<void>(r => (release = r))
    const { client } = await connect({ feed })
    const calls = Promise.all([status(client), status(client), status(client)])
    await new Promise(r => setTimeout(r, 20))
    release()
    const results = await calls
    expect(results.every(r => !r.isError)).toBe(true)
    expect(feed.requests).toHaveLength(3)
  })

  it('flags overdue once two scheduled Sweeps have passed', async () => {
    const time = clock('2026-11-26T13:00:00Z')
    const { client } = await connect({ time })
    expect(dataOf(await status(client)).overdue).toBe(false)
    // 14:00 and the next day's 07:00 both passed without a Sweep.
    time.set('2026-11-27T07:30:00Z')
    const r = await status(client)
    expect(dataOf(r).overdue).toBe(true)
    expect(textOf(r)).toContain(
      "⚠ The last Sweep was 24 h ago; watchdog's collection may be failing.",
    )
    expect(textOf(r)).not.toContain('Next in')
  })

  it('serves a sample feed, which has no status.json', async () => {
    const files = sweptFiles()
    const feed = fakeFeed({
      threats: { ...files.threats, sample: true, collectedAt: null },
      reports: { ...files.reports, sample: true, collectedAt: null },
      status: null,
    })
    const { client } = await connect({ feed })
    const r = await status(client)
    expect(dataOf(r)).toMatchObject({
      sample: true,
      collectedAt: null,
      overdue: false,
      sources: [],
    })
    expect(textOf(r)).toContain('⚠ Sample data')
  })

  it('names the feed host in the footer only when it is not the default', async () => {
    const a = await connect()
    expect(textOf(await status(a.client))).not.toContain('Feed:')
    const b = await connect({ feedUrl: 'https://example.org/fork/data/' })
    expect(textOf(await status(b.client))).toMatch(/Feed: example\.org$/)
  })
})

describe('startup', () => {
  it('does not wait on the network for initialize', async () => {
    const feed = fakeFeed()
    feed.hold = new Promise(() => {})
    const { client } = await connect({ feed })
    expect((await client.listTools()).tools.map(t => t.name)).toContain('sweep_status')
  })

  it('serves a 2025-era client its handshake and tools/list', async () => {
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
    const server = createServer({
      fetch: fakeFeed().fetch,
      now: clock().now,
      cwd: process.cwd(),
      feedUrl: FEED_URL,
    })
    await server.connect(serverSide)
    const client = new Client({ name: 'legacy', version: '1.0.0' })
    await client.connect(clientSide)
    expect(client.getServerVersion()?.name).toBe('watchdog')
    const { tools } = await client.listTools()
    expect(tools.map(t => t.name)).toContain('sweep_status')
    for (const t of tools)
      expect(t.annotations).toMatchObject({ readOnlyHint: true, openWorldHint: true })
    await client.close()
  })
})

describe('sweep_status', () => {
  it('says when the last Sweep ran, when the next is due, and which Sources failed', async () => {
    const { client } = await connect()
    const r = await status(client)
    expect(textOf(r)).toBe(
      'Last Sweep 3 h ago (2026-11-26T07:05:00Z). Next in 3h55.\n2/3 Sources ok; failed: cisa-kev (HTTP 503)',
    )
    expect(dataOf(r)).toEqual({
      collectedAt: COLLECTED_AT,
      nextSweep: '2026-11-26T14:00:00.000Z',
      stale: false,
      overdue: false,
      sample: false,
      feedUrl: FEED_URL,
      sources: [
        { id: 'nvd', ok: true, count: 812 },
        { id: 'ghsa', ok: true, count: 190 },
        { id: 'cisa-kev', ok: false, count: 0, error: 'HTTP 503' },
      ],
    })
  })
})
