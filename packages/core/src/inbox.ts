import { NO_PRODUCT, type Threat } from './types.ts'

/** What the user has seen, as the browser keeps it. */
export interface SeenState {
  seen: readonly string[]
  /**
   * The seen Threats that were already Exploited when seen. Null in state saved before it existed:
   * every seen Threat then counts as seen Exploited, so none comes back by mistake.
   */
  seenExploited: readonly string[] | null
}

/**
 * The Inbox rule (see GLOSSARY.md): no Triage status, new since the user last cleared it or
 * Exploited since they saw it, and Exploited, Mine, or naming a product.
 */
export function inboxRule(s: SeenState): (t: Threat, mine: boolean, triaged: boolean) => boolean {
  const seen = new Set(s.seen)
  const seenExploited = s.seenExploited ? new Set(s.seenExploited) : seen
  return (t, mine, triaged) => {
    if (triaged) return false
    const unseen = !seen.has(t.id) || (t.exploited && !seenExploited.has(t.id))
    return unseen && (t.exploited || mine || t.product !== NO_PRODUCT)
  }
}
