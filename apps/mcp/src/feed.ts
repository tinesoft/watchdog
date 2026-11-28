import type { Dataset, FieldReport, SweepStatus, Threat } from '@watchdog-sec/core'
import { USER_AGENT } from './config.ts'

export const TTL_MS = 10 * 60_000
export const FIRST_BACKOFF_MS = 60_000
export const MAX_BACKOFF_MS = 10 * 60_000
export const TIMEOUT_MS = 10_000

/** The three published files, accepted together. */
export interface Snapshot {
  threats: Dataset<Threat>
  reports: Dataset<FieldReport>
  /** Absent on a sample feed, which no Sweep has written yet. */
  status: SweepStatus | null
  collectedAt: string | null
  sample: boolean
}

export interface FeedRead {
  snap: Snapshot
  /** The last refresh failed, so this is the last complete snapshot. */
  stale: boolean
}

export class FeedUnavailable extends Error {
  constructor() {
    super("watchdog's feed is unreachable, try again")
  }
}

export interface FeedDeps {
  fetch: typeof fetch
  now: () => Date
  feedUrl: string
  timeoutMs?: number
}

type Name = 'threats' | 'reports' | 'status'
interface File<T> {
  body: T | null
  etag: string | null
}

/** A conditional GET: `null` body means 304 Not Modified, or 404 for an optional file. */
async function getJson<T>(
  deps: FeedDeps,
  name: Name,
  etag: string | null,
  optional = false,
): Promise<File<T> | 'unchanged'> {
  const headers: Record<string, string> = { 'user-agent': USER_AGENT, accept: 'application/json' }
  if (etag) headers['if-none-match'] = etag
  const res = await deps.fetch(new URL(`${name}.json`, deps.feedUrl), {
    headers,
    signal: AbortSignal.timeout(deps.timeoutMs ?? TIMEOUT_MS),
  })
  if (res.status === 304) return 'unchanged'
  if (optional && res.status === 404) return { body: null, etag: null }
  if (!res.ok) throw new Error(`${name}.json answered ${res.status}`)
  return { body: (await res.json()) as T, etag: res.headers.get('etag') }
}

/**
 * The published feed, cached in memory. One snapshot is served for a fixed TTL; after it, the next
 * call revalidates `status.json` with its ETag and refetches the other two files only when
 * `collectedAt` moved. A failed refresh serves the last snapshot as stale and backs off.
 */
export class Feed {
  private snap: Snapshot | null = null
  private etags: Record<Name, string | null> = { threats: null, reports: null, status: null }
  private freshUntil = 0
  private retryAt = 0
  private backoff = FIRST_BACKOFF_MS
  private failed = false
  private inflight: Promise<FeedRead> | null = null

  constructor(private readonly deps: FeedDeps) {}

  get feedUrl(): string {
    return this.deps.feedUrl
  }

  /** The current snapshot, refreshing it first when due. Throws FeedUnavailable when there is none. */
  read(): Promise<FeedRead> {
    const t = this.deps.now().getTime()
    if (this.snap && !this.failed && t < this.freshUntil)
      return Promise.resolve({ snap: this.snap, stale: false })
    if (this.snap && this.failed && t < this.retryAt)
      return Promise.resolve({ snap: this.snap, stale: true })
    // Concurrent calls share the fetch in flight.
    this.inflight ??= this.refresh(t).finally(() => (this.inflight = null))
    return this.inflight
  }

  /** The startup prefetch: never awaited by `initialize`, and its failure is silent. */
  prefetch(): void {
    this.read().catch(() => {})
  }

  private async refresh(t: number): Promise<FeedRead> {
    try {
      if (this.snap) await this.revalidate()
      else await this.load()
      this.failed = false
      this.backoff = FIRST_BACKOFF_MS
      this.freshUntil = t + TTL_MS
      return { snap: this.snap!, stale: false }
    } catch {
      if (!this.snap) throw new FeedUnavailable()
      this.failed = true
      this.retryAt = t + this.backoff
      this.backoff = Math.min(this.backoff * 2, MAX_BACKOFF_MS)
      return { snap: this.snap, stale: true }
    }
  }

  /** The first load accepts the three files even when their `collectedAt` disagree. */
  private async load(): Promise<void> {
    const [threats, reports, status] = await Promise.all([
      getJson<Dataset<Threat>>(this.deps, 'threats', null),
      getJson<Dataset<FieldReport>>(this.deps, 'reports', null),
      getJson<SweepStatus>(this.deps, 'status', null, true),
    ])
    if (threats === 'unchanged' || reports === 'unchanged' || status === 'unchanged')
      throw new Error('unexpected 304')
    this.accept(threats, reports, status)
  }

  private async revalidate(): Promise<void> {
    const old = this.snap!
    const status = await getJson<SweepStatus>(this.deps, 'status', this.etags.status, true)
    if (status === 'unchanged') return
    // Only a sample feed has no status.json: on a swept one, losing it is a failure.
    if (!status.body && !old.sample) throw new Error('status.json is missing')
    const collectedAt = status.body?.collectedAt ?? null
    if (collectedAt === old.collectedAt) {
      this.etags.status = status.etag
      this.snap = { ...old, status: status.body }
      return
    }
    const [threats, reports] = await Promise.all([
      getJson<Dataset<Threat>>(this.deps, 'threats', this.etags.threats),
      getJson<Dataset<FieldReport>>(this.deps, 'reports', this.etags.reports),
    ])
    const t = threats === 'unchanged' ? { body: old.threats, etag: this.etags.threats } : threats
    const r = reports === 'unchanged' ? { body: old.reports, etag: this.etags.reports } : reports
    // A deploy in progress: keep the previous snapshot and look again at the next TTL.
    if (t.body?.collectedAt !== collectedAt || r.body?.collectedAt !== collectedAt) return
    this.accept(t, r, status)
  }

  private accept(
    threats: File<Dataset<Threat>>,
    reports: File<Dataset<FieldReport>>,
    status: File<SweepStatus>,
  ): void {
    const tb = threats.body
    const rb = reports.body
    if (!tb || !Array.isArray(tb.items) || !rb || !Array.isArray(rb.items))
      throw new Error('malformed feed')
    // Only a sample feed, from before the first Sweep, has no status.json.
    if (!status.body && !tb.sample) throw new Error('status.json is missing')
    this.snap = {
      threats: tb,
      reports: rb,
      status: status.body,
      collectedAt: status.body?.collectedAt ?? tb.collectedAt,
      sample: tb.sample,
    }
    this.etags = { threats: threats.etag, reports: reports.etag, status: status.etag }
  }
}
