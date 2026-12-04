type Token = number | string

/** Marks a Go pseudo-version without a pre-release base; never produced from a version's own letters. */
const PSEUDO = '~pseudo'

/** A word's place against the bare release (0): below it a pre-release, above it a post-release. */
const WORD_RANK: Record<string, number> = {
  [PSEUDO]: -10,
  dev: -9,
  a: -8,
  alpha: -8,
  b: -7,
  beta: -7,
  m: -6,
  milestone: -6,
  pre: -5.5,
  c: -5,
  cr: -5,
  rc: -5,
  snapshot: -3,
  final: 0,
  ga: 0,
  release: 0,
  post: 1,
  // OpenSSH's portable releases: 9.6p1 comes after 9.6.
  p: 1,
  sp: 1,
}

/**
 * Compare versions: the leading numeric release ("1.2" equals "1.2.0"), then any suffix, token by token.
 * A suffix word such as "beta" marks a pre-release, below the bare release; "post" marks a post-release, above it.
 */
export function compareVersions(a: string, b: string): number {
  const [ra, sa] = split(a)
  const [rb, sb] = split(b)
  for (let i = 0; i < Math.max(ra.length, rb.length); i++) {
    const c = cmp(ra[i] ?? 0, rb[i] ?? 0)
    if (c) return c
  }
  for (let i = 0; i < Math.max(sa.length, sb.length); i++) {
    const c = cmpSuffix(sa[i], sb[i])
    if (c) return c
  }
  return 0
}

/** Split into the numeric release and the suffix tokens; separators and build metadata ("+incompatible") carry no meaning. */
function split(version: string): [number[], Token[]] {
  const v = version.toLowerCase().replace(/^v/, '').replace(/\+.*$/, '')
  // A Go pseudo-version ("1.8.1-0.20230203172020-98cc991a3e6e") is a pre-release of its base, ordered by time.
  const pseudo = /^(.*?)-(?:(.+)\.0\.|0\.)?(\d{14})-[0-9a-f]{12}$/.exec(v)
  const tokens = pseudo
    ? [
        ...tokenize(pseudo[1]!),
        ...(pseudo[2] ? [...tokenize(pseudo[2]), 0] : [PSEUDO]),
        Number(pseudo[3]),
      ]
    : tokenize(v)
  const i = tokens.findIndex(t => typeof t === 'string')
  return i < 0 ? [tokens as number[], []] : [tokens.slice(0, i) as number[], tokens.slice(i)]
}

const tokenize = (v: string): Token[] =>
  (v.match(/\d+|[a-z]+/g) ?? []).map(t => (/^\d/.test(t) ? Number(t) : t))

function cmpSuffix(x: Token | undefined, y: Token | undefined): number {
  if (x === undefined && y === undefined) return 0
  // A missing token is the bare release: 0 against a number, the release's rank against a word.
  if (x === undefined) return typeof y === 'number' ? cmp(0, y) : -sign(rank(y!))
  if (y === undefined) return typeof x === 'number' ? cmp(x, 0) : sign(rank(x))
  if (typeof x === 'number' && typeof y === 'number') return cmp(x, y)
  // A number outranks any word, as in "1.0.1" after "1.0-beta".
  if (typeof x === 'number') return 1
  if (typeof y === 'number') return -1
  return cmp(rank(x), rank(y)) || cmp(x, y)
}

/** Unknown words are pre-releases above the known ones, ordered by spelling. */
const rank = (w: string) => (Object.hasOwn(WORD_RANK, w) ? WORD_RANK[w]! : -1)
const sign = (n: number) => (n > 0 ? 1 : n < 0 ? -1 : 0)
const cmp = (x: number | string, y: number | string) => (x < y ? -1 : x > y ? 1 : 0)

/**
 * Whether `version` falls in an `affected` string. The grammar, shared with the collectors:
 * clauses separated by "," or "·"; each clause is "< X", "<= X" or "≤ X", "A – B" (inclusive),
 * "A < B" (from A up to, excluding, B), ">= X", "> X", or an exact version "X".
 */
export function isAffected(version: string, affected: string | null): boolean {
  return affectedVerdict(version, affected) === 'affected'
}

/**
 * What an `affected` string says about `version`: 'affected' when a clause of the grammar (see
 * `isAffected`) covers it, even if other clauses are unreadable; 'unknown' when the string is
 * missing or a clause is outside the grammar and none covers it; 'not affected' otherwise.
 */
export function affectedVerdict(
  version: string,
  affected: string | null,
): 'affected' | 'not affected' | 'unknown' {
  const clauses = (affected ?? '')
    .split(/\s*[,·]\s*/)
    .map(c => c.trim())
    .filter(Boolean)
  if (!clauses.length) return 'unknown'
  const read = clauses.map(c => clauseCovers(version, c))
  if (read.includes(true)) return 'affected'
  return read.includes(null) ? 'unknown' : 'not affected'
}

/** Whether one clause covers `version`, or null when the clause is outside the grammar. */
function clauseCovers(version: string, c: string): boolean | null {
  let m = /^(?:<=|≤)\s*(\S+)$/.exec(c)
  if (m) return compareVersions(version, m[1]!) <= 0
  m = /^(?:>=|≥)\s*(\S+)$/.exec(c)
  if (m) return compareVersions(version, m[1]!) >= 0
  m = /^>\s*(\S+)$/.exec(c)
  if (m) return compareVersions(version, m[1]!) > 0
  m = /^<\s*(\S+)$/.exec(c)
  if (m) return compareVersions(version, m[1]!) < 0
  m = /^(\S+)\s*[–-]\s*(\S+)$/.exec(c)
  if (m && /^\d/.test(m[1]!))
    return compareVersions(version, m[1]!) >= 0 && compareVersions(version, m[2]!) <= 0
  m = /^(\S+)\s*<\s*(\S+)$/.exec(c)
  if (m) return compareVersions(version, m[1]!) >= 0 && compareVersions(version, m[2]!) < 0
  if (/^\d\S*$/.test(c)) return compareVersions(version, c) === 0
  return null
}
