import * as z from 'zod/v4'
import { normalizeStack, withStack } from '../stack.ts'
import type { SweepData, WriteResult } from './data.ts'
import type { UserContext } from './user.ts'

const terms = (what: string) =>
  z
    .array(z.string().max(200))
    .max(200)
    .default([])
    .describe(
      `Stack terms to ${what}: product or package names such as "redis" or "log4j-core". Trimmed and lowercased.`,
    )

export const updateStackInput = z.object({ add: terms('add'), remove: terms('remove') })

export const updateStackOutput = z.object({
  stack: z.array(z.string()).describe("The user's Stack after the change"),
  added: z.array(z.string()).describe('The terms that were new to the Stack'),
  removed: z.array(z.string()).describe('The terms that were in the Stack and are gone'),
})

export const updateStackTool = {
  title: 'Update Stack',
  description:
    "Add terms to the user's Stack and remove others, in one call. A Threat is Mine when it matches the Stack. Terms are trimmed, lowercased and kept once; removing a term that isn't there does nothing. Returns the new Stack; a call that changes nothing succeeds and saves nothing. The user confirms the change and can undo it.",
  inputSchema: updateStackInput,
  outputSchema: updateStackOutput,
  annotations: {},
} as const

const list = (ts: readonly string[]) => ts.join(', ')

export function updateStack(
  { add, remove }: z.infer<typeof updateStackInput>,
  _data: SweepData,
  user?: UserContext,
): WriteResult<z.infer<typeof updateStackOutput>> {
  if (!user) return { error: 'update_stack needs the user context of a watchdog tab.' }
  const adds = normalizeStack(add)
  const removes = normalizeStack(remove)
  if (!adds.length && !removes.length) return { error: 'Give at least one term to add or remove.' }
  const both = adds.filter(t => removes.includes(t))
  if (both.length) return { error: `${list(both)} is both added and removed. Nothing was changed.` }
  const stack = withStack(user.stack, adds, removes)
  const added = adds.filter(t => !user.stack.includes(t))
  const removed = removes.filter(t => user.stack.includes(t))
  const now = `Your Stack: ${stack.length ? list(stack) : '(empty)'}.`
  if (!added.length && !removed.length)
    return { structured: { stack, added, removed }, text: `Nothing changed. ${now}` }
  const change =
    added.length && removed.length
      ? `added ${list(added)} to your Stack and removed ${list(removed)}`
      : added.length
        ? `added ${list(added)} to your Stack`
        : `removed ${list(removed)} from your Stack`
  const done = [
    added.length ? `Added ${list(added)}.` : '',
    removed.length ? `Removed ${list(removed)}.` : '',
  ].filter(Boolean)
  return {
    structured: { stack, added, removed },
    text: `${done.join(' ')} ${now}`,
    change,
    next: { ...user, stack },
  }
}
