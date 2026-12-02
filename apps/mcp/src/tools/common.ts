import type { SweepData, ToolResult } from '@watchdog-sec/core/tools'
import type { FeedRead } from '../feed.ts'

/** An invalid combination of arguments, with how to fix the call. */
export function hint(message: string) {
  return { content: [{ type: 'text' as const, text: message }], isError: true }
}

/** The feed as the shared dispatcher reads it. */
export function sweepData(read: FeedRead, feedUrl: string, now: Date): SweepData {
  return {
    threats: read.snap.threats.items,
    reports: read.snap.reports.items,
    status: read.snap.status,
    collectedAt: read.snap.collectedAt,
    sample: read.snap.sample,
    stale: read.stale,
    feedUrl,
    now,
  }
}

/** A shared tool result as an MCP tool result. */
export function toMcp<S>(r: ToolResult<S>) {
  return 'error' in r
    ? hint(r.error)
    : { content: [{ type: 'text' as const, text: r.text }], structuredContent: r.structured }
}
