import * as z from 'zod/v4'
import { READ_ONLY } from './common.ts'
import type { SweepData, ToolResult } from './data.ts'
import { envelope, text } from './envelope.ts'
import { pageSearchThreatsOutput, searchThreatsInput } from './search-threats.ts'
import { byRisk, threatLine, toCompact } from './threats.ts'
import { lensOf, type UserContext } from './user.ts'

export const getInboxInput = searchThreatsInput.pick({ limit: true, offset: true })

export const getInboxOutput = pageSearchThreatsOutput.extend({
  total: z.number().describe('How many Threats are in the Inbox, over all pages'),
})

export const getInboxTool = {
  name: 'get_inbox',
  title: 'Get the Inbox',
  description:
    "The user's Inbox: Threats new since they last cleared it, or Exploited since they saw them, that they haven't triaged and that are Exploited, Mine, or name a product. In Risk order (Exploited, then Mine, then an Exploit likelihood of at least 10%, then CVSS, then Exploit likelihood) and in pages. Reading it marks nothing as seen: only the user clears the Inbox.",
  inputSchema: getInboxInput,
  outputSchema: getInboxOutput,
  annotations: READ_ONLY,
} as const

export function getInbox(
  args: z.infer<typeof getInboxInput>,
  data: SweepData,
  user?: UserContext,
): ToolResult<z.infer<typeof getInboxOutput>> {
  if (!user) return { error: "The Inbox is the user's own: only the watchdog tab can read it." }
  const lens = lensOf(undefined, user)
  const env = envelope(data)
  const hits = data.threats.filter(t => lens.fields!(t).inInbox).sort(byRisk(lens.stack))
  const page = hits
    .slice(args.offset, args.offset + args.limit)
    .map(t => toCompact(t, data.feedUrl, lens.stack, lens.fields))
  const rest = hits.length - args.offset - page.length
  const body = !hits.length
    ? ['The Inbox is empty.']
    : !page.length
      ? [`${hits.length} Threats in the Inbox, all before offset=${args.offset}.`]
      : [
          `${hits.length} Threats in the Inbox; ${args.offset + 1}–${args.offset + page.length} in Risk order:`,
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
      threats: page as z.infer<typeof getInboxOutput>['threats'],
    },
    text: text(env, data.now, body),
  }
}
