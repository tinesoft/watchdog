/**
 * The notes with `id`'s note set to `text`, or cleared when `text` is empty or only whitespace. A new
 * record: the one it is given is left alone. The web app's note field uses it too.
 */
export function withNote(
  notes: Readonly<Record<string, string>>,
  id: string,
  text: string,
): Record<string, string> {
  const next = { ...notes }
  if (text.trim()) next[id] = text
  else delete next[id]
  return next
}
