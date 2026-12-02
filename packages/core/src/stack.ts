/** A Stack term as the user's Stack keeps it: trimmed and lowercased. Empty when there is nothing left. */
export const stackTerm = (term: string): string => term.trim().toLowerCase()

/** Terms as a Stack: each normalised by `stackTerm`, empty ones dropped, duplicates kept once, in order. */
export function normalizeStack(terms: readonly string[]): string[] {
  return [...new Set(terms.map(stackTerm).filter(Boolean))]
}

/**
 * The Stack with `add` appended (those it lacks) and `remove` taken out, all normalised. A new list:
 * the one it is given is left alone. The web app's Stack editor and the update_stack tool share it.
 */
export function withStack(
  stack: readonly string[],
  add: readonly string[],
  remove: readonly string[] = [],
): string[] {
  const out = new Set(normalizeStack([...stack, ...add]))
  for (const t of normalizeStack(remove)) out.delete(t)
  return [...out]
}
