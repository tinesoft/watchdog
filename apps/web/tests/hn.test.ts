import { describe, expect, it } from 'vitest'
import { collectDiscussions, discussionsFor, type HnStory } from '../scripts/collect/hn.ts'

const story = (o: Partial<HnStory> & { objectID: string }): HnStory => ({
  title: 'Something happened',
  url: null,
  story_text: null,
  points: 150,
  num_comments: 10,
  created_at: '2026-11-20T10:00:00Z',
  ...o,
})
const noPages = async () => {
  throw new Error('no page fetch expected')
}

describe('HN Discussions', () => {
  it('attaches a story to the Threat its title names', async () => {
    const found = await discussionsFor(
      [
        story({
          objectID: '1',
          title: 'OpenSSL: overflow (CVE-2026-121481, CVSS 9.8)',
          points: 376,
          num_comments: 120,
        }),
      ],
      [{ id: 'CVE-2026-121481' }],
      noPages,
    )
    expect(found.get('CVE-2026-121481')).toEqual([
      {
        site: 'hn',
        title: 'OpenSSL: overflow (CVE-2026-121481, CVSS 9.8)',
        url: 'https://news.ycombinator.com/item?id=1',
        points: 376,
        comments: 120,
        date: '2026-11-20',
      },
    ])
  })

  it('reads the linked page of a security story for the CVE it names', async () => {
    const asked: string[] = []
    const page = async (url: string) => {
      asked.push(url)
      return url.includes('java4shell') ? '<p>Tracked as CVE-2026-1001.</p>' : '<p>nothing</p>'
    }
    const found = await discussionsFor(
      [
        story({
          objectID: '2',
          title: 'Java4Shell: RCE in OpenJDK',
          url: 'https://x.test/java4shell',
        }),
        story({ objectID: '3', title: 'Show HN: a synth', url: 'https://x.test/synth' }),
      ],
      [{ id: 'CVE-2026-1001' }],
      page,
    )
    expect(found.get('CVE-2026-1001')?.map(d => d.url)).toEqual([
      'https://news.ycombinator.com/item?id=2',
    ])
    expect(asked).toEqual(['https://x.test/java4shell'])
  })

  it('costs a story only its own match when its page will not load', async () => {
    const found = await discussionsFor(
      [
        story({
          objectID: '4',
          title: 'Critical RCE vulnerability in httpd',
          url: 'https://x.test/down',
        }),
      ],
      [{ id: 'CVE-2026-1001' }],
      async () => {
        throw new Error('503')
      },
    )
    expect(found.size).toBe(0)
  })

  it("attaches a story that links to one of the Threat's Advisories", async () => {
    const found = await discussionsFor(
      [
        story({
          objectID: '5',
          title: 'Spring patch notes',
          url: 'https://spring.io/security/cve-x',
        }),
      ],
      [
        {
          id: 'CVE-2026-2002',
          advisories: [{ source: 'spring', title: 'x', url: 'https://spring.io/security/cve-x' }],
        },
      ],
      async () => '',
    )
    expect(found.get('CVE-2026-2002')?.map(d => d.points)).toEqual([150])
  })

  it('drops a story that names no Threat watchdog holds', async () => {
    const found = await discussionsFor(
      [story({ objectID: '6', title: 'Fix for CVE-2019-0001 lands' })],
      [{ id: 'CVE-2026-1001' }],
      async () => '',
    )
    expect(found.size).toBe(0)
  })

  it('names a story once per Threat, and keeps the 3 with the most points', async () => {
    const found = await discussionsFor(
      [120, 900, 300, 450].map((points, i) =>
        story({ objectID: `p${i}`, title: `CVE-2026-1001 and again CVE-2026-1001 #${i}`, points }),
      ),
      [{ id: 'CVE-2026-1001' }],
      async () => '',
    )
    expect(found.get('CVE-2026-1001')?.map(d => d.points)).toEqual([900, 450, 300])
  })
})

describe('collecting Discussions in a Sweep', () => {
  const kept = [
    {
      site: 'hn' as const,
      title: 'old',
      url: 'https://news.ycombinator.com/item?id=9',
      points: 300,
      comments: 4,
      date: '2026-10-01',
    },
  ]
  it("keeps the last Sweep's Discussions when HN cannot be reached", async () => {
    const logs: string[] = []
    const found = await collectDiscussions(
      [{ id: 'CVE-2026-1001' }],
      [{ id: 'CVE-2026-1001', discussions: kept }],
      {
        fetchStories: async () => {
          throw new Error('HN answered 503')
        },
        fetchPage: async () => '',
        log: m => logs.push(m),
      },
    )
    expect(found.get('CVE-2026-1001')).toEqual(kept)
    expect(logs.join('\n')).toContain('HN answered 503')
  })
  it('replaces them with what HN says now when it answers', async () => {
    const found = await collectDiscussions(
      [{ id: 'CVE-2026-1001' }],
      [{ id: 'CVE-2026-1001', discussions: kept }],
      {
        fetchStories: async () => [
          story({ objectID: '7', title: 'CVE-2026-1001 again', points: 222 }),
        ],
        fetchPage: async () => '',
        log: () => {},
      },
    )
    expect(found.get('CVE-2026-1001')?.map(d => d.points)).toEqual([222])
  })
})
