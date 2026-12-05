import { gunzipSync } from 'node:zlib'
import type { ExploitLikelihood, Threat } from '@watchdog-sec/core'
import { get } from './http.ts'

/**
 * FIRST's full daily score file, about 3 MB gzipped. FIRST's own pages (first.org/epss/data_stats,
 * /epss/api) answered 404 on 2026-12-05; this host served the file then, as a 302 to the dated
 * `epss_scores-YYYY-MM-DD.csv.gz`. The older epss.cyentia.com URL 301s here. One download beats
 * the per-CVE API (https://api.first.org/data/v1/epss), which would take dozens of batched calls.
 */
export const EPSS_URL = 'https://epss.empiricalsecurity.com/epss_scores-current.csv.gz'

/** CVE ID → its Exploit likelihood, from today's score file. */
export async function fetchEpss(
  fetchImpl: typeof fetch = fetch,
): Promise<Map<string, ExploitLikelihood>> {
  const res = await get(EPSS_URL, { fetchImpl, timeoutMs: 120_000 })
  const scores = parseEpss(gunzipSync(Buffer.from(await res.arrayBuffer())).toString('utf8'))
  if (!scores.size) throw new Error(`${EPSS_URL} held no scores`)
  return scores
}

/**
 * FIRST's daily score file: a `#model_version:…,score_date:…` comment line, a `cve,epss,percentile`
 * header, then one line per scored CVE. CVE ID → its score and percentile, both 0–1.
 */
export function parseEpss(text: string): Map<string, ExploitLikelihood> {
  const out = new Map<string, ExploitLikelihood>()
  for (const line of text.split('\n')) {
    const [id, score, percentile] = line.trim().split(',')
    if (!id?.startsWith('CVE-')) continue
    out.set(id, { score: Number(score), percentile: Number(percentile) })
  }
  return out
}

/** Two numbers on every scored Threat count against the size budget: 4 significant digits do. */
const round = (n: number) => Number(n.toPrecision(4))

/**
 * Gives each Threat with a CVE ID that today's file scores its Exploit likelihood. Every other
 * Threat ends up with none, even one carried over from the last Sweep with a score.
 */
export function attachEpss(
  threats: Pick<Threat, 'id' | 'epss'>[],
  scores: Map<string, ExploitLikelihood>,
): void {
  for (const t of threats) {
    const s = scores.get(t.id)
    if (s) t.epss = { score: round(s.score), percentile: round(s.percentile) }
    else delete t.epss
  }
}

/** For when today's file could not be read: each Threat gets the score it had in the last Sweep. */
export function reuseEpss(
  threats: Pick<Threat, 'id' | 'epss'>[],
  previous: Pick<Threat, 'id' | 'epss'>[],
): void {
  const before = new Map(previous.flatMap(t => (t.epss ? [[t.id, t.epss] as const] : [])))
  for (const t of threats) {
    const s = before.get(t.id)
    if (s) t.epss = s
    else delete t.epss
  }
}
