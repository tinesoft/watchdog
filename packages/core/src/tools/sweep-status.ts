import * as z from 'zod/v4'
import { ago, nextSweep, until } from '../sweep.ts'
import { READ_ONLY } from './common.ts'
import type { SweepData, ToolResult } from './data.ts'
import { envelope, envelopeShape, text } from './envelope.ts'

export const sweepStatusInput = z.object({})

export const sweepStatusOutput = z.object({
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

export const sweepStatusTool = {
  name: 'sweep_status',
  title: 'Sweep status',
  description:
    'When watchdog last collected its Sources (a Sweep), when the next one is due, and which Sources failed. Use it to judge how fresh the feed is.',
  inputSchema: sweepStatusInput,
  outputSchema: sweepStatusOutput,
  annotations: READ_ONLY,
} as const

export function sweepStatus(
  _input: z.infer<typeof sweepStatusInput>,
  data: SweepData,
): ToolResult<z.infer<typeof sweepStatusOutput>> {
  const { now } = data
  const env = envelope(data)
  const next = nextSweep(now)
  const sources = (data.status?.sources ?? []).map(s => ({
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
    structured: { ...env, nextSweep: next.toISOString(), sources },
    text: text(env, now, body),
  }
}
