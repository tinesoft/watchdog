import { registerAppTool } from '@modelcontextprotocol/ext-apps/server'
import type { McpServer } from '@modelcontextprotocol/server'
import { getThreatTool } from '@watchdog-sec/core/tools'
import type { ToolContext } from '../context.ts'
import { THREAT_VIEW } from '../views/uris.ts'
import { dispatchHandler } from './read.ts'

/** The `get_threat` handler, over the cached feed. */
export const getThreatHandler = (ctx: ToolContext) => dispatchHandler(ctx, getThreatTool.name)

export function registerGetThreat(server: McpServer, ctx: ToolContext): void {
  const { name, ...config } = getThreatTool
  registerAppTool(
    server,
    name,
    { ...config, _meta: { ui: { resourceUri: THREAT_VIEW } } },
    getThreatHandler(ctx),
  )
}
