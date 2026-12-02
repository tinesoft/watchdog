import { DEFAULT_FEED_URL } from '@watchdog-sec/core/tools'
import pkg from '../package.json' with { type: 'json' }

export { DEFAULT_FEED_URL }

export const VERSION = pkg.version
export const SITE_URL = 'https://tinesoft.github.io/watchdog/'
/** Names the client and where it comes from, and nothing about the user, their machine or host. */
export const USER_AGENT = `watchdog-mcp/${VERSION} (+https://github.com/tinesoft/watchdog)`

/**
 * The feed's base URL from `WATCHDOG_FEED_URL`, or the default. It must be an absolute http(s) URL;
 * a trailing `/` is added. Throws with a message fit for stderr.
 */
export function parseFeedUrl(value: string | undefined): string {
  if (value === undefined || value.trim() === '') return DEFAULT_FEED_URL
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    throw new Error(
      `WATCHDOG_FEED_URL must be an absolute http(s) URL, such as ${DEFAULT_FEED_URL}`,
    )
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:')
    throw new Error(`WATCHDOG_FEED_URL must use http or https, not ${url.protocol}`)
  const s = url.toString()
  return s.endsWith('/') ? s : `${s}/`
}
