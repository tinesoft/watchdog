import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { EPSS_URL, fetchEpss, parseEpss } from '../scripts/collect/epss.ts'

const FILE = `#model_version:v2026.06.15,score_date:2026-12-04T12:00:22Z
cve,epss,percentile
CVE-1999-0001,0.04753,0.92122
CVE-2026-1001,0.27858,0.9814
`

describe('parseEpss', () => {
  it('reads each CVE score past the comment and header lines', () =>
    expect(parseEpss(FILE)).toEqual(
      new Map([
        ['CVE-1999-0001', { score: 0.04753, percentile: 0.92122 }],
        ['CVE-2026-1001', { score: 0.27858, percentile: 0.9814 }],
      ]),
    ))
})

describe('fetchEpss', () => {
  it('downloads the gzipped score file and reads it', async () => {
    const asked: string[] = []
    const fake = (async (url: string) => {
      asked.push(url)
      return new Response(gzipSync(FILE), { status: 200 })
    }) as unknown as typeof fetch
    const scores = await fetchEpss(fake)
    expect(asked).toEqual([EPSS_URL])
    expect(scores.get('CVE-2026-1001')).toEqual({ score: 0.27858, percentile: 0.9814 })
  })

  it('fails when the file holds no scores', async () => {
    const fake = (async () =>
      new Response(gzipSync('<html>moved</html>'), { status: 200 })) as unknown as typeof fetch
    await expect(fetchEpss(fake)).rejects.toThrow(/no scores/)
  })
})
