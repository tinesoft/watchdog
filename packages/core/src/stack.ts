/** A Stack entry as the user's Stack keeps it: trimmed and lowercased. Empty when there is nothing left. */
export const stackEntry = (raw: string): string => raw.trim().toLowerCase()

/** Entries as a Stack: each normalised by `stackEntry`, empty ones dropped, duplicates kept once, in order. */
export function normalizeStack(entries: readonly string[]): string[] {
  return [...new Set(entries.map(stackEntry).filter(Boolean))]
}

/**
 * A Stack entry's name and version (ADR 0004): the last `@` after the first character splits
 * `name@version`, so `@theia/core@1.73.0` is `@theia/core` at `1.73.0`. `version` is '' for a plain
 * name (and for `name@`, which `stackEntryError` refuses).
 */
export function splitStackEntry(entry: string): { name: string; version: string } {
  const i = entry.lastIndexOf('@')
  return i > 0
    ? { name: entry.slice(0, i), version: entry.slice(i + 1) }
    : { name: entry, version: '' }
}

/** A version can be compared with a range: a digit first (after an optional `v`), and no wildcard part such as `7.x`. */
const exactVersion = (v: string) =>
  /^v?\d[0-9a-z.+_~-]*$/.test(v) && !/(^|[.-])[x*]($|[.-])/.test(v)

/** Why a Stack entry is refused, in the words the add box shows; '' when it is valid. Expects a `stackEntry`. */
export function stackEntryError(entry: string): string {
  const { name, version } = splitStackEntry(entry)
  if (!name || name.slice(1).includes('@') || (name.startsWith('@') && !name.includes('/')))
    return 'Type a name before the @, like next@15.1.0.'
  if (entry.lastIndexOf('@') > 0 && !version)
    return `Add the version you run after the @, like ${name}@15.1.0.`
  if (version && !exactVersion(version))
    return 'A version must be exact, like 15.1.0. Ranges and words such as 7.x, ^1.2 or latest can’t be checked.'
  return ''
}

/** A Stack entry's name: `next` for `next@15.1.0` and for `next`. */
export const entryName = (entry: string): string => splitStackEntry(entry).name

/** A Stack edit: the new Stack and the entries a replacement took out, or why the entry was refused. */
export type StackEdit = { stack: string[]; replaced: string[] } | { error: string }

/**
 * The Stack with one entry added. A version replaces the plain name; a plain name replaces every
 * version of it. The entry takes the place of the first entry it replaces, so the order is kept.
 * An entry already there changes nothing. An invalid entry is refused. A new list.
 */
export function addStackEntry(stack: readonly string[], raw: string): StackEdit {
  const entry = stackEntry(raw)
  if (!entry) return { error: 'Type a name to add.' }
  const error = stackEntryError(entry)
  if (error) return { error }
  if (stack.includes(entry)) return { stack: [...stack], replaced: [] }
  const { name, version } = splitStackEntry(entry)
  const replaced = stack.filter(
    x => entryName(x) === name && (!version || !splitStackEntry(x).version),
  )
  const first = stack.findIndex(x => replaced.includes(x))
  const kept = stack.filter(x => !replaced.includes(x))
  if (first < 0) {
    // A new version of a name already versioned goes after its last version.
    const last = kept.findLastIndex(x => entryName(x) === name)
    return { stack: kept.toSpliced(last < 0 ? kept.length : last + 1, 0, entry), replaced }
  }
  return { stack: kept.toSpliced(first, 0, entry), replaced }
}

/**
 * The Stack with one entry taken out. A plain name removes the name and all its versions; a
 * version removes that version, and removing a name's last version leaves the plain name in its
 * place. A new list.
 */
export function removeStackEntry(stack: readonly string[], raw: string): string[] {
  const entry = stackEntry(raw)
  const { name, version } = splitStackEntry(entry)
  if (!version) return stack.filter(x => entryName(x) !== name)
  const at = stack.indexOf(entry)
  if (at < 0) return [...stack]
  const others = stack.some((x, i) => i !== at && entryName(x) === name)
  return others ? stack.toSpliced(at, 1) : stack.toSpliced(at, 1, name)
}

/** A Stack after several edits, and for each entry a replacement took out, the entry that replaced it. */
export interface StackEdits {
  stack: string[]
  replacedBy: Map<string, string>
}

/**
 * The Stack with `remove` taken out, then `add` added, by the rules of `removeStackEntry` and
 * `addStackEntry`; removing first lets one call replace `next` with `next@15.1.0`. Invalid entries
 * in `add` are skipped. A new list: the one it is given is left alone.
 */
export function editStack(
  stack: readonly string[],
  add: readonly string[],
  remove: readonly string[] = [],
): StackEdits {
  let out = [...stack]
  for (const r of remove) out = removeStackEntry(out, r)
  const replacedBy = new Map<string, string>()
  for (const a of add) {
    const r = addStackEntry(out, a)
    if ('error' in r) continue
    for (const x of r.replaced) replacedBy.set(x, stackEntry(a))
    out = r.stack
  }
  return { stack: out, replacedBy }
}

/** `editStack`'s Stack alone. The web app's Stack editor shares it with update_stack. */
export function withStack(
  stack: readonly string[],
  add: readonly string[],
  remove: readonly string[] = [],
): string[] {
  return editStack(stack, add, remove).stack
}

/**
 * A Stack read from saved state or an import, which may be hand-edited: normalised and invalid
 * entries dropped. A name both plain and versioned keeps its versions, so the plain name goes.
 * Otherwise the order is kept: a valid Stack comes back unchanged.
 */
export function cleanStack(entries: readonly string[]): string[] {
  const valid = normalizeStack(entries).filter(x => !stackEntryError(x))
  const versioned = new Set(valid.filter(x => splitStackEntry(x).version).map(entryName))
  return valid.filter(x => splitStackEntry(x).version || !versioned.has(x))
}
