/** The product a Threat carries when no Source names one. */
export const NO_PRODUCT = 'Unidentified product'

export type Severity = 'critical' | 'high' | 'medium'
export type Category = 'packages' | 'languages' | 'os' | 'ai' | 'tools' | 'supply'
export type ThreatType = 'bug' | 'worm' | 'virus' | 'trojan' | 'hacker'
export type TriageStatus = 'investigating' | 'patched' | 'not_affected' | 'ignored'

/** Exploit likelihood: FIRST's EPSS forecast of exploitation in the next 30 days. */
export interface ExploitLikelihood {
  /** The probability of exploitation in the next 30 days, 0–1. */
  score: number
  /** The share of scored CVEs with a lower score, 0–1. */
  percentile: number
}

/** One vulnerability, merged from every source that mentions it. */
export interface Threat {
  id: string
  title: string
  summary: string
  cvss: number
  severity: Severity
  published: string
  product: string
  exploited: boolean
  category: Category
  threat: ThreatType
  eco: string | null
  pkg: string
  affected: string | null
  fixed: string | null
  kevAction: string | null
  /** Absent when there is no estimate (no CVE ID, or not scored yet). */
  epss?: ExploitLikelihood
  /** Ids of the Sources that reported this Threat. Absent on seed data. */
  sources?: string[]
  /** Other Sources' published records about it. */
  advisories?: Advisory[]
  /** Community threads about it, most points first. */
  discussions?: Discussion[]
}

/** One source's published record about a Threat. */
export interface Advisory {
  source: string
  title: string
  url: string
}

/** A community thread about a Threat, with how much attention it drew. Not an Advisory. */
export interface Discussion {
  site: 'hn'
  title: string
  /** The thread itself, not the page it links to. */
  url: string
  points: number
  comments: number
  /** YYYY-MM-DD */
  date: string
}

export interface FieldReport {
  lab: string
  key: string
  date: string
  title: string
  summary: string
  cves: string[]
  url: string
}

/** What a Sweep publishes. `sample` is true for the seed fixtures shipped before the first Sweep. */
export interface Dataset<T> {
  sample: boolean
  collectedAt: string | null
  items: T[]
}

export interface SourceItem {
  /** Stable id, matched with the Sweep's status file. */
  id: string
  name: string
  url: string
  host: string
  /** collected: a Sweep fetches it. link-only: listed, but has no usable public feed. */
  mode: 'collected' | 'link-only'
}

/** The result of one Source in the latest Sweep. */
export interface SourceStatus {
  id: string
  ok: boolean
  count: number
  error?: string
}

export interface SweepStatus {
  collectedAt: string
  sources: SourceStatus[]
}

export interface SourceGroup {
  name: string
  desc: string
  color: string
  icon: 'gov' | 'vendor' | 'db' | 'secvendor' | 'news'
  items: SourceItem[]
}

export interface CatalogEntry {
  label: string
  kind: string
}
