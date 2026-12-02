import * as z from 'zod/v4'
import { withNote } from '../note.ts'
import type { SweepData, WriteResult } from './data.ts'
import { threatFinder } from './threats.ts'
import type { UserContext } from './user.ts'

export const setNoteInput = z.object({
  id: z
    .string()
    .min(1)
    .describe('The Threat id, usually a CVE such as CVE-2021-44228. Case-insensitive.'),
  text: z
    .string()
    .max(10_000)
    .describe("The note, replacing any the user had. Empty text clears the user's note."),
})

export const setNoteOutput = z.object({
  id: z.string().describe('The Threat, as the feed spells its id'),
  note: z.union([z.string(), z.null()]).describe('The note now on it, or null when cleared'),
})

export const setNoteTool = {
  title: 'Set note',
  description:
    "Write the user's note on one Threat, replacing the one they had, or clear it with empty text. An unknown id is rejected and nothing changes. The user confirms the change and can undo it.",
  inputSchema: setNoteInput,
  outputSchema: setNoteOutput,
  annotations: {},
} as const

export function setNote(
  { id, text }: z.infer<typeof setNoteInput>,
  data: SweepData,
  user: UserContext,
): WriteResult<z.infer<typeof setNoteOutput>> {
  const found = threatFinder(data.threats)(id)?.id
  if (!found)
    return {
      error: `watchdog's feed doesn't list ${id.trim()}. Nothing was changed; use search_threats to find the id.`,
    }
  const notes = withNote(user.notes, found, text)
  const note = notes[found] ?? null
  // A call that changes nothing writes nothing, so a retry can't replace the Undo of the real change.
  if (note === (user.notes[found] ?? null))
    return {
      structured: { id: found, note },
      text: note
        ? `Nothing changed: the note on ${found} already says that.`
        : `Nothing changed: ${found} has no note.`,
    }
  const change = note ? `wrote a note on ${found}` : `cleared the note on ${found}`
  return {
    structured: { id: found, note },
    text: `${change[0]!.toUpperCase()}${change.slice(1)}.`,
    change,
    next: { ...user, notes },
  }
}
