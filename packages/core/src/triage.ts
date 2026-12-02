import type { TriageStatus } from './types.ts'

/** Every Triage status, in the order the app offers them. */
export const TRIAGE_STATUSES = [
  'investigating',
  'patched',
  'not_affected',
  'ignored',
] as const satisfies readonly TriageStatus[]

export const isTriageStatus = (x: unknown): x is TriageStatus =>
  (TRIAGE_STATUSES as readonly unknown[]).includes(x)

/**
 * The Triage statuses with `ids` set to `status`, or cleared with `null`. A new record: the one it is
 * given is left alone. The web app's own Triage buttons use it too.
 */
export function withTriage(
  triage: Readonly<Record<string, TriageStatus>>,
  ids: readonly string[],
  status: TriageStatus | null,
): Record<string, TriageStatus> {
  const next = { ...triage }
  for (const id of ids) {
    if (status) next[id] = status
    else delete next[id]
  }
  return next
}
