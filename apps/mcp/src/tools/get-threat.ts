import { registerAppTool } from '@modelcontextprotocol/ext-apps/server'
import type { McpServer } from '@modelcontextprotocol/server'
import { THREAT_VIEW } from '../views/uris.ts'
import * as z from 'zod/v4'
import { type ToolContext, unreachable } from '../context.ts'
import { envelope, envelopeShape, text } from '../envelope.ts'
import { type FullThreat, fullThreatSchema, stackInput, threatLine, toFull } from '../threats.ts'
import { READ_ONLY } from './common.ts'

export const getThreatInput = z.object({
  id: z
    .string()
    .min(1)
    .describe('The Threat id, usually a CVE such as CVE-2021-44228. Case-insensitive.'),
  stack: stackInput,
})
export const getThreatOutput = z.object({
  ...envelopeShape,
  threat: z
    .union([fullThreatSchema, z.null()])
    .describe("The Threat, or null when the feed doesn't list it"),
})

export const getThreatConfig = {
  title: 'Get a Threat',
  description:
    "One Threat from watchdog's feed by its id (a CVE): severity, whether it is Exploited, the affected and fixed versions, the commands that fix it, the KEV required action, and the Advisories and Field reports about it.",
  inputSchema: getThreatInput,
  outputSchema: getThreatOutput,
  annotations: READ_ONLY,
}

const CVE = /^CVE-\d{4}-\d{4,}$/i

export function getThreatHandler(ctx: ToolContext) {
  return async ({ id, stack }: z.infer<typeof getThreatInput>) => {
    let read
    try {
      read = await ctx.feed.read()
    } catch (err) {
      return unreachable(err)
    }
    const now = ctx.deps.now()
    const env = envelope(read, ctx.feed.feedUrl, now)
    const wanted = id.trim().toUpperCase()
    const hit = read.snap.threats.items.find(t => t.id.toUpperCase() === wanted)
    const threat = hit ? toFull(hit, read.snap.reports.items, ctx.feed.feedUrl, stack) : null
    const body = threat
      ? threatText(threat)
      : [
          `watchdog's feed doesn't list ${id.trim()}.`,
          ...(CVE.test(wanted)
            ? []
            : ['watchdog keys Threats by CVE where one exists; try the CVE.']),
        ]
    return {
      content: [{ type: 'text' as const, text: text(env, now, body) }],
      structuredContent: { ...env, threat },
    }
  }
}

export function registerGetThreat(server: McpServer, ctx: ToolContext): void {
  registerAppTool(
    server,
    'get_threat',
    { ...getThreatConfig, _meta: { ui: { resourceUri: THREAT_VIEW } } },
    getThreatHandler(ctx),
  )
}

function threatText(t: FullThreat): string[] {
  const lines = [threatLine(t), `Published ${t.published}. ${t.summary}`]
  if (t.exploited) lines.push(`KEV required action: ${t.kevAction ?? 'see the KEV entry.'}`)
  lines.push(
    `How to fix: ${t.eco ? `${t.eco} ${t.pkg}` : t.product}; affected ${t.affected ?? 'see the advisory'}; fixed in ${t.fixed ?? 'see the advisory'}.`,
  )
  for (const c of t.fixCommands) lines.push(`  ${c.label}: ${c.cmd}`)
  if (t.advisories.length) {
    lines.push(`Advisories (${t.advisories.length}):`)
    for (const a of t.advisories) lines.push(`  ${a.source}: ${a.title} ${a.url}`)
  }
  if (t.discussions.length) {
    lines.push(`Discussions (${t.discussions.length}):`)
    for (const d of t.discussions)
      lines.push(`  ${d.site}, ${d.points} points, ${d.comments} comments: ${d.title} ${d.url}`)
  }
  if (t.reports.length) {
    lines.push(`Field reports (${t.reports.length}):`)
    for (const r of t.reports) lines.push(`  ${r.lab}, ${r.date}: ${r.title} ${r.url}`)
  }
  lines.push(`On watchdog: ${t.url}`)
  return lines
}
