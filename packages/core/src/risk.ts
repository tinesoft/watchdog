import type { Threat } from './types.ts'

/** The Exploit likelihood (a probability, not a percentile) from which a Threat ranks above CVSS. */
export const EPSS_BAND = 0.1

/** What a Threat needs to be put in Risk order. */
export type RiskFields = Pick<Threat, 'id' | 'exploited' | 'cvss' | 'epss' | 'published'>

const inBand = (t: RiskFields) => (t.epss?.score ?? 0) >= EPSS_BAND

/**
 * The Risk order used everywhere a list is sorted, tier by tier: Exploited, then Mine, then an
 * Exploit likelihood of at least `EPSS_BAND`, then CVSS, then Exploit likelihood (none last),
 * then latest published, then id. Without `mine` nothing counts as Mine (Scan has no Stack).
 */
export function byRiskOrder<T extends RiskFields>(
  mine: (t: T) => boolean = () => false,
): (a: T, b: T) => number {
  return (a, b) =>
    +b.exploited - +a.exploited ||
    +mine(b) - +mine(a) ||
    +inBand(b) - +inBand(a) ||
    b.cvss - a.cvss ||
    (b.epss?.score ?? -1) - (a.epss?.score ?? -1) ||
    b.published.localeCompare(a.published) ||
    a.id.localeCompare(b.id)
}

/**
 * The Risk order in words, for copy that states it. `mine: false` leaves out Mine, for lists with
 * no Stack (Scan).
 */
export function riskOrderText({ mine = true }: { mine?: boolean } = {}): string {
  return [
    'Exploited',
    ...(mine ? ['Mine'] : []),
    `an Exploit likelihood of at least ${Math.round(EPSS_BAND * 100)}%`,
    'CVSS',
    'Exploit likelihood',
  ].join(', then ')
}
