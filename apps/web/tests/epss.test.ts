import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { EPSS_URL, attachEpss, fetchEpss, parseEpss, reuseEpss } from '../scripts/collect/epss.ts'
import { runner } from '../scripts/collect/run.ts'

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

describe('attachEpss', () => {
  const scores = new Map([
    ['CVE-2026-1001', { score: 0.123456, percentile: 0.987654 }],
    ['CVE-2026-1002', { score: 0.00041234, percentile: 0.1 }],
  ])

  it('gives each scored CVE its Exploit likelihood, to 4 significant digits', () => {
    const threats = [{ id: 'CVE-2026-1001' }, { id: 'CVE-2026-1002' }]
    attachEpss(threats, scores)
    expect(threats).toEqual([
      { id: 'CVE-2026-1001', epss: { score: 0.1235, percentile: 0.9877 } },
      { id: 'CVE-2026-1002', epss: { score: 0.0004123, percentile: 0.1 } },
    ])
  })

  it('leaves a GHSA-only Threat and an unscored CVE without one', () => {
    const threats = [{ id: 'GHSA-abcd-efgh-ijkl' }, { id: 'CVE-2026-9999' }]
    attachEpss(threats, scores)
    expect(threats).toEqual([{ id: 'GHSA-abcd-efgh-ijkl' }, { id: 'CVE-2026-9999' }])
  })

  it("drops a carried-over Threat's old score when today's file no longer scores it", () => {
    const threats = [{ id: 'CVE-2026-9999', epss: { score: 0.2, percentile: 0.95 } }]
    attachEpss(threats, scores)
    expect(threats).toEqual([{ id: 'CVE-2026-9999' }])
  })
})

describe('reuseEpss', () => {
  it("gives each Threat the last Sweep's score, for when today's file could not be read", () => {
    const threats = [{ id: 'CVE-2026-1001' }, { id: 'CVE-2026-1003' }]
    reuseEpss(threats, [
      { id: 'CVE-2026-1001', epss: { score: 0.2, percentile: 0.95 } },
      { id: 'CVE-2026-1003' },
    ])
    expect(threats).toEqual([
      { id: 'CVE-2026-1001', epss: { score: 0.2, percentile: 0.95 } },
      { id: 'CVE-2026-1003' },
    ])
  })
})

describe('the first-epss Source status', () => {
  it('counts the scored CVEs after a good download', async () => {
    const { run, status } = runner(() => {})
    const fake = (async () =>
      new Response(gzipSync(FILE), { status: 200 })) as unknown as typeof fetch
    const scores = await run(
      'first-epss',
      () => fetchEpss(fake),
      r => r.size,
    )
    expect(scores?.size).toBe(2)
    expect(status).toEqual([{ id: 'first-epss', ok: true, count: 2 }])
  })

  it('records the failure, and gives no scores so the last Sweep is kept', async () => {
    const logged: string[] = []
    const { run, status } = runner(m => logged.push(m))
    const fake = (async () => new Response('', { status: 404 })) as unknown as typeof fetch
    const scores = await run(
      'first-epss',
      () => fetchEpss(fake),
      r => r.size,
    )
    expect(scores).toBeNull()
    expect(status).toEqual([
      { id: 'first-epss', ok: false, count: 0, error: `${EPSS_URL} answered 404` },
    ])
    expect(logged).toEqual([`first-epss: FAILED ${EPSS_URL} answered 404`])
  })
})
