import * as z from 'zod/v4'
import type { SweepData, ToolResult, WriteResult } from './data.ts'
import { getThreat, getThreatTool, pageGetThreatInput, pageGetThreatOutput } from './get-threat.ts'
import { getInbox, getInboxTool } from './get-inbox.ts'
import { pageScanInput, pageScanOutput, scanDependencies, scanTool } from './scan-dependencies.ts'
import {
  pageSearchThreatsInput,
  pageSearchThreatsOutput,
  searchThreats,
  searchThreatsTool,
} from './search-threats.ts'
import { setNote, setNoteTool } from './set-note.ts'
import { setTriageStatus, setTriageStatusTool } from './set-triage-status.ts'
import { sweepStatus, sweepStatusTool } from './sweep-status.ts'
import { updateStack, updateStackTool } from './update-stack.ts'
import type { UserContext } from './user.ts'

export type { UserContext } from './user.ts'

/** A Page tool only reads, and its Threat text comes from outside Sources: treat it as data. */
export const PAGE_READ = { readOnlyHint: true, untrustedContentHint: true } as const

interface PageVariant {
  /** A Page-only tool has no stdio definition to take its title from. */
  title?: string
  inputSchema: z.ZodType
  outputSchema: z.ZodType
  description: string
  annotations: Record<string, boolean>
}

const USER_NOTE =
  " In this tab every Threat carries the user's Triage status, note and whether it is in their Inbox, and `mine` follows their Stack."

/* eslint-disable @typescript-eslint/no-explicit-any */
const TOOLS = {
  get_threat: {
    def: getThreatTool,
    run: getThreat,
    page: {
      inputSchema: pageGetThreatInput,
      outputSchema: pageGetThreatOutput,
      description: getThreatTool.description + USER_NOTE,
      annotations: PAGE_READ,
    },
  },
  search_threats: {
    def: searchThreatsTool,
    run: searchThreats,
    page: {
      inputSchema: pageSearchThreatsInput,
      outputSchema: pageSearchThreatsOutput,
      description:
        searchThreatsTool.description.replace(
          'or publication date',
          'publication date, or Triage status',
        ) + USER_NOTE,
      annotations: PAGE_READ,
    },
  },
  scan_dependencies: {
    def: scanTool,
    run: scanDependencies,
    page: {
      inputSchema: pageScanInput,
      outputSchema: pageScanOutput,
      description:
        "Scan dependency files the user gives you against watchdog's feed and get a fix plan: each vulnerable dependency, its Threats, the version to upgrade to, and the command. Pass each file's contents with its name. Nothing leaves the browser." +
        USER_NOTE,
      annotations: PAGE_READ,
    },
  },
  sweep_status: {
    def: sweepStatusTool,
    run: sweepStatus,
    page: {
      inputSchema: sweepStatusTool.inputSchema,
      outputSchema: sweepStatusTool.outputSchema,
      description: sweepStatusTool.description,
      annotations: PAGE_READ,
    },
  },
  // Page-only: the Inbox is the user's own, so the stdio server has no such tool.
  get_inbox: {
    run: getInbox,
    page: {
      title: getInboxTool.title,
      inputSchema: getInboxTool.inputSchema,
      outputSchema: getInboxTool.outputSchema,
      description: getInboxTool.description + USER_NOTE,
      annotations: PAGE_READ,
    },
  },
  set_triage_status: { write: setTriageStatus, page: setTriageStatusTool },
  update_stack: { write: updateStack, page: updateStackTool },
  set_note: { write: setNote, page: setNoteTool },
} satisfies Record<
  string,
  | {
      def?: { inputSchema: z.ZodType }
      run: (input: any, data: SweepData, user?: UserContext) => ToolResult<any>
      page?: PageVariant
    }
  /** A write: Page-only, so it always has the user context it changes. */
  | {
      write: (input: any, data: SweepData, user: UserContext) => WriteResult<any>
      page: PageVariant
    }
>
/* eslint-enable @typescript-eslint/no-explicit-any */

