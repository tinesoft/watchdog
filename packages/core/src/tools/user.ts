import * as z from 'zod/v4'
import { inboxRule, type SeenState } from '../inbox.ts'
import { isMine } from '../match.ts'
import type { Threat, TriageStatus } from '../types.ts'

/**
 * What the user keeps in the browser (Stack, Triage statuses, notes, seen), as Page tools read it.
 * The web app's `Persisted` has this shape. The stdio MCP server never has one.
 */
export interface UserContext extends SeenState {
  stack: readonly string[]
  triage: Readonly<Record<string, TriageStatus>>
  notes: Readonly<Record<string, string>>
}

export const TRIAGE_STATUSES = ['investigating', 'patched', 'not_affected', 'ignored'] as const
export const triageStatusSchema = z.enum(TRIAGE_STATUSES)
export const TRIAGE_LABEL: Record<TriageStatus, string> = {
  investigating: 'Investigating',
  patched: 'Patched',
  not_affected: 'Not affected',
  ignored: 'Ignored',
}

/** The fields every compact and full Threat gains with a user context. */
export const userFieldsShape = {
  status: z
    .union([triageStatusSchema, z.null()])
    .describe("The user's Triage status, or null when they haven't triaged it"),
  note: z.union([z.string(), z.null()]).describe("The user's note on this Threat, or null"),
  inInbox: z
    .boolean()
    .describe("In the user's Inbox: new or newly Exploited, untriaged, and worth their attention"),
}

export type UserFields = {
  [K in keyof typeof userFieldsShape]: z.infer<(typeof userFieldsShape)[K]>
}

/** Page tools take `stack` as an override of the user's Stack, for one call. */
export const stackOverride = z
  .array(z.string().min(1))
  .max(200)
  .optional()
  .describe(
    'Stack terms to use instead of the user\'s Stack for this call only ("what if I also ran nginx?"). Omit to use their Stack. Nothing is stored.',
  )

/**
 * How one call sees the Threats: the Stack that sets `mine` (the call's `stack`, else the user's),
 * and, with a user context, the user's fields for each Threat.
 */
export interface Lens {
  stack: readonly string[] | undefined
  fields: ((t: Threat) => UserFields) | null
}

export function lensOf(stack: readonly string[] | undefined, user?: UserContext): Lens {
  if (!user) return { stack, fields: null }
  const inInbox = inboxRule(user)
  return {
    stack: stack ?? user.stack,
    fields: t => {
      const status = user.triage[t.id] ?? null
      return {
        status,
        note: user.notes[t.id] ?? null,
        // The Inbox is the user's own: a one-call `stack` doesn't move Threats in or out of it.
        inInbox: inInbox(t, isMine(t, user.stack), status !== null),
      }
    },
  }
}
