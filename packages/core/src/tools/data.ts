import type { FieldReport, SweepStatus, Threat } from '../types.ts'
import type { UserContext } from './user.ts'

/** What the dispatcher answers from: one Sweep's published files, as the caller holds them. */
export interface SweepData {
  threats: Threat[]
  reports: FieldReport[]
  /** Absent on a sample feed, which no Sweep has written yet. */
  status: SweepStatus | null
  collectedAt: string | null
  sample: boolean
  /** The last refresh failed, so this is the last complete snapshot. */
  stale: boolean
  /** The feed these files were read from. */
  feedUrl: string
  now: Date
}

/** A tool's answer: its structured result and its text form, or a message saying how to fix the call. */
export type ToolResult<S = Record<string, unknown>> =
  { structured: S; text: string } | { error: string }

/**
 * A write's answer: besides the result, the user context it leads to (a new object: the one given
 * is left alone, so the caller's previous context is its Undo) and the change in a few words, to
 * follow "Agent" in the tab's toast ("marked 12 Threats patched"). A call that changes nothing
 * answers without `next`: there is nothing to save, show or undo.
 */
export type WriteResult<S = Record<string, unknown>> =
  ToolResult<S> | { structured: S; text: string; next: UserContext; change: string }
