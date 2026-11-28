import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { createMcpHandler } from '@modelcontextprotocol/server'
import { afterEach } from 'vitest'
import { createServer, type ServerDeps } from '../src/server.ts'
import { FEED_URL, type Files, sweptFiles } from './fixtures.ts'

export { COLLECTED_AT, FEED_URL, sweptFiles } from './fixtures.ts'

export interface Request {
  name: string
  ifNoneMatch: string | null
  userAgent: string | null
}

/**
 * The published feed behind an injected fetch. Each file's ETag is its content, so a file that
 * didn't change answers 304. Set `fail` to make every request throw, or `hold` to park them.
 */
export function fakeFeed(files: Files = sweptFiles()) {
  const requests: Request[] = []
  const state = {
    files,
    requests,
    fail: false as boolean | ((name: string) => boolean),
    hold: null as Promise<void> | null,
    fetch: (async (input: URL | string, init?: RequestInit) => {
      const url = new URL(String(input))
      const name = url.pathname
        .split('/')
        .pop()!
        .replace(/\.json$/, '')
      const headers = new Headers(init?.headers)
      requests.push({
        name,
        ifNoneMatch: headers.get('if-none-match'),
        userAgent: headers.get('user-agent'),
      })
      if (state.hold) await state.hold
      if (state.fail === true || (typeof state.fail === 'function' && state.fail(name)))
        throw new TypeError('fetch failed')
      const body = state.files[name as keyof Files]
      if (body === undefined || body === null) return new Response('Not found', { status: 404 })
      const json = JSON.stringify(body)
      const etag = `"${hash(json)}"`
      if (headers.get('if-none-match') === etag) return new Response(null, { status: 304 })
      return new Response(json, { headers: { etag, 'content-type': 'application/json' } })
    }) as typeof fetch,
    names: () => requests.map(r => r.name),
  }
  return state
}

function hash(s: string): string {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0
  return (h >>> 0).toString(16)
}

/** A clock the test moves by hand. */
export function clock(start = '2026-11-26T10:05:00Z') {
  let t = new Date(start).getTime()
  return {
    now: () => new Date(t),
    advance: (ms: number) => void (t += ms),
    set: (iso: string) => void (t = new Date(iso).getTime()),
  }
}

const open: (() => Promise<void>)[] = []
afterEach(async () => {
  while (open.length) await open.pop()!()
})

/** A real Client on the 2026-07-28 era, talking to createServer through createMcpHandler. */
export async function connect(
  opts: {
    feed?: ReturnType<typeof fakeFeed>
    time?: ReturnType<typeof clock>
  } & Partial<ServerDeps> = {},
) {
  const { feed = fakeFeed(), time = clock(), ...over } = opts
  const deps: ServerDeps = {
    fetch: feed.fetch,
    now: time.now,
    cwd: process.cwd(),
    feedUrl: FEED_URL,
    ...over,
  }
  const handler = createMcpHandler(() => createServer(deps))
  const client = new Client(
    { name: 'watchdog-tests', version: '1.0.0' },
    { versionNegotiation: { mode: 'auto' } },
  )
  await client.connect(
    new StreamableHTTPClientTransport(new URL('http://localhost/mcp'), {
      fetch: (url, init) => handler.fetch(new Request(url, init)),
    }),
  )
  open.push(async () => {
    await client.close()
    await handler.close()
  })
  return { client, feed, time, deps }
}

type Result = Awaited<ReturnType<Client['callTool']>>

/** The text of a tool result. */
export const textOf = (r: Result): string =>
  (r.content as { type: string; text?: string }[])
    .map(c => (c.type === 'text' ? c.text : ''))
    .join('\n')

/** The structured content of a tool result. */
export const dataOf = <T = Record<string, unknown>>(r: Result): T => r.structuredContent as T
