import type { McpServer } from '@modelcontextprotocol/server'
import { ago, nextSweep, until } from '@watchdog-sec/core'
import * as z from 'zod/v4'
import { envelope, envelopeShape, text } from '../envelope.ts'
import { type ToolContext, unreachable } from '../context.ts'
import { READ_ONLY } from './common.ts'

const outputSchema = z.object({
  ...envelopeShape,
  nextSweep: z.string().describe('The next scheduled Sweep (ISO 8601)'),
  sources: z
    .array(
      z.object({
        id: z.string(),
        ok: z.boolean(),
        count: z.number().describe('Records this Source gave in the last Sweep'),
        error: z.string().optional(),
      }),
    )
    .describe("Each Source's result in the last Sweep; empty for sample data"),
})

export function registerSweepStatus(server: McpServer, ctx: ToolContext): void {
  server.registerTool(
    'sweep_status',
    {
      title: 'Sweep status',
      description:
        'When watchdog last collected its Sources (a Sweep), when the next one is due, and which Sources failed. Use it to judge how fresh the feed is.',
      inputSchema: z.object({}),
      outputSchema,
      annotations: READ_ONLY,
    },
    async () => {
      let read
      try {
        read = await ctx.feed.read()
      } catch (err) {
        return unreachable(err)
      }
      const now = ctx.deps.now()
      const env = envelope(read, ctx.feed.feedUrl, now)
      const next = nextSweep(now)
      const sources = (read.snap.status?.sources ?? []).map(s => ({
        id: s.id,
        ok: s.ok,
        count: s.count,
        ...(s.error ? { error: s.error } : {}),
      }))
      const body: string[] = []
      if (!env.collectedAt) body.push('No Sweep has run yet.')
      else {
        const last = `Last Sweep ${ago(new Date(env.collectedAt), now)} ago (${env.collectedAt}).`
        // When the Sweep is overdue, the schedule is no promise.
        body.push(env.overdue ? last : `${last} Next in ${until(next, now)}.`)
      }
      if (sources.length) {
        const failed = sources.filter(s => !s.ok)
        body.push(
          `${sources.length - failed.length}/${sources.length} Sources ok` +
            (failed.length
              ? `; failed: ${failed.map(s => (s.error ? `${s.id} (${s.error})` : s.id)).join(', ')}`
              : '.'),
        )
      }
      return {
        content: [{ type: 'text', text: text(env, now, body) }],
        structuredContent: { ...env, nextSweep: next.toISOString(), sources },
      }
    },
  )
}
