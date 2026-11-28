import { ago, isOverdue } from '@watchdog-sec/core'
import * as z from 'zod/v4'
import { DEFAULT_FEED_URL } from './config.ts'
import type { FeedRead } from './feed.ts'

/** Carried by every result, so an agent can tell how fresh the answer is. */
export const envelopeShape = {
  // anyOf rather than a type array, which single-type schema dialects reject.
  collectedAt: z
    .union([z.string(), z.null()])
    .describe('When the Sweep behind this answer ran (ISO 8601), or null for sample data'),
  stale: z.boolean().describe('The last refresh failed, so this is the last complete snapshot'),
  overdue: z
    .boolean()
    .describe("The last two scheduled Sweeps didn't run: watchdog's collection may be failing"),
  sample: z.boolean().describe('Sample data, shipped before the first Sweep'),
  feedUrl: z.string().describe('The feed this answer was read from'),
}

export type Envelope = { [K in keyof typeof envelopeShape]: z.infer<(typeof envelopeShape)[K]> }

export function envelope(read: FeedRead, feedUrl: string, now: Date): Envelope {
  return {
    collectedAt: read.snap.collectedAt,
    stale: read.stale,
    overdue: isOverdue(read.snap.collectedAt, now),
    sample: read.snap.sample,
    feedUrl,
  }
}

/** The warnings that open a text answer, one per line. */
export function warnings(e: Envelope, now: Date): string[] {
  const out: string[] = []
  if (e.stale) out.push(`⚠ Data from ${e.collectedAt ?? 'the sample feed'}; refresh failed`)
  if (e.overdue && e.collectedAt)
    out.push(
      `⚠ The last Sweep was ${ago(new Date(e.collectedAt), now)} ago; watchdog's collection may be failing.`,
    )
  if (e.sample)
    out.push("⚠ Sample data: watchdog's feed holds the seed Threats until its first Sweep.")
  return out
}

/** The footer names the feed's host only when it isn't watchdog's own. */
export function footer(e: Envelope): string[] {
  return e.feedUrl === DEFAULT_FEED_URL ? [] : [`Feed: ${new URL(e.feedUrl).host}`]
}

/** A text answer: warnings, then the body, then the footer. */
export function text(e: Envelope, now: Date, body: string[]): string {
  return [...warnings(e, now), ...body, ...footer(e)].join('\n')
}
