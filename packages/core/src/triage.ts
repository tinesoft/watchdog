import type { TriageStatus } from './types.ts'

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
