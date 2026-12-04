import * as z from 'zod/v4'
import { editStack, normalizeStack, stackEntryError } from '../stack.ts'
import type { SweepData, WriteResult } from './data.ts'
import type { UserContext } from './user.ts'

const entries = (what: string) =>
  z
    .array(z.string().max(200))
    .max(200)
    .default([])
    .describe(
      `Stack entries to ${what}: a product or package name such as "redis" or "log4j-core", optionally with the one exact version the user runs, as name@version ("next@15.1.0"). Trimmed and lowercased.`,
    )

export const updateStackInput = z.object({ add: entries('add'), remove: entries('remove') })

export const updateStackOutput = z.object({
  stack: z.array(z.string()).describe("The user's Stack after the change"),
  added: z
    .array(z.string())
    .describe('The Stack entries this call added that are new to the Stack'),
  removed: z
    .array(z.string())
    .describe(
      'The Stack entries that were in the Stack and are gone, including those a new entry replaced',
    ),
})

export const updateStackTool = {
  title: 'Update Stack',
  description:
    'Add Stack entries to the user\'s Stack and remove others, in one call. A Stack entry is a product or package name, optionally with the one exact version the user runs: "next" or "next@15.1.0". A Threat is Mine when a Stack entry names it; an entry with a version clears a Threat of its exact package when the version is outside its affected versions. A version must be exact (not 7.x, ^1.2 or latest). A version replaces the plain name, and a plain name replaces every version of it; several versions of one name are kept side by side. Removing a name removes all its versions; removing its last version leaves the plain name. Removals apply before additions. Entries are trimmed, lowercased and kept once; removing one that isn\'t there does nothing. Returns the new Stack and what was added and removed; a call that changes nothing succeeds and saves nothing. The user confirms the change and can undo it.',
  inputSchema: updateStackInput,
  outputSchema: updateStackOutput,
  annotations: {},
} as const

const list = (ts: readonly string[]) => ts.join(', ')

/** The removed entries, each group a replacement took out followed by the entry that replaced it. */
function removedText(removed: readonly string[], replacedBy: ReadonlyMap<string, string>): string {
  const groups = new Map<string, string[]>()
  for (const r of removed) {
    const by = replacedBy.get(r) ?? ''
    groups.set(by, [...(groups.get(by) ?? []), r])
  }
  return [...groups]
    .map(([by, rs]) => (by ? `${list(rs)} (replaced by ${by})` : list(rs)))
    .join(', ')
}

/** " (next now matches every version)": the plain names left behind by removing their last version. */
const restoredText = (restored: readonly string[]) =>
  restored.length
    ? ` (${list(restored)} now ${restored.length > 1 ? 'match' : 'matches'} every version)`
    : ''

export function updateStack(
  { add, remove }: z.infer<typeof updateStackInput>,
  _data: SweepData,
  user: UserContext,
): WriteResult<z.infer<typeof updateStackOutput>> {
  const adds = normalizeStack(add)
  const removes = normalizeStack(remove)
  if (!adds.length && !removes.length)
    return { error: 'Give at least one Stack entry to add or remove.' }
  const invalid = adds.flatMap(a => {
    const why = stackEntryError(a)
    return why ? [`Can't add ${a}: ${why}`] : []
  })
  if (invalid.length) return { error: `${invalid.join(' ')} Nothing was changed.` }
  const both = adds.filter(t => removes.includes(t))
  if (both.length) return { error: `${list(both)} is both added and removed. Nothing was changed.` }

  const { stack, replacedBy } = editStack(user.stack, adds, removes)
  const lost = adds.filter(a => !stack.includes(a))
  if (lost.length)
    return {
      error: `${list(lost)} would be taken out again by another entry this call adds: a plain name replaces every version of it, and a version replaces the plain name. Nothing was changed.`,
    }

  // Only what the call asked for: a plain name left behind by removing its last version is not "added".
  const added = adds.filter(a => stack.includes(a) && !user.stack.includes(a))
  const removed = user.stack.filter(t => !stack.includes(t))
  const restored = stack.filter(t => !user.stack.includes(t) && !adds.includes(t))
  const now = `Your Stack: ${stack.length ? list(stack) : '(empty)'}.`
  const did = [
    added.length ? `added ${list(added)}` : '',
    removed.length ? `removed ${removedText(removed, replacedBy)}${restoredText(restored)}` : '',
  ].filter(Boolean)
  if (!did.length) return { structured: { stack, added, removed }, text: `Nothing changed. ${now}` }
  return {
    structured: { stack, added, removed },
    text: `${did.map(d => `${d[0]!.toUpperCase()}${d.slice(1)}.`).join(' ')} ${now}`,
    change: `updated your Stack: ${did.join('; ')}`,
    next: { ...user, stack },
  }
}
