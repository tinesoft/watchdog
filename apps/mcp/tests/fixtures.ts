import type { Dataset, FieldReport, SweepStatus, Threat } from '@watchdog-sec/core'
import { seedReports, seedThreats } from '@watchdog-sec/core/testing'

export const COLLECTED_AT = '2026-11-26T07:05:00Z'
export const FEED_URL = 'https://tinesoft.github.io/watchdog/data/'

export interface Files {
  threats: Dataset<Threat>
  reports: Dataset<FieldReport>
  status: SweepStatus | null
}

/** The seed Threats and Field reports as one Sweep's snapshot. */
export function sweptFiles(collectedAt = COLLECTED_AT, threats = seedThreats.items): Files {
  return {
    threats: { sample: false, collectedAt, items: threats },
    reports: { ...seedReports, sample: false, collectedAt },
    status: {
      collectedAt,
      sources: [
        { id: 'nvd', ok: true, count: 812 },
        { id: 'ghsa', ok: true, count: 190 },
        { id: 'cisa-kev', ok: false, count: 0, error: 'HTTP 503' },
      ],
    },
  }
}
