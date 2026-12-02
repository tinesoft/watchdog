/** watchdog's own published feed. */
export const DEFAULT_FEED_URL = 'https://tinesoft.github.io/watchdog/data/'

/** watchdog's site, beside the feed's `data/` folder. */
export const siteOf = (feedUrl: string) => new URL('../', feedUrl).toString()
export const threatUrl = (feedUrl: string, id: string) => `${siteOf(feedUrl)}#${id}`
