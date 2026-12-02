import type { McpServer } from '@modelcontextprotocol/server'
import { searchThreatsTool } from '@watchdog-sec/core/tools'
import type { ToolContext } from '../context.ts'
import { dispatchHandler } from './read.ts'

export function registerSearchThreats(server: McpServer, ctx: ToolContext): void {
  const { name, ...config } = searchThreatsTool
  server.registerTool(name, config, dispatchHandler(ctx, name))
}
