import { McpServer } from '@modelcontextprotocol/server'
import { registerViews } from './apps.ts'
import { VERSION } from './config.ts'
import { feedOf, type ServerDeps, type ToolContext } from './context.ts'
import { registerCheckRepo } from './prompts/check-repo.ts'
import { registerGetThreat } from './tools/get-threat.ts'
import { registerScanDependencies } from './tools/scan-dependencies.ts'
import { registerSearchThreats } from './tools/search-threats.ts'
import { registerSweepStatus } from './tools/sweep-status.ts'

export type { ServerDeps } from './context.ts'
export { feedOf } from './context.ts'

/**
 * Builds the MCP server. Every dependency on the outside world comes in through `deps`, and calls
 * with the same `deps` object share one feed cache.
 */
export function createServer(deps: ServerDeps): McpServer {
  const server = new McpServer(
    { name: 'watchdog', title: 'watchdog', version: VERSION },
    {
      instructions:
        "watchdog's public Threat feed: critical vulnerabilities, merged from many Sources three times a day. Look up a Threat, search the feed, Scan dependency files, or check when the last Sweep ran. Nothing is stored between calls: pass the user's `stack` (their Stack entries, such as `next` or `next@15.1.0`) on each call that takes it.",
    },
  )
  const ctx: ToolContext = { deps, feed: feedOf(deps) }
  registerGetThreat(server, ctx)
  registerSearchThreats(server, ctx)
  registerScanDependencies(server, ctx)
  registerSweepStatus(server, ctx)
  registerCheckRepo(server)
  registerViews(server)
  return server
}
