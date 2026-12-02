import type { McpServer } from '@modelcontextprotocol/server'
import { sweepStatusTool } from '@watchdog-sec/core/tools'
import type { ToolContext } from '../context.ts'
import { dispatchHandler } from './read.ts'

export function registerSweepStatus(server: McpServer, ctx: ToolContext): void {
  const { name, ...config } = sweepStatusTool
  server.registerTool(name, config, dispatchHandler(ctx, name))
}
