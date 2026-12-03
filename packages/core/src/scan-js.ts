/**
 * The JavaScript lockfiles a Scan reads beyond npm's own: yarn.lock (classic and Berry),
 * pnpm-lock.yaml (v6 to v9) and bun.lock (the text one). Hand-written, no YAML or JSONC parser.
 */
import type { Dep } from './scan.ts'

export const JS_LOCKFILES = ['yarn.lock', 'pnpm-lock.yaml', 'bun.lock'] as const
export type JsLockfile = (typeof JS_LOCKFILES)[number]

/** The tool behind each lockfile, which a fix command names. */
export const JS_ADD: Record<JsLockfile, string> = {
  'yarn.lock': 'yarn add',
  'pnpm-lock.yaml': 'pnpm add',
  'bun.lock': 'bun add',
}

/** `name@rest`, where a scoped name keeps its leading `@`. */
function splitAt(spec: string): { name: string; rest: string } | null {
  const i = spec.indexOf('@', 1)
  return i > 0 ? { name: spec.slice(0, i), rest: spec.slice(i + 1) } : null
}

const isVersion = (v: string | undefined): v is string => !!v && /^\d/.test(v)
const npm = (name: string, version: string): Dep => ({ name, version, eco: 'npm' })
const unquote = (s: string) => s.trim().replace(/^["']|["']$/g, '')

/** The JS lockfile a text is, from its content alone. */
export function sniffJsLockfile(t: string): JsLockfile | null {
  if (/^# yarn lockfile v1$/m.test(t) || /^__metadata:\s*$/m.test(t)) return 'yarn.lock'
  if (/^lockfileVersion:\s*['"]?\d/m.test(t)) return 'pnpm-lock.yaml'
  if (t.startsWith('{') && t.includes('"workspaces"') && isBunLock(lenientJson(t)))
    return 'bun.lock'
  return null
}

// ---- yarn.lock ------------------------------------------------------------

/**
 * Each entry starts with an unindented key line: its specs, such as `"lodash@^4.17.15", lodash@^4`.
 * Berry names the resolved package in `resolution: "name@npm:1.2.3"`; classic has only `version "1.2.3"`,
 * and the name comes from the first spec, or from its `npm:` alias.
 */
export function yarnLock(text: string): Dep[] {
  const out: Dep[] = []
  let key: string | null = null
  let version: string | undefined
  let resolution: string | undefined
  const flush = () => {
    if (key === null) return
    if (resolution !== undefined) {
      const i = resolution.indexOf('@npm:', 1)
      const v = i > 0 ? resolution.slice(i + 5) : undefined
      if (isVersion(v)) out.push(npm(resolution.slice(0, i), v))
    } else if (isVersion(version)) {
      const first = splitAt(unquote(key.split(/,\s*/)[0] ?? ''))
      const alias = first?.rest.startsWith('npm:') ? splitAt(first.rest.slice(4)) : null
      const name = alias?.name ?? first?.name
      if (name) out.push(npm(name, version))
    }
    key = null
    version = resolution = undefined
  }
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.startsWith('#')) continue
    if (!/^\s/.test(line)) {
      flush()
      if (line.endsWith(':') && !line.startsWith('__metadata')) key = line.slice(0, -1)
      continue
    }
    const m = /^ {2}(version|resolution):?\s+(.+)$/.exec(line)
    if (m?.[1] === 'version') version = unquote(m[2]!)
    else if (m) resolution = unquote(m[2]!)
  }
  flush()
  return out
}

// ---- pnpm-lock.yaml -------------------------------------------------------

/**
 * The keys of the top-level `packages:` map, two spaces in: `/name@1.2.3(peer@4.5.6):` in v6,
 * `'name@1.2.3':` from v7. Peer suffixes are dropped; a tarball or git key has no version.
 */
export function pnpmLock(text: string): Dep[] {
  const out: Dep[] = []
  let inPackages = false
  for (const line of text.split(/\r?\n/)) {
    if (/^\S/.test(line)) {
      inPackages = /^packages:\s*$/.test(line)
      continue
    }
    const m = inPackages && /^ {2}(\S.*):\s*(?:\{\})?\s*$/.exec(line)
    if (!m) continue
    const spec = splitAt(unquote(m[1]!).replace(/^\//, '').replace(/\(.*$/, ''))
    if (spec && isVersion(spec.rest)) out.push(npm(spec.name, spec.rest))
  }
  return out
}

// ---- bun.lock -------------------------------------------------------------

type BunLock = { lockfileVersion: number; workspaces: object; packages: Record<string, unknown> }

/** JSON that may carry trailing commas, as bun.lock does; null when it still doesn't parse. */
function lenientJson(text: string): unknown {
  const parts: string[] = []
  let from = 0
  let inString = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inString) {
      if (c === '\\') i++
      else if (c === '"') inString = false
    } else if (c === '"') inString = true
    else if (c === ',') {
      let j = i + 1
      while (/\s/.test(text[j] ?? '')) j++
      if (text[j] === '}' || text[j] === ']') {
        parts.push(text.slice(from, i))
        from = i + 1
      }
    }
  }
  parts.push(text.slice(from))
  try {
    return JSON.parse(parts.join(''))
  } catch {
    return null
  }
}

function isBunLock(j: unknown): j is BunLock {
  const o = j as Partial<BunLock> | null
  return (
    typeof o?.lockfileVersion === 'number' &&
    typeof o.workspaces === 'object' &&
    typeof o.packages === 'object' &&
    o.packages !== null &&
    Object.values(o.packages).every(Array.isArray)
  )
}

/** Each package is an array whose first item is `name@version`; a workspace or git one has no version. */
export function bunLock(text: string): Dep[] {
  const j = lenientJson(text)
  if (!isBunLock(j)) throw new Error('not a bun.lock')
  return Object.values(j.packages).flatMap(p => {
    const spec = typeof (p as unknown[])[0] === 'string' ? splitAt((p as string[])[0]!) : null
    return spec && isVersion(spec.rest) ? [npm(spec.name, spec.rest)] : []
  })
}
