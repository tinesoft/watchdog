import * as z from 'zod/v4'
import { fixNote } from '../fixcmd.ts'
import { queryOsv } from '../osv.ts'
import {
  byTopRisk,
  type Dep,
  type Finding,
  matchDeps,
  readScan,
  SCAN_NAMES,
  type ScanFormat,
  type UnconfirmedMatch,
  unconfirmedDeps,
} from '../scan.ts'
import type { NotChecked } from '../scan-sbom.ts'
import type { Threat } from '../types.ts'
import { READ_ONLY } from './common.ts'
import type { SweepData, ToolResult } from './data.ts'
import { type Envelope, envelope, envelopeShape, text } from './envelope.ts'
import { compactThreatSchema, pageCompactThreatSchema, toCompact } from './threats.ts'
import { type Lens, lensOf, type UserContext } from './user.ts'

export const MAX_FINDINGS = 100
export const MAX_UNCONFIRMED = 50

export const scanInput = z.object({
  paths: z
    .array(z.string().min(1))
    .max(500)
    .optional()
    .describe(
      `Dependency files to read, relative to the server's working directory or absolute. Only these names are read: ${SCAN_NAMES.join(', ')}. Anything else is skipped unread.`,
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
  unconfirmed: z
    .array(
      z.object({
        dep: depSchema,
        file: z.string(),
        threats: z
          .array(compactThreatSchema)
          .describe('In Risk order. Check `fixed` against the version by hand'),
      }),
    )
    .describe(
      `Dependencies whose package a Threat names, but whose affected versions are unknown, so the version could not be checked: Unconfirmed, not findings, and with no command. In Risk order, at most ${MAX_UNCONFIRMED}.`,
    ),
  unconfirmedTotal: z
    .number()
    .describe(
      'How many dependencies have Unconfirmed Threats, including any left out of `unconfirmed`',
    ),
  notChecked: z
    .array(
      z.object({
        file: z.string(),
        count: z.number().describe('How many components the Scan could not check'),
        reasons: z
          .record(z.string(), z.number())
          .describe(
            "How many for each reason: a package-URL type the Scan doesn't support (such as deb or rpm), 'no version' or 'no package URL'",
          ),
      }),
    )
    .describe(
      'SBOM components the Scan could not check, per file. Empty for lockfiles and manifests.',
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

/** The page's Scan: files the agent passes, each with its name. No paths, no OSV.dev (ADR 0001). */
export const pageScanInput = z.object({
  contents: z
    .array(
      z.object({
        fileName: z
          .string()
          .min(1)
          .describe(`Its name, to pick the parser: ${SCAN_NAMES.join(', ')}`),
        text: z.string().describe("The file's contents"),
      }),
    )
    .min(1)
    .max(50)
    .describe('The dependency files to Scan, as the user gave them'),
})

export const pageScanOutput = scanOutput.omit({ osv: true, osvError: true }).extend({
  findings: z
    .array(
      scanOutput.shape.findings.element.extend({
        threats: z.array(pageCompactThreatSchema).describe('In Risk order'),
      }),
    )
    .describe(scanOutput.shape.findings.description!),
  unconfirmed: z
    .array(
      scanOutput.shape.unconfirmed.element.extend({
        threats: z.array(pageCompactThreatSchema).describe('In Risk order'),
      }),
    )
    .describe(scanOutput.shape.unconfirmed.description!),
})

export const scanTool = {
  name: 'scan_dependencies',
  title: 'Scan dependencies',
  description:
    "Scan a project's dependency files against watchdog's feed and get a fix plan: each vulnerable dependency, its Threats, the version to upgrade to, and the command. Pass `paths` (preferred: the server reads the files) or `contents`, not both.",
  inputSchema: scanInput,
  outputSchema: scanOutput,
  annotations: READ_ONLY,
} as const

export type ScanInput = z.infer<typeof scanInput>
export type ScanOutput = z.infer<typeof scanOutput>
export type PageScanInput = z.infer<typeof pageScanInput>
export type PageScanOutput = z.infer<typeof pageScanOutput>

/** A dependency file that was read and parsed. */
export interface ScannedFile {
  label: string
  format: ScanFormat
  deps: Dep[]
  /** Components the Scan could not check, by reason: empty for lockfiles and manifests. */
  notChecked: NotChecked
}
/** A file left out of the Scan, and why. */
export interface SkippedFile {
  label: string
  why: 'not a Scan format' | 'not found' | 'not parseable'
}
/** A dependency OSV.dev knows about that the feed didn't flag. */
export interface OsvFinding {
  dep: Dep
  file: string
  ids: string[]
}
type FileFinding = Finding & { file: string }
type FileUnconfirmed = UnconfirmedMatch & { file: string }

/** The call's arguments are a valid combination, or how to fix them. */
export function scanArgsError(args: ScanInput): string | null {
  return !!args.paths === !!args.contents
    ? 'Pass exactly one of `paths` (files the server reads, preferred) or `contents` (files inline).'
    : null
}

/** Parses files passed inline; a file no parser understands is skipped. */
export function readContents(contents: NonNullable<ScanInput['contents']>) {
  const read: ScannedFile[] = []
  const skipped: SkippedFile[] = []
  contents.forEach((c, i) => {
    const label = c.fileName ?? `contents[${i}]`
    const r = readScan(c.text, c.fileName)
    if (r) read.push({ label, ...r })
    else skipped.push({ label, why: 'not parseable' })
  })
  return { read, skipped }
}

/** Every vulnerable dependency in the files, in Risk order. */
export function matchFiles(read: ScannedFile[], threats: Threat[]): FileFinding[] {
  return read
    .flatMap(f => matchDeps(f.deps, threats).map(x => ({ ...x, file: f.label })))
    .sort(byTopRisk)
}

/** Every dependency with Unconfirmed Threats in the files, in Risk order. */
export function unconfirmedFiles(read: ScannedFile[], threats: Threat[]): FileUnconfirmed[] {
  return read
    .flatMap(f => unconfirmedDeps(f.deps, threats).map(x => ({ ...x, file: f.label })))
    .sort(byTopRisk)
}

export const depKey = (d: Dep) => `${d.eco}:${d.name}@${d.version}`
export const plainDep = (d: Dep) => ({ name: d.name, version: d.version, eco: d.eco })

/**
 * OSV.dev's answer for the files' dependencies, less those the feed already flagged: each
 * dependency asked once, with the first file that holds it. The caller's own request (ADR 0001),
 * made only when the user asks; a failed one gives `osvError` and the Scan still stands.
 */
export async function askOsv(
  read: ScannedFile[],
  all: FileFinding[],
  fetchFn: typeof fetch = fetch,
): Promise<{ osv: OsvFinding[]; osvError?: string }> {
  const flagged = new Set(all.map(f => depKey(f.dep)))
  const fileOf = new Map<string, { dep: Dep; file: string }>()
  for (const f of read)
    for (const d of f.deps)
      if (!fileOf.has(depKey(d))) fileOf.set(depKey(d), { dep: plainDep(d) as Dep, file: f.label })
  try {
    const hits = await queryOsv(
      [...fileOf.values()].map(x => x.dep),
      fetchFn,
    )
    return {
      osv: hits
        .filter(h => !flagged.has(depKey(h.dep)))
        .map(h => ({ dep: h.dep, file: fileOf.get(depKey(h.dep))!.file, ids: h.ids })),
    }
  } catch (err) {
    return {
      osv: [],
      osvError: /^OSV answered \d+$/.test((err as Error).message)
        ? (err as Error).message.replace('OSV', 'OSV.dev')
        : 'OSV.dev could not be reached',
    }
  }
}

/** The OSV.dev step for files passed inline, after their Scan: see `askOsv`. */
export function askOsvAbout(
  contents: NonNullable<ScanInput['contents']>,
  threats: Threat[],
  fetchFn: typeof fetch = fetch,
): Promise<{ osv: OsvFinding[]; osvError?: string }> {
  const { read } = readContents(contents)
  return askOsv(read, matchFiles(read, threats), fetchFn)
}

/** The Scan's result from the files read, their findings and, when asked, OSV.dev's answer. */
export function scanResult(
  data: SweepData,
  read: ScannedFile[],
  skipped: SkippedFile[],
  all: FileFinding[],
  osv: OsvFinding[] = [],
  osvError?: string,
  lens?: Lens,
): { structured: ScanOutput; text: string } {
  const env: Envelope = envelope(data)
  const findings = all.slice(0, MAX_FINDINGS)
  const allUnconfirmed = unconfirmedFiles(read, data.threats)
  const unconfirmed = allUnconfirmed.slice(0, MAX_UNCONFIRMED)
  const compact = (t: Threat) => toCompact(t, data.feedUrl, lens?.stack, lens?.fields)
  return {
    structured: {
      ...env,
      files: read.map(f => ({ path: f.label, format: f.format, deps: f.deps.length })),
      findings: findings.map(f => ({
        dep: plainDep(f.dep),
        file: f.file,
        threats: f.threats.map(compact),
        target: f.target,
        cmd: f.cmd,
      })),
      unconfirmed: unconfirmed.map(u => ({
        dep: plainDep(u.dep),
        file: u.file,
        threats: u.threats.map(compact),
      })),
      unconfirmedTotal: allUnconfirmed.length,
      notChecked: read.flatMap(f => {
        const count = notCheckedCount(f.notChecked)
        return count ? [{ file: f.label, count, reasons: f.notChecked }] : []
      }),
      osv: osv.map(h => ({ ...h, dep: plainDep(h.dep) })),
      ...(osvError ? { osvError } : {}),
      unparsed: skipped.map(s => s.label),
      truncated: all.length > findings.length,
    },
    text: text(
      env,
      data.now,
      scanText({
        read,
        findings,
        total: all.length,
        unconfirmed: allUnconfirmed.length,
        osv,
        osvError,
        skipped,
      }),
    ),
  }
}

/** The page's Scan: the user's fields on every Threat, and no OSV.dev fields at all. */
function pageScan(
  args: PageScanInput,
  data: SweepData,
  user: UserContext,
): ToolResult<PageScanOutput> {
  const { read, skipped } = readContents(args.contents)
  const all = matchFiles(read, data.threats)
  const r = scanResult(data, read, skipped, all, [], undefined, lensOf(undefined, user))
  // Parsing drops the OSV.dev fields, which the page's output doesn't have.
  return { structured: pageScanOutput.parse(r.structured), text: r.text }
}

/** The Scan of files passed inline. Reads no paths and asks no OSV.dev: both are the caller's I/O. */
export function scanDependencies(
  args: ScanInput | PageScanInput,
  data: SweepData,
  user?: UserContext,
): ToolResult<ScanOutput> | ToolResult<PageScanOutput> {
  if (user) return pageScan(args as PageScanInput, data, user)
  args = args as ScanInput
  const bad = scanArgsError(args)
  if (bad) return { error: bad }
  if (args.paths) return { error: 'This Scan reads no files: pass their `contents` instead.' }
  if (args.checkOsv)
    return { error: 'This Scan cannot ask OSV.dev: call again without `checkOsv`.' }
  const { read, skipped } = readContents(args.contents!)
  return scanResult(data, read, skipped, matchFiles(read, data.threats))
}

function scanText({
  read,
  findings,
  total,
  unconfirmed,
  osv,
  osvError,
  skipped,
}: {
  read: ScannedFile[]
  findings: FileFinding[]
  /** Every finding, including those left out of `findings`. */
  total: number
  unconfirmed: number
  osv: OsvFinding[]
  osvError: string | undefined
  skipped: SkippedFile[]
}): string[] {
  const deps = read.reduce((n, f) => n + f.deps.length, 0)
  const lines: string[] = []
  if (osvError)
    lines.push(`⚠ The OSV.dev check failed (${osvError}); this is watchdog's feed alone.`)
  lines.push(
    `Scanned ${read.length} file${read.length === 1 ? '' : 's'}, ${deps} dependenc${deps === 1 ? 'y' : 'ies'}.`,
  )
  // One line per dependency, even when several files hold it.
  const groups = new Map<string, FileFinding[]>()
  for (const f of findings) groups.set(depKey(f.dep), [...(groups.get(depKey(f.dep)) ?? []), f])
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
  if (unconfirmed) lines.push(`${unconfirmed} Unconfirmed: affected versions unknown.`)
  const notChecked = notCheckedLine(read.map(f => f.notChecked))
  if (notChecked) lines.push(notChecked)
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

/**
 * One line for the components the Scan could not check, with its breakdown, most first: "450
 * components not checked: 412 deb · 30 rpm · 8 no version." '' when there are none.
 */
const notCheckedCount = (nc: NotChecked) => Object.values(nc).reduce((n, x) => n + x, 0)

/** Every component in the files: the dependencies the Scan checks and those it could not. */
export function componentCount(read: ScannedFile[]): number {
  return read.reduce((n, f) => n + f.deps.length + notCheckedCount(f.notChecked), 0)
}

export function notCheckedLine(perFile: NotChecked[]): string {
  const all = new Map<string, number>()
  for (const f of perFile)
    for (const [why, n] of Object.entries(f)) all.set(why, (all.get(why) ?? 0) + n)
  const total = [...all.values()].reduce((n, x) => n + x, 0)
  if (!total) return ''
  const breakdown = [...all]
    .sort((a, b) => b[1] - a[1])
    .map(([why, n]) => `${n} ${why}`)
    .join(' · ')
  return `${total} component${total === 1 ? '' : 's'} not checked: ${breakdown}.`
}
