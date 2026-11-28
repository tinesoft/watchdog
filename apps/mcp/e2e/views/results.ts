/** Tool results for the view tests, made by the real tool handlers over the fixture feed. */
import type { CallToolResult } from '@modelcontextprotocol/client'
import type { Threat } from '@watchdog-sec/core'
import { feedOf, type ServerDeps } from '../../src/context.ts'
import { getThreatHandler } from '../../src/tools/get-threat.ts'
import { scanHandler } from '../../src/tools/scan-dependencies.ts'
import { type Files, sweptFiles } from '../../tests/fixtures.ts'

export const NOW = '2026-11-26T10:05:00Z'

function serve(files: Files): typeof fetch {
  return (async (input: URL | string) => {
    const name = new URL(String(input)).pathname.split('/').pop()!.replace('.json', '')
    const body = files[name as keyof Files]
    return body ? Response.json(body) : new Response('', { status: 404 })
  }) as typeof fetch
}

export type Edge = 'normal' | 'stale' | 'overdue'

/** A context whose feed answers once, then fails (for stale), at a time that may be overdue. */
async function context(edge: Edge, files = sweptFiles(), osv?: (body: string) => Response) {
  let fail = false
  let now = new Date(edge === 'overdue' ? '2026-11-27T15:00:00Z' : NOW)
  const ok = serve(files)
  const deps: ServerDeps = {
    fetch: (async (u: URL, i: RequestInit) => {
      if (String(u).startsWith('https://api.osv.dev/')) return osv!(String(i.body))
      return fail ? Promise.reject(new TypeError('down')) : ok(u, i)
    }) as typeof fetch,
    now: () => now,
    cwd: process.cwd(),
    feedUrl: 'https://tinesoft.github.io/watchdog/data/',
  }
  const ctx = { deps, feed: feedOf(deps) }
  await ctx.feed.read()
  if (edge === 'stale') {
    fail = true
    now = new Date(now.getTime() + 11 * 60_000)
  }
  return ctx
}

export async function threatResult(
  id: string,
  edge: Edge = 'normal',
  threats?: Threat[],
): Promise<CallToolResult> {
  const ctx = await context(edge, threats ? sweptFiles(undefined, threats) : undefined)
  return (await getThreatHandler(ctx)({ id })) as CallToolResult
}

/** A repo with several npm findings, an Exploited Maven one and a Go one. */
export const REPO = [
  {
    fileName: 'package-lock.json',
    text: JSON.stringify({
      lockfileVersion: 3,
      packages: {
        '': {},
        'node_modules/next': { version: '14.1.0' },
        'node_modules/follow-redirects': { version: '1.15.5' },
        'node_modules/@modelcontextprotocol/inspector': { version: '0.13.0' },
        'node_modules/axios': { version: '0.21.1' },
      },
    }),
  },
  {
    fileName: 'services/api/pom.xml',
    text: '<project><dependencies><dependency><groupId>org.apache.logging.log4j</groupId><artifactId>log4j-core</artifactId><version>2.14.1</version></dependency></dependencies></project>',
  },
  { fileName: 'tools/go.mod', text: 'module example.com/tools\n\ngo 1.22.3\n' },
]

export async function scanResult(
  opts: {
    edge?: Edge
    contents?: { fileName?: string; text: string }[]
    osv?: 'hits' | 'fail'
  } = {},
): Promise<CallToolResult> {
  const osv =
    opts.osv === 'fail'
      ? () => new Response('', { status: 503 })
      : (body: string) =>
          Response.json({
            results: (JSON.parse(body) as { queries: { package: { name: string } }[] }).queries.map(
              q => (q.package.name === 'axios' ? { vulns: [{ id: 'GHSA-wf5p-g6vw-rhxx' }] } : {}),
            ),
          })
  const ctx = await context(opts.edge ?? 'normal', undefined, osv)
  return (await scanHandler(ctx)({
    contents: opts.contents ?? REPO,
    checkOsv: !!opts.osv,
  })) as CallToolResult
}
