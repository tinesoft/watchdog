import { readFile } from 'node:fs/promises'
import { basename, isAbsolute, resolve } from 'node:path'
import { registerAppTool } from '@modelcontextprotocol/ext-apps/server'
import type { McpServer } from '@modelcontextprotocol/server'
import {
  type Dep,
  detectFormat,
  type Finding,
  fixNote,
  matchDeps,
  queryOsv,
  readDeps,
  risk,
  SCAN_FORMATS,
  type ScanFormat,
  scanFormatOf,
} from '@watchdog-sec/core'
import * as z from 'zod/v4'
import { USER_AGENT } from '../config.ts'
import { type ToolContext, unreachable } from '../context.ts'
import { envelope, envelopeShape, text } from '../envelope.ts'
import { TIMEOUT_MS } from '../feed.ts'
import { compactThreatSchema, toCompact } from '../threats.ts'
import { SCAN_VIEW } from '../views/uris.ts'
import { hint, READ_ONLY } from './common.ts'

export const MAX_FINDINGS = 100

export const scanInput = z.object({
  paths: z
    .array(z.string().min(1))
    .max(500)
    .optional()
    .describe(
      `Dependency files to read, relative to the server's working directory or absolute. Only these names are read: ${SCAN_FORMATS.join(', ')}. Anything else is skipped unread.`,
    ),
  contents: z
    .array(
      z.object({
        fileName: z
          .string()
          .optional()
          .describe('Its name, such as package-lock.json, to pick the parser'),
        text: z.string().describe("The file's contents"),
      }),
    )
    .max(50)
    .optional()
    .describe('Dependency files passed inline, for when the server cannot read the repo'),
  checkOsv: z
    .boolean()
    .default(false)
    .describe(
      'Also ask OSV.dev about every dependency. This sends package names, ecosystems and versions to api.osv.dev, so only set it when the user agrees. Default false.',
    ),
})

const depSchema = z.object({ name: z.string(), version: z.string(), eco: z.string() })

export const scanOutput = z.object({
  ...envelopeShape,
  files: z
    .array(z.object({ path: z.string(), format: z.string(), deps: z.number() }))
    .describe('The files read, with how many dependencies each held'),
  findings: z
    .array(
      z.object({
        dep: depSchema,
        file: z.string(),
        threats: z.array(compactThreatSchema).describe('In Risk order'),
        target: z.string().describe("The version to upgrade to, or '' when none is known"),
        cmd: z.string().describe("The command that moves to target, or '' when there is none"),
      }),
    )
    .describe(
      'Vulnerable dependencies in Risk order: Exploited, then CVSS. Do the first one first.',
    ),
  osv: z
    .array(z.object({ dep: depSchema, file: z.string(), ids: z.array(z.string()) }))
    .describe("Dependencies OSV.dev knows about that watchdog's feed didn't flag"),
  osvError: z.string().optional().describe('Why the OSV.dev check failed; the Scan still stands'),
  unparsed: z
    .array(z.string())
    .describe(
      'Files skipped: not a Scan format, missing, or not parseable. They were not read, or not understood.',
    ),
  truncated: z.boolean().describe(`More than ${MAX_FINDINGS} findings: these are the top ones`),
})

export const scanConfig = {
  title: 'Scan dependencies',
  description:
    "Scan a project's dependency files against watchdog's feed and get a fix plan: each vulnerable dependency, its Threats, the version to upgrade to, and the command. Pass `paths` (preferred: the server reads the files) or `contents`, not both.",
  inputSchema: scanInput,
  outputSchema: scanOutput,
  annotations: READ_ONLY,
}

interface Read {
  label: string
  format: ScanFormat
  deps: Dep[]
}
type Skipped = { label: string; why: 'not a Scan format' | 'not found' | 'not parseable' }

export function scanHandler(ctx: ToolContext) {
  return async (args: z.infer<typeof scanInput>) => {
    if (!!args.paths === !!args.contents)
      return hint(
        'Pass exactly one of `paths` (files the server reads, preferred) or `contents` (files inline).',
      )
    let feed
    try {
      feed = await ctx.feed.read()
    } catch (err) {
      return unreachable(err)
    }
    const now = ctx.deps.now()
    const env = envelope(feed, ctx.feed.feedUrl, now)
    const read: Read[] = []
    const skipped: Skipped[] = []
    if (args.paths) await readPaths(ctx, args.paths, read, skipped)
    else
      args.contents!.forEach((c, i) => {
        const label = c.fileName ?? `contents[${i}]`
        const deps = readDeps(c.text, c.fileName)
        const format = detectFormat(c.text, c.fileName)
        if (deps && format) read.push({ label, format, deps })
        else skipped.push({ label, why: 'not parseable' })
      })

    const all: (Finding & { file: string })[] = read
      .flatMap(f => matchDeps(f.deps, feed.snap.threats.items).map(x => ({ ...x, file: f.label })))
      .sort((a, b) => risk(b.threats[0]!, false) - risk(a.threats[0]!, false))
    const findings = all.slice(0, MAX_FINDINGS)
    const flagged = new Set(all.map(f => key(f.dep)))

    let osv: { dep: Dep; file: string; ids: string[] }[] = []
    let osvError: string | undefined
    if (args.checkOsv) {
      const fileOf = new Map<string, string>()
      for (const f of read)
        for (const d of f.deps) if (!fileOf.has(key(d))) fileOf.set(key(d), f.label)
      const deps = [...fileOf.keys()].map(k => depOf(read, k))
      try {
        osv = (await queryOsv(deps, osvFetch(ctx)))
          .filter(h => !flagged.has(key(h.dep)))
          .map(h => ({ dep: h.dep, file: fileOf.get(key(h.dep))!, ids: h.ids }))
      } catch (err) {
        osvError = /^OSV answered \d+$/.test((err as Error).message)
          ? (err as Error).message.replace('OSV', 'OSV.dev')
          : 'OSV.dev could not be reached'
      }
    }

    const structured = {
      ...env,
      files: read.map(f => ({ path: f.label, format: f.format, deps: f.deps.length })),
      findings: findings.map(f => ({
        dep: plain(f.dep),
        file: f.file,
        threats: f.threats.map(t => toCompact(t, ctx.feed.feedUrl)),
        target: f.target,
        cmd: f.cmd,
      })),
      osv: osv.map(h => ({ ...h, dep: plain(h.dep) })),
      ...(osvError ? { osvError } : {}),
      unparsed: skipped.map(s => s.label),
      truncated: all.length > findings.length,
    }
    return {
      content: [
        {
          type: 'text' as const,
          text: text(env, now, scanText(read, findings, all.length, osv, osvError, skipped)),
        },
      ],
      structuredContent: structured,
    }
  }
}

