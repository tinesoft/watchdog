/**
 * The Sweep runs at these UTC hours, at minute `SWEEP_MINUTE_UTC` (cron `23 1,9,17 * * *` in
 * .github/workflows/deploy.yml): a workday slot in APAC, EMEA and the Americas.
 */
export const SWEEP_HOURS_UTC = [1, 9, 17] as const
/** Off the hour, when GitHub's scheduler is least loaded and drops or delays fewer runs. */
export const SWEEP_MINUTE_UTC = 23

export function nextSweep(now: Date): Date {
  for (let day = 0; day < 2; day++) {
    for (const h of SWEEP_HOURS_UTC) {
      const d = new Date(
        Date.UTC(
          now.getUTCFullYear(),
          now.getUTCMonth(),
          now.getUTCDate() + day,
          h,
          SWEEP_MINUTE_UTC,
        ),
      )
      if (d.getTime() > now.getTime()) return d
    }
  }
  throw new Error('unreachable')
}

export function ago(from: Date, now: Date): string {
  const min = Math.max(0, Math.round((now.getTime() - from.getTime()) / 60000))
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  return h < 48 ? `${h} h` : `${Math.floor(h / 24)} d`
}

/** "22h00": time until the next Sweep. */
export function until(to: Date, now: Date): string {
  const min = Math.max(0, Math.round((to.getTime() - now.getTime()) / 60000))
  return `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`
}

/** The `n` scheduled Sweep times at or before `now`, latest first. */
export function lastSweeps(now: Date, n: number): Date[] {
  const out: Date[] = []
  for (let day = 0; out.length < n; day--) {
    for (const h of [...SWEEP_HOURS_UTC].reverse()) {
      const d = new Date(
        Date.UTC(
          now.getUTCFullYear(),
          now.getUTCMonth(),
          now.getUTCDate() + day,
          h,
          SWEEP_MINUTE_UTC,
        ),
      )
      if (d.getTime() <= now.getTime() && out.length < n) out.push(d)
    }
  }
  return out
}

/**
 * Whether the Sweep itself is late: `collectedAt` is older than the last two scheduled Sweep
 * times, so at least two runs in a row are missing. Sample data has no `collectedAt` and is never
 * overdue.
 */
export function isOverdue(collectedAt: string | null, now: Date): boolean {
  if (!collectedAt) return false
  return new Date(collectedAt).getTime() < lastSweeps(now, 2)[1]!.getTime()
}
