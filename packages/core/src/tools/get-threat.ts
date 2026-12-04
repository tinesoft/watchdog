import * as z from 'zod/v4'
import { READ_ONLY } from './common.ts'
import type { SweepData, ToolResult } from './data.ts'
import { envelope, envelopeShape, text } from './envelope.ts'
import {
  type FullThreat,
  fullThreatSchema,
  pageFullThreatSchema,
  stackInput,
  threatFinder,
  threatLine,
  toFull,
} from './threats.ts'
import { lensOf, stackArgError, stackOverride, type UserContext } from './user.ts'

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

export const pageGetThreatInput = getThreatInput.extend({ stack: stackOverride })
export const pageGetThreatOutput = getThreatOutput.extend({
  threat: z
    .union([pageFullThreatSchema, z.null()])
    .describe(
      "The Threat, with the user's Triage status and note, or null when the feed doesn't list it",
    ),
})

export const getThreatTool = {
  name: 'get_threat',
  title: 'Get a Threat',
  description:
    "One Threat from watchdog's feed by its id (a CVE): severity, whether it is Exploited, the affected and fixed versions, the commands that fix it, the KEV required action, and the Advisories and Field reports about it.",
  inputSchema: getThreatInput,
  outputSchema: getThreatOutput,
  annotations: READ_ONLY,
} as const

const CVE = /^CVE-\d{4}-\d{4,}$/i

export function getThreat(
  { id, stack }: z.infer<typeof getThreatInput>,
  data: SweepData,
  user?: UserContext,
): ToolResult<z.infer<typeof getThreatOutput>> {
  const bad = stackArgError(stack)
  if (bad) return { error: bad }
  const env = envelope(data)
  const lens = lensOf(stack, user)
  const hit = threatFinder(data.threats)(id)
  const threat = hit ? toFull(hit, data.reports, data.feedUrl, lens.stack, lens.fields) : null
  const body = threat
    ? threatText(threat)
    : [
        `watchdog's feed doesn't list ${id.trim()}.`,
        ...(CVE.test(id.trim())
          ? []
          : ['watchdog keys Threats by CVE where one exists; try the CVE.']),
      ]
  return { structured: { ...env, threat }, text: text(env, data.now, body) }
}

function threatText(t: FullThreat): string[] {
  const lines = [threatLine(t), `Published ${t.published}. ${t.summary}`]
  if (t.note) lines.push(`Note: ${t.note}`)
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
