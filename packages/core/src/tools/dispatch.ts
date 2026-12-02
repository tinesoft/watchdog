import type * as z from 'zod/v4'
import type { SweepData, ToolResult } from './data.ts'
import { getThreat, getThreatTool } from './get-threat.ts'
import { scanDependencies, scanTool } from './scan-dependencies.ts'
import { searchThreats, searchThreatsTool } from './search-threats.ts'
import { sweepStatus, sweepStatusTool } from './sweep-status.ts'

/**
 * The user's context (Stack, Triage statuses, notes, seen). Reserved: no tool reads it yet, and
 * without it every result is the stdio MCP server's, field for field.
 */
export type UserContext = Record<string, never>

/* eslint-disable @typescript-eslint/no-explicit-any */
const TOOLS = {
  get_threat: { def: getThreatTool, run: getThreat },
  search_threats: { def: searchThreatsTool, run: searchThreats },
  scan_dependencies: { def: scanTool, run: scanDependencies },
  sweep_status: { def: sweepStatusTool, run: sweepStatus },
} satisfies Record<
  string,
  { def: { inputSchema: z.ZodType }; run: (input: any, data: SweepData) => ToolResult<any> }
>
/* eslint-enable @typescript-eslint/no-explicit-any */

export type ToolName = keyof typeof TOOLS
export const TOOL_NAMES = Object.keys(TOOLS) as ToolName[]
export type ToolInput<N extends ToolName> = z.input<(typeof TOOLS)[N]['def']['inputSchema']>
export type ToolOutput<N extends ToolName> = z.infer<(typeof TOOLS)[N]['def']['outputSchema']>

/**
 * Answers one tool call from the Sweep data. Pure: no I/O, no clock (`data.now` is the time). The
 * input is checked against the tool's input schema, with its defaults applied.
 */
export function dispatch<N extends ToolName>(
  name: N,
  input: ToolInput<N>,
  data: SweepData,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- ticket 03 reads it
  _user?: UserContext,
): ToolResult<ToolOutput<N>> {
  const tool = TOOLS[name]
  const parsed = tool.def.inputSchema.safeParse(input)
  if (!parsed.success) return { error: `Invalid input for ${name}: ${parsed.error.message}` }
  return tool.run(parsed.data as never, data) as ToolResult<ToolOutput<N>>
}
