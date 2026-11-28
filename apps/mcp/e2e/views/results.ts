/** Tool results for the view tests, made by the real tool handlers over the fixture feed. */
import type { CallToolResult } from '@modelcontextprotocol/client'
import type { Threat } from '@watchdog-sec/core'
import { feedOf, type ServerDeps } from '../../src/context.ts'
import { getThreatHandler } from '../../src/tools/get-threat.ts'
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
async function context(edge: Edge, files = sweptFiles()) {
  let fail = false
  let now = new Date(edge === 'overdue' ? '2026-11-27T15:00:00Z' : NOW)
  const ok = serve(files)
  const deps: ServerDeps = {
    fetch: ((u: URL, i: RequestInit) =>
      fail ? Promise.reject(new TypeError('down')) : ok(u, i)) as typeof fetch,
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
