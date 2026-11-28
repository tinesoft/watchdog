import type { McpServer } from '@modelcontextprotocol/server'
import { isMine, type Threat } from '@watchdog-sec/core'
import * as z from 'zod/v4'
import { type ToolContext, unreachable } from '../context.ts'
import { envelope, envelopeShape, text } from '../envelope.ts'
import {
  byRisk,
  categorySchema,
  compactThreatSchema,
  severityRank,
  severitySchema,
  stackInput,
  threatLine,
  toCompact,
} from '../threats.ts'
import { hint, READ_ONLY } from './common.ts'

const input = z.object({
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

const output = z.object({
  ...envelopeShape,
  total: z.number().describe('How many Threats match, over all pages'),
  offset: z.number(),
  truncated: z.boolean().describe('More match than this page holds'),
  threats: z.array(compactThreatSchema).describe('In Risk order: Exploited, then Mine, then CVSS'),
})

/** A month-only or year-only date counts as its first day. */
const day = (d: string) => (d + '-01-01').slice(0, 10)

export function registerSearchThreats(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    'search_threats',
    {
      title: 'Search Threats',
      description:
        "Search watchdog's feed of critical Threats by text, package, ecosystem, category, severity, Exploited, or publication date. All filters combine. Results come in Risk order and in pages.",
      inputSchema: input,
      outputSchema: output,
      annotations: READ_ONLY,
    },
    async args => {
      if (args.mine !== undefined && !args.stack)
        return hint(
          "`mine` needs the user's Stack: pass `stack` with the terms they track, or drop `mine`.",
        )
      let read
      try {
        read = await ctx.feed.read()
      } catch (err) {
        return unreachable(err)
      }
      const now = ctx.deps.now()
      const env = envelope(read, ctx.feed.feedUrl, now)
      const hits = read.snap.threats.items.filter(matches(args)).sort(byRisk(args.stack))
      const page = hits
        .slice(args.offset, args.offset + args.limit)
        .map(t => toCompact(t, ctx.feed.feedUrl, args.stack))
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
        content: [{ type: 'text' as const, text: text(env, now, body) }],
        structuredContent: {
          ...env,
          total: hits.length,
          offset: args.offset,
          truncated: rest > 0,
          threats: page,
        },
      }
    },
  )
}

function matches(a: z.infer<typeof input>) {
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
    return true
  }
}
