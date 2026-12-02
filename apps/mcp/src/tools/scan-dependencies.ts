import { readFile } from 'node:fs/promises'
import { basename, isAbsolute, resolve } from 'node:path'
import { registerAppTool } from '@modelcontextprotocol/ext-apps/server'
import type { McpServer } from '@modelcontextprotocol/server'
import { type Dep, queryOsv, readDeps, scanFormatOf } from '@watchdog-sec/core'
import {
  depKey,
  matchFiles,
  type OsvFinding,
  plainDep,
  readContents,
  scanArgsError,
  type ScanInput,
  type ScannedFile,
  scanResult,
  scanTool,
  type SkippedFile,
} from '@watchdog-sec/core/tools'
import { USER_AGENT } from '../config.ts'
import { type ToolContext, unreachable } from '../context.ts'
import { TIMEOUT_MS } from '../feed.ts'
import { SCAN_VIEW } from '../views/uris.ts'
import { hint, sweepData } from './common.ts'

/**
 * The shared Scan, plus what only the server does: reading `paths` from disk and asking OSV.dev.
 */
export function scanHandler(ctx: ToolContext) {
  return async (args: ScanInput) => {
    const bad = scanArgsError(args)
    if (bad) return hint(bad)
    let feed
    try {
      feed = await ctx.feed.read()
    } catch (err) {
      return unreachable(err)
    }
    const data = sweepData(feed, ctx.feed.feedUrl, ctx.deps.now())
    const { read, skipped } = args.paths
      ? await readPaths(ctx, args.paths)
      : readContents(args.contents!)
    const all = matchFiles(read, data.threats)

    let osv: OsvFinding[] = []
    let osvError: string | undefined
    if (args.checkOsv) {
      const flagged = new Set(all.map(f => depKey(f.dep)))
      // Each dependency once, with the first file that holds it.
      const fileOf = new Map<string, { dep: Dep; file: string }>()
      for (const f of read)
        for (const d of f.deps)
          if (!fileOf.has(depKey(d)))
            fileOf.set(depKey(d), { dep: plainDep(d) as Dep, file: f.label })
      const deps = [...fileOf.values()].map(x => x.dep)
      try {
        osv = (await queryOsv(deps, osvFetch(ctx)))
          .filter(h => !flagged.has(depKey(h.dep)))
          .map(h => ({ dep: h.dep, file: fileOf.get(depKey(h.dep))!.file, ids: h.ids }))
      } catch (err) {
        osvError = /^OSV answered \d+$/.test((err as Error).message)
          ? (err as Error).message.replace('OSV', 'OSV.dev')
          : 'OSV.dev could not be reached'
      }
    }

    const r = scanResult(data, read, skipped, all, osv, osvError)
    return { content: [{ type: 'text' as const, text: r.text }], structuredContent: r.structured }
  }
}

export function registerScanDependencies(server: McpServer, ctx: ToolContext): void {
  const { name, ...config } = scanTool
  registerAppTool(
    server,
    name,
    { ...config, _meta: { ui: { resourceUri: SCAN_VIEW } } },
    scanHandler(ctx),
  )
}

/** Reads only files whose name is a Scan format; never echoes a file's contents. */
async function readPaths(ctx: ToolContext, paths: string[]) {
  const read: ScannedFile[] = []
  const skipped: SkippedFile[] = []
  for (const p of paths) {
    const format = scanFormatOf(basename(p))
    if (!format) {
      skipped.push({ label: p, why: 'not a Scan format' })
      continue
    }
    let body: string
    try {
      const load = ctx.deps.readFile ?? ((f: string) => readFile(f, 'utf8'))
      body = await load(isAbsolute(p) ? p : resolve(ctx.deps.cwd, p))
    } catch {
      skipped.push({ label: p, why: 'not found' })
      continue
    }
    const deps = readDeps(body, basename(p))
    if (deps) read.push({ label: p, format, deps })
    else skipped.push({ label: p, why: 'not parseable' })
  }
  return { read, skipped }
}

function osvFetch(ctx: ToolContext): typeof fetch {
  return ((url: string | URL, init?: RequestInit) =>
    ctx.deps.fetch(url, {
      ...init,
      headers: { ...(init?.headers as Record<string, string>), 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(ctx.deps.timeoutMs ?? TIMEOUT_MS),
    })) as typeof fetch
}