/** The tools the stdio MCP server offers: those with a definition outside the page. */
export type ToolName = {
  [K in keyof typeof TOOLS]: (typeof TOOLS)[K] extends { def: unknown } ? K : never
}[keyof typeof TOOLS]
export const TOOL_NAMES = (Object.keys(TOOLS) as (keyof typeof TOOLS)[]).filter(
  (n): n is ToolName => 'def' in TOOLS[n],
)
export type ToolInput<N extends ToolName> = z.input<(typeof TOOLS)[N]['def']['inputSchema']>
export type ToolOutput<N extends ToolName> = z.infer<(typeof TOOLS)[N]['def']['outputSchema']>

/** The tools the watchdog tab offers through WebMCP, in the order it registers them. */
export const PAGE_TOOL_NAMES = [
  'search_threats',
  'get_threat',
  'sweep_status',
  'get_inbox',
  'scan_dependencies',
  'set_triage_status',
  'update_stack',
  'set_note',
] as const
export type PageToolName = (typeof PAGE_TOOL_NAMES)[number]
/** The Page tools that change the user's state: each answers with the next user context. */
export type PageWriteName = Extract<PageToolName, 'set_triage_status' | 'update_stack' | 'set_note'>
export type PageToolInput<N extends PageToolName> = z.input<
  (typeof TOOLS)[N]['page']['inputSchema']
>
export type PageToolOutput<N extends PageToolName> = z.infer<
  (typeof TOOLS)[N]['page']['outputSchema']
>

/**
 * A Page tool as WebMCP's `registerTool` takes it, less `execute`: schemas are JSON Schema. The
 * output schema is the answer's or `{ error }`'s.
 */
export interface PageToolDefinition {
  name: PageToolName
  title: string
  description: string
  inputSchema: Record<string, unknown>
  outputSchema: Record<string, unknown>
  annotations: Record<string, boolean>
}

/**
 * How a Page tool fails: an answer, not a throw. A callback's throw reaches the agent as a bare
 * OperationError, its message lost, so `execute` returns this instead.
 */
export const pageToolError = z.object({
  error: z.string().describe('What was wrong with the call and how to fix it. Nothing changed.'),
})

const FAILS =
  ' A call that fails returns { error } with a message saying how to fix it, and changes nothing.'

export function pageToolDefinitions(): PageToolDefinition[] {
  return PAGE_TOOL_NAMES.map(name => {
    const tool: (typeof TOOLS)[PageToolName] = TOOLS[name]
    const { page } = tool
    return {
      name,
      title: 'def' in tool ? tool.def.title : tool.page.title!,
      description: page.description + FAILS,
      inputSchema: z.toJSONSchema(page.inputSchema, { io: 'input' }) as Record<string, unknown>,
      outputSchema: z.toJSONSchema(z.union([page.outputSchema, pageToolError])) as Record<
        string,
        unknown
      >,
      annotations: { ...page.annotations },
    }
  })
}

/**
 * Answers one tool call from the Sweep data. Pure: no I/O, no clock (`data.now` is the time). The
 * input is checked against the tool's input schema, with its defaults applied.
 *
 * Without a user context the answer is the stdio MCP server's, field for field. With one (the
 * watchdog tab), the input is the Page tool's, and every Threat carries the user's fields.
 */
export function dispatch<N extends PageToolName>(
  name: N,
  input: PageToolInput<N>,
  data: SweepData,
  user: UserContext,
): N extends PageWriteName ? WriteResult<PageToolOutput<N>> : ToolResult<PageToolOutput<N>>
export function dispatch<N extends ToolName>(
  name: N,
  input: ToolInput<N>,
  data: SweepData,
): ToolResult<ToolOutput<N>>
export function dispatch(
  name: keyof typeof TOOLS,
  input: unknown,
  data: SweepData,
  user?: UserContext,
): ToolResult<unknown> {
  const tool: (typeof TOOLS)[keyof typeof TOOLS] = TOOLS[name]
  const parse = (schema: z.ZodType): { input: never } | { error: string } => {
    const parsed = schema.safeParse(input)
    return parsed.success
      ? { input: parsed.data as never }
      : { error: `Invalid input for ${name}: ${parsed.error.message}` }
  }
  if ('write' in tool) {
    if (!user) return { error: `${name} needs the user context of a watchdog tab.` }
    const p = parse(tool.page.inputSchema)
    return 'error' in p ? p : tool.write(p.input, data, user)
  }
  const p = parse(user || !('def' in tool) ? tool.page.inputSchema : tool.def.inputSchema)
  return 'error' in p ? p : tool.run(p.input, data, user)
}
