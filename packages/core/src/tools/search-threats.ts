import * as z from 'zod/v4'
import { isMine } from '../match.ts'
import type { Threat } from '../types.ts'
import { READ_ONLY } from './common.ts'
import type { SweepData, ToolResult } from './data.ts'
import { envelope, envelopeShape, text } from './envelope.ts'
import {
  byRisk,
  categorySchema,
  compactThreatSchema,
  severityRank,
  severitySchema,
  stackInput,
  threatLine,
  toCompact,
  pageCompactThreatSchema,
} from './threats.ts'
import { TRIAGE_STATUSES } from '../triage.ts'
import { lensOf, stackArgError, stackOverride, type UserContext } from './user.ts'

export const searchThreatsInput = z.object({
  query: z
    .string()
    .optional()
    .describe('Free text, matched word by word against the title, product and package'),
  ecosystem: z
    .string()
    .optional()
    .describe('Exact ecosystem, case-insensitive: npm, PyPI, Maven, Go, NuGet, crates.io, …'),
  package: z.string().optional().describe('Exact package name, case-insensitive'),
  category: categorySchema.optional(),
  exploited: z.boolean().optional().describe('Only Exploited Threats (true), or only the others'),
  severity: severitySchema.optional().describe('The minimum severity'),
  mine: z
    .boolean()
    .optional()
    .describe('Only Threats that match `stack` (true), or only the others. Needs `stack`.'),
  publishedSince: z
    .string()
    .regex(/^\d{4}-\d{2}(-\d{2})?$/, 'a date such as 2026-11-01, or a month such as 2026-11')
    .optional()
    .describe('Published on or after this date (YYYY-MM-DD or YYYY-MM)'),
  stack: stackInput,
  limit: z.number().int().min(1).max(100).default(20).describe('At most 100. Default 20.'),
  offset: z.number().int().min(0).default(0).describe('Skip this many, for the next page'),
})

export const searchThreatsOutput = z.object({
  ...envelopeShape,
  total: z.number().describe('How many Threats match, over all pages'),
  offset: z.number(),
  truncated: z.boolean().describe('More match than this page holds'),
  threats: z
    .array(compactThreatSchema)
    .describe(
      'In Risk order: Exploited, then Mine, then an Exploit likelihood of at least 10%, then CVSS, then Exploit likelihood',
    ),
})

export const pageSearchThreatsInput = searchThreatsInput.extend({
  mine: z
    .boolean()
    .optional()
    .describe("Only Threats that match the user's Stack, or `stack` (true), or only the others"),
  status: z
    .enum([...TRIAGE_STATUSES, 'untriaged'])
    .optional()
    .describe("Only Threats with this Triage status from the user, or with none ('untriaged')"),
  stack: stackOverride,
})

export const pageSearchThreatsOutput = searchThreatsOutput.extend({
  threats: z
    .array(pageCompactThreatSchema)
    .describe(
      'In Risk order: Exploited, then Mine, then an Exploit likelihood of at least 10%, then CVSS, then Exploit likelihood',
    ),
})

type PageArgs = z.infer<typeof pageSearchThreatsInput>

export const searchThreatsTool = {
  name: 'search_threats',
  title: 'Search Threats',
  description:
    "Search watchdog's feed of critical Threats by text, package, ecosystem, category, severity, Exploited, or publication date. All filters combine. Results come in Risk order and in pages.",
  inputSchema: searchThreatsInput,
  outputSchema: searchThreatsOutput,
  annotations: READ_ONLY,
} as const

/** A month-only or year-only date counts as its first day. */
const day = (d: string) => (d + '-01-01').slice(0, 10)

/** Why a search with `mine` and no Stack can't be answered, and how to fix the call. */
export const MINE_NEEDS_STACK =
  "`mine` needs the user's Stack: pass `stack` with their Stack entries, or drop `mine`."

export function searchThreats(
  input: z.infer<typeof searchThreatsInput> | PageArgs,
  data: SweepData,
  user?: UserContext,
): ToolResult<z.infer<typeof searchThreatsOutput>> {
  const bad = stackArgError(input.stack)
  if (bad) return { error: bad }
  const lens = lensOf(input.stack, user)
  const args: PageArgs = { ...input, stack: lens.stack ? [...lens.stack] : undefined }
  if (args.mine !== undefined && !args.stack) return { error: MINE_NEEDS_STACK }
  const env = envelope(data)
  const hits = data.threats.filter(matches(args, user)).sort(byRisk(args.stack))
  const page = hits
    .slice(args.offset, args.offset + args.limit)
    .map(t => toCompact(t, data.feedUrl, args.stack, lens.fields))
  const rest = hits.length - args.offset - page.length
  const body = !hits.length
    ? ['No Threat in the feed matches.']
    : !page.length
      ? [`${hits.length} Threats match, all before offset=${args.offset}.`]
      : [
          `${hits.length} Threats match; ${args.offset + 1}–${args.offset + page.length} in Risk order:`,
          ...page.map(threatLine),
          ...(rest > 0
            ? [`${rest} more: call again with offset=${args.offset + page.length}.`]
            : []),
        ]
  return {
    structured: {
      ...env,
      total: hits.length,
      offset: args.offset,
      truncated: rest > 0,
      threats: page,
    },
    text: text(env, data.now, body),
  }
}

function matches(a: PageArgs, user?: UserContext) {
  const words = (a.query ?? '').toLowerCase().split(/\s+/).filter(Boolean)
  const eco = a.ecosystem?.toLowerCase()
  const pkg = a.package?.toLowerCase()
  const min = a.severity ? severityRank(a.severity) : -1
  const since = a.publishedSince && day(a.publishedSince)
  return (t: Threat) => {
    if (words.length) {
      const hay = `${t.title} ${t.product} ${t.pkg}`.toLowerCase()
      if (!words.every(w => hay.includes(w))) return false
    }
    if (eco && t.eco?.toLowerCase() !== eco) return false
    if (pkg && t.pkg.toLowerCase() !== pkg) return false
    if (a.category && t.category !== a.category) return false
    if (a.exploited !== undefined && t.exploited !== a.exploited) return false
    if (severityRank(t.severity) < min) return false
    if (a.mine !== undefined && isMine(t, a.stack!) !== a.mine) return false
    if (since && day(t.published) < since) return false
    if (a.status && user && (user.triage[t.id] ?? 'untriaged') !== a.status) return false
    return true
  }
}
