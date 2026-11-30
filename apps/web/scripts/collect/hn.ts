import type { Discussion, Threat } from '@watchdog-sec/core'
import { DISCUSSIONS_PER_THREAT } from './config.ts'
import { cvesIn } from './feed.ts'
import { getJson, getText } from './http.ts'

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
const http = (u: string | null | undefined) => (u && /^https?:\/\//i.test(u) ? u : '')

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
  const pages = new Map<string, string>()
  const deep = stories.filter(s => http(s.url) && SECURITY.test(s.title))
  for (let i = 0; i < deep.length; i += 4)
    await Promise.all(
      deep.slice(i, i + 4).map(async s => {
        try {
          pages.set(s.objectID, await fetchPage(http(s.url)))
        } catch {
          /* a page that will not load only costs its own matches */
        }
      }),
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
    const named = cvesIn(`${s.title} ${s.story_text ?? ''} ${pages.get(s.objectID) ?? ''}`)
    const linked = byAdvisory.get(http(s.url)) ?? []
    for (const id of new Set([...named.filter(id => ids.has(id)), ...linked]))
      out.set(id, [...(out.get(id) ?? []), d])
  }
  for (const [id, list] of out)
    out.set(id, list.sort((a, b) => b.points - a.points).slice(0, DISCUSSIONS_PER_THREAT))
  return out
}

const SEARCH = 'https://hn.algolia.com/api/v1/search_by_date'

/**
 * Stories since `since` with at least `minPoints`, newest first. The API serves at most 1,000 hits
 * per query, so it pages backwards by creation time.
 */
export async function fetchHnStories(since: Date, minPoints: number): Promise<HnStory[]> {
  const from = Math.floor(since.getTime() / 1000)
  const out: HnStory[] = []
  let before = Math.floor(Date.now() / 1000) + 1
  for (let page = 0; page < 20; page++) {
    const q = `${SEARCH}?tags=story&hitsPerPage=1000&numericFilters=${encodeURIComponent(
      `created_at_i>${from},created_at_i<${before},points>=${minPoints}`,
    )}`
    const { hits } = await getJson<{ hits: (HnStory & { created_at_i: number })[] }>(q)
    out.push(...hits.filter(h => h.title))
    if (hits.length < 1000) break
    before = hits[hits.length - 1]!.created_at_i
  }
  return out
}

/** The pages HN stories link to, read for the CVE IDs they name. */
export const fetchStoryPage = (url: string) => getText(url, { retries: 1, timeoutMs: 20_000 })
