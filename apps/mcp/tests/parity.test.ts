import { seedReports, seedThreats } from '@watchdog-sec/core/testing'
import { dispatch, type SweepData, type ToolName } from '@watchdog-sec/core/tools'
import { describe, expect, it } from 'vitest'
import { COLLECTED_AT, connect, dataOf, FEED_URL, sweptFiles, textOf } from './harness.ts'

// The shared dispatcher, called with no user context, answers exactly as the stdio server does.
const data: SweepData = {
  threats: seedThreats.items,
  reports: seedReports.items,
  status: sweptFiles().status,
  collectedAt: COLLECTED_AT,
  sample: false,
  stale: false,
  feedUrl: FEED_URL,
  now: new Date('2026-11-26T10:05:00Z'),
}

const lock = JSON.stringify({
  lockfileVersion: 3,
  packages: { '': {}, 'node_modules/next': { version: '14.1.0' } },
})

const CALLS: [ToolName, Record<string, unknown>][] = [
  ['sweep_status', {}],
  ['get_threat', { id: 'cve-2021-44228' }],
  ['get_threat', { id: 'CVE-2024-3094', stack: ['xz'] }],
  ['get_threat', { id: 'GHSA-abcd-efgh-ijkl' }],
  ['search_threats', {}],
  ['search_threats', { limit: 5, offset: 5, stack: ['next', 'log4j'] }],
  ['search_threats', { mine: true, stack: ['log4j'], severity: 'high' }],
  ['search_threats', { mine: true }],
  ['get_threat', { id: 'CVE-2025-29927', stack: ['next@15.1.0'] }],
  ['get_threat', { id: 'CVE-2025-29927', stack: ['next@10.0.0'] }],
  ['get_threat', { id: 'CVE-2021-44228', stack: ['log4j@2.14.1'] }],
  ['search_threats', { stack: ['next@15.1.0', 'openssh@9.6p1', 'log4j-core@2.17.1', 'xz'] }],
  ['search_threats', { mine: true, stack: ['next@10.0.0', 'openssh@9.6p1'] }],
  ['get_threat', { id: 'CVE-2025-29927', stack: ['next@7.x'] }],
  ['search_threats', { stack: ['xz', 'next@'] }],
  [
    'scan_dependencies',
    { contents: [{ fileName: 'package-lock.json', text: lock }, { text: 'x' }] },
  ],
  ['scan_dependencies', {}],
]

describe('the shared dispatcher', () => {
  it.each(CALLS)('answers %s %j as the stdio server does', async (name, args) => {
    const { client } = await connect()
    const r = await client.callTool({ name, arguments: args })
    const d = dispatch(name, args as never, data)
    if ('error' in d) {
      expect(r.isError).toBe(true)
      expect(textOf(r)).toBe(d.error)
    } else {
      expect(r.isError).toBeFalsy()
      expect(dataOf(r)).toEqual(d.structured)
      expect(textOf(r)).toBe(d.text)
    }
  })
})
