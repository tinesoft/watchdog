import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { parseFeedUrl } from './config.ts'
import { createServer, feedOf, type ServerDeps } from './server.ts'

let feedUrl: string
try {
  feedUrl = parseFeedUrl(process.env.WATCHDOG_FEED_URL)
} catch (err) {
  console.error(`watchdog-mcp: ${(err as Error).message}`)
  process.exit(1)
}

const deps: ServerDeps = { fetch, now: () => new Date(), cwd: process.cwd(), feedUrl }
const handle = serveStdio(() => createServer(deps))
// initialize never waits on the network: warm the cache in the background, silently.
feedOf(deps).prefetch()
process.on('SIGINT', () => void handle.close())
process.on('SIGTERM', () => void handle.close())
