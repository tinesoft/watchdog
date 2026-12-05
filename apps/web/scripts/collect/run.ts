import type { SourceStatus } from '@watchdog-sec/core'

/**
 * Runs each Source of a Sweep and records how it went, for status.json and the Sources page. A
 * failed Source gives null, so the caller can carry over what the last Sweep knew about it.
 */
export function runner(log: (m: string) => void) {
  const status: SourceStatus[] = []
  async function run<T>(
    id: string,
    fn: () => Promise<T>,
    count: (r: T) => number,
  ): Promise<T | null> {
    try {
      const r = await fn()
      status.push({ id, ok: true, count: count(r) })
      log(`${id}: ok (${count(r)})`)
      return r
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err)
      status.push({ id, ok: false, count: 0, error })
      log(`${id}: FAILED ${error}`)
      return null
    }
  }
  return { run, status }
}
