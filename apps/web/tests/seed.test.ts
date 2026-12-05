import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'
import { seed } from '../scripts/seed.ts'

const dir = () => pathToFileURL(`${mkdtempSync(`${tmpdir()}/wd-seed-`)}/`)

/** A fixtures folder holding `threats` and `reports` as given. */
function fixtures(threats: object, reports: object): URL {
  const from = dir()
  writeFileSync(new URL('threats.json', from), JSON.stringify(threats))
  writeFileSync(new URL('reports.json', from), JSON.stringify(reports))
  return from
}

const read = (out: URL, name: string) =>
  JSON.parse(readFileSync(new URL(`${name}.json`, out), 'utf8'))

describe('seed', () => {
  const now = { sample: true, collectedAt: null, items: [{ id: 'CVE-NEW' }] }
  const reports = { sample: true, collectedAt: null, items: [] }

  it('copies the fixtures into an empty data folder', () => {
    const out = dir()
    seed(out, fixtures(now, reports))
    expect(read(out, 'threats')).toEqual(now)
  })

  it('refreshes a copy of older fixtures', () => {
    const out = dir()
    writeFileSync(
      new URL('threats.json', out),
      JSON.stringify({ ...now, items: [{ id: 'CVE-OLD' }] }),
    )
    seed(out, fixtures(now, reports))
    expect(read(out, 'threats')).toEqual(now)
  })

  it('keeps what a Sweep wrote', () => {
    const out = dir()
    const swept = {
      sample: false,
      collectedAt: '2026-12-05T00:00:00Z',
      items: [{ id: 'CVE-REAL' }],
    }
    writeFileSync(new URL('threats.json', out), JSON.stringify(swept))
    seed(out, fixtures(now, reports))
    expect(read(out, 'threats')).toEqual(swept)
  })
})
