/** Test-only fixtures: the seed data shipped before the first Sweep, and the 2,534-Threat feed. */
import type { Dataset, FieldReport, Threat } from '../types.ts'
import reports from './seed/reports.json' with { type: 'json' }
import threats from './seed/threats.json' with { type: 'json' }

export { largeDataset, largeThreats } from './large.ts'

export const seedThreats = threats as Dataset<Threat>
export const seedReports = reports as Dataset<FieldReport>
