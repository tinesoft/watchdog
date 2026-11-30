import type { Discussion, Threat } from '@watchdog-sec/core'
import { DISCUSSIONS_PER_THREAT } from './config.ts'
import { cvesIn } from './feed.ts'
import { getJson, getPage, getPages, httpUrl } from './http.ts'

/** One story from the HN Algolia search API, with only the fields the Sweep reads. */
export interface HnStory {
  objectID: string
  title: string
  url?: string | null
  story_text?: string | null
  points: number
  num_comments: number
  created_at: string
}

/** Titles worth fetching the linked page for: most HN stories are not about security at all. */
const SECURITY =
  /\b(cve|vulnerab\w*|exploit\w*|zero-day|0-day|rce|backdoor\w*|malware|ransomware|breach\w*|compromise[ds]?|security|overflow|injection|patch(es|ed)?)\b/i

/** Threat ID → its Discussions on HN. */
export async function discussionsFor(
  stories: HnStory[],
  threats: Pick<Threat, 'id' | 'advisories'>[],
  fetchPage: (url: string) => Promise<string>,
): Promise<Map<string, Discussion[]>> {
  const ids = new Set(threats.map(t => t.id))
  const byAdvisory = new Map<string, string[]>()
  for (const t of threats)
    for (const a of t.advisories ?? [])
      byAdvisory.set(a.url, [...(byAdvisory.get(a.url) ?? []), t.id])
  const pages = await getPages(
    stories.filter(s => httpUrl(s.url) && SECURITY.test(s.title)).map(s => httpUrl(s.url)),
    fetchPage,
  )
  const out = new Map<string, Discussion[]>()
  for (const s of stories) {
    const d: Discussion = {
      site: 'hn',
      title: s.title,
      url: `https://news.ycombinator.com/item?id=${s.objectID}`,
      points: s.points,
      comments: s.num_comments,
      date: s.created_at.slice(0, 10),
    }
    const link = httpUrl(s.url)
    const named = cvesIn(`${s.title} ${s.story_text ?? ''} ${(link && pages.get(link)) || ''}`)
    const linked = (link && byAdvisory.get(link)) || []
    for (const id of new Set([...named.filter(id => ids.has(id)), ...linked]))
      out.set(id, [...(out.get(id) ?? []), d])
  }
  for (const [id, list] of out)
    out.set(id, list.sort((a, b) => b.points - a.points).slice(0, DISCUSSIONS_PER_THREAT))
  return out
}

const SEARCH = 'https://hn.algolia.com/api/v1/search_by_date'
/** The most hits Algolia serves for one query. */
const HITS_PER_QUERY = 1000
/** A safety stop: 90 days of 100-point stories is about 4 queries. */
const MAX_QUERIES = 20

/**
 * Stories since `since` with at least `minPoints`, newest first. The API serves at most 1,000 hits
 * per query, so it pages backwards by creation time.
 */
export async function fetchHnStories(since: Date, minPoints: number): Promise<HnStory[]> {
  const from = Math.floor(since.getTime() / 1000)
  const out = new Map<string, HnStory>()
  let until = Math.floor(Date.now() / 1000)
  for (let n = 0; n < MAX_QUERIES; n++) {
    // `<=` the oldest second seen so far: stories sharing it are not skipped, and are deduplicated.
    const q = `${SEARCH}?tags=story&hitsPerPage=${HITS_PER_QUERY}&numericFilters=${encodeURIComponent(
      `created_at_i>${from},created_at_i<=${until},points>=${minPoints}`,
    )}`
    const { hits } = await getJson<{ hits: (HnStory & { created_at_i: number })[] }>(q)
    for (const h of hits) if (h.title) out.set(h.objectID, h)
    if (hits.length < HITS_PER_QUERY) break
    until = hits[hits.length - 1]!.created_at_i
  }
  return [...out.values()]
}

/**
 * Discussions for this Sweep's Threats. HN is not a Source: when it cannot be reached the failure
 * is only logged, and each Threat keeps its Discussions from the last Sweep.
 */
export async function collectDiscussions(
  threats: Pick<Threat, 'id' | 'advisories'>[],
  previous: Pick<Threat, 'id' | 'discussions'>[],
  deps: {
    fetchStories: () => Promise<HnStory[]>
    fetchPage?: (url: string) => Promise<string>
    log: (m: string) => void
  },
): Promise<Map<string, Discussion[]>> {
  try {
    const stories = await deps.fetchStories()
    const found = await discussionsFor(stories, threats, deps.fetchPage ?? getPage)
    deps.log(`hn: ok (${stories.length} stories, ${found.size} threats discussed)`)
    return found
  } catch (err) {
    deps.log(`hn: FAILED ${err instanceof Error ? err.message : err}, keeping the last Sweep's`)
    return new Map(previous.filter(t => t.discussions?.length).map(t => [t.id, t.discussions!]))
  }
}