export function registerScanDependencies(server: McpServer, ctx: ToolContext): void {
  registerAppTool(
    server,
    'scan_dependencies',
    { ...scanConfig, _meta: { ui: { resourceUri: SCAN_VIEW } } },
    scanHandler(ctx),
  )
}

/** Reads only files whose name is a Scan format; never echoes a file's contents. */
async function readPaths(ctx: ToolContext, paths: string[], read: Read[], skipped: Skipped[]) {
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
}

function osvFetch(ctx: ToolContext): typeof fetch {
  return ((url: string | URL, init?: RequestInit) =>
    ctx.deps.fetch(url, {
      ...init,
      headers: { ...(init?.headers as Record<string, string>), 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(ctx.deps.timeoutMs ?? TIMEOUT_MS),
    })) as typeof fetch
}

const key = (d: Dep) => `${d.eco}:${d.name}@${d.version}`
const plain = (d: Dep) => ({ name: d.name, version: d.version, eco: d.eco })
function depOf(read: Read[], k: string): Dep {
  for (const f of read) for (const d of f.deps) if (key(d) === k) return plain(d) as Dep
  throw new Error('unreachable')
}

function scanText(
  read: Read[],
  findings: (Finding & { file: string })[],
  total: number,
  osv: { dep: Dep; file: string; ids: string[] }[],
  osvError: string | undefined,
  skipped: Skipped[],
): string[] {
  const deps = read.reduce((n, f) => n + f.deps.length, 0)
  const lines: string[] = []
  if (osvError)
    lines.push(`⚠ The OSV.dev check failed (${osvError}); this is watchdog's feed alone.`)
  lines.push(
    `Scanned ${read.length} file${read.length === 1 ? '' : 's'}, ${deps} dependenc${deps === 1 ? 'y' : 'ies'}.`,
  )
  // One line per dependency, even when several files hold it.
  const groups = new Map<string, (Finding & { file: string })[]>()
  for (const f of findings) groups.set(key(f.dep), [...(groups.get(key(f.dep)) ?? []), f])
  if (!groups.size) lines.push("Clean: no dependency matches a Threat in watchdog's feed.")
  else {
    const exploited = [...groups.values()].filter(g => g[0]!.threats.some(t => t.exploited)).length
    lines.push(
      `${groups.size} vulnerable${exploited ? `, ${exploited} with an Exploited Threat` : ''}. In Risk order, do number 1 first:`,
    )
    let n = 0
    for (const g of groups.values()) {
      const f = g[0]!
      const top = f.threats[0]!
      const note = f.cmd ? fixNote({ eco: f.dep.eco, pkg: f.dep.name }, f.target, f.dep.format) : ''
      const fix = f.cmd ? `fix: ${f.cmd}${note ? ` (${note})` : ''}` : 'fix: none known'
      lines.push(
        `${++n}. ${f.dep.name} ${f.dep.version} (${f.dep.eco}) → ${f.threats.length} Threat${f.threats.length === 1 ? '' : 's'}, top ${top.id} ${top.cvss.toFixed(1)}${top.exploited ? ' Exploited' : ''} · ${fix} · in ${g.map(x => x.file).join(', ')}`,
      )
    }
    if (total > findings.length)
      lines.push(
        `${total - findings.length} more findings left out: these are the top ${findings.length}.`,
      )
  }
  if (osv.length) {
    lines.push("Also known to OSV.dev, not in watchdog's feed:")
    for (const h of osv)
      lines.push(
        `- ${h.dep.name} ${h.dep.version} (${h.dep.eco}): ${h.ids.slice(0, 10).join(', ')}${h.ids.length > 10 ? `, and ${h.ids.length - 10} more` : ''}`,
      )
  }
  if (skipped.length)
    lines.push(`Skipped: ${skipped.map(s => `${s.label} (${s.why})`).join(', ')}.`)
  return lines
}
