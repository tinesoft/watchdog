/** Puts the seed fixtures in public/data, unless a Sweep has written real data there. */
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'

/** Whether `file` holds data a Sweep wrote, which the seed must never overwrite. */
function swept(file: URL): boolean {
  try {
    return (JSON.parse(readFileSync(file, 'utf8')) as { sample?: unknown }).sample !== true
  } catch {
    return true
  }
}

/**
 * Copies the fixtures in `from` into `out`. A copy of older fixtures is replaced, so a checkout
 * whose seed changed (a new field, say) builds on the fixtures it has now.
 */
export function seed(out: URL, from: URL): void {
  mkdirSync(out, { recursive: true })
  for (const name of ['threats', 'reports']) {
    const file = new URL(`${name}.json`, out)
    if (!existsSync(file) || !swept(file)) copyFileSync(new URL(`${name}.json`, from), file)
  }
}

if (import.meta.main)
  // The seed lives beside @watchdog-sec/core/testing, which serves it to the tests.
  seed(
    new URL('../public/data/', import.meta.url),
    new URL('seed/', import.meta.resolve('@watchdog-sec/core/testing')),
  )
