import type { McpServer } from '@modelcontextprotocol/server'
import { MINE_NEEDS_STACK, searchThreatsTool } from '@watchdog-sec/core/tools'
import type { ToolContext } from '../context.ts'
import { hint } from './common.ts'
import { dispatchHandler } from './read.ts'

export function registerSearchThreats(server: McpServer, ctx: ToolContext): void {
  const { name, ...config } = searchThreatsTool
  const answer = dispatchHandler(ctx, name)
  // Checked before the feed is read, so an agent learns how to fix the call even when the feed is down.
  server.registerTool(name, config, args =>
    args.mine !== undefined && !args.stack ? hint(MINE_NEEDS_STACK) : answer(args),
  )
}
