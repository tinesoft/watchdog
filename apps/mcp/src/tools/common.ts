/** Every tool only reads, and reaches outside the machine (the feed, OSV.dev). */
export const READ_ONLY = { readOnlyHint: true, openWorldHint: true } as const

/** An invalid combination of arguments, with how to fix the call. */
export function hint(message: string) {
  return { content: [{ type: 'text' as const, text: message }], isError: true }
}
