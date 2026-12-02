import * as z from 'zod/v4'
import { TRIAGE_STATUSES, withTriage } from '../triage.ts'
import type { SweepData, WriteResult } from './data.ts'
import { threatFinder } from './threats.ts'
import { TRIAGE_LABEL, type UserContext } from './user.ts'

const statusInput = z.enum([...TRIAGE_STATUSES, 'clear'])

export const setTriageStatusInput = z.object({
  ids: z
    .array(z.string().min(1))
    .min(1)
    .max(500)
    .describe('The Threat ids, usually CVEs such as CVE-2021-44228. Case-insensitive.'),
  status: statusInput.describe(
    'The Triage status to set, or "clear" to remove it (an untriaged Threat can come back to the Inbox).',
  ),
})

export const setTriageStatusOutput = z.object({
  status: statusInput.describe('The status that was set, or "clear"'),
  ids: z.array(z.string()).describe('The Threats it applies to, as the feed spells their ids'),
  changed: z.number().describe('How many of them had a different status before'),
})

export const setTriageStatusTool = {
  title: 'Set Triage status',
  description:
    'Set the user\'s Triage status (investigating, patched, not_affected, ignored) on one or more Threats in one call, or "clear" it. A triaged Threat leaves the Inbox. Any unknown id rejects the whole call and nothing changes. The user confirms the change and can undo it.',
  inputSchema: setTriageStatusInput,
  outputSchema: setTriageStatusOutput,
  annotations: {},
} as const

export function setTriageStatus(
  { ids, status }: z.infer<typeof setTriageStatusInput>,
  data: SweepData,
  user: UserContext,
): WriteResult<z.infer<typeof setTriageStatusOutput>> {
  const find = threatFinder(data.threats)
  const unknown = ids.filter(id => !find(id))
  if (unknown.length)
    return {
      error: `watchdog's feed doesn't list ${unknown.map(id => id.trim()).join(', ')}. Nothing was changed; use search_threats to find the ids.`,
    }
  const found = [...new Set(ids.map(id => find(id)!.id))]
  const to = status === 'clear' ? null : status
  const changed = found.filter(id => (user.triage[id] ?? null) !== to).length
  const what = found.length === 1 ? found[0]! : `${found.length} Threats`
  // A call that changes nothing writes nothing, so a retry can't replace the Undo of the real change.
  if (!changed)
    return {
      structured: { status, ids: found, changed },
      text: to
        ? `Nothing changed: ${what} ${found.length === 1 ? 'is' : 'are'} already ${TRIAGE_LABEL[to]}.`
        : `Nothing changed: ${what} ${found.length === 1 ? 'has' : 'have'} no Triage status.`,
    }
  const [change, text] = to
    ? [`marked ${what} ${TRIAGE_LABEL[to].toLowerCase()}`, `Marked ${what} ${TRIAGE_LABEL[to]}.`]
    : [`cleared the Triage status of ${what}`, `Cleared the Triage status of ${what}.`]
  return {
    structured: { status, ids: found, changed },
    text,
    change,
    next: { ...user, triage: withTriage(user.triage, found, to) },
  }
}
