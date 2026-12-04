import * as z from 'zod/v4'
import { describe, expect, it } from 'vitest'
import { seedReports, seedThreats } from '../src/testing/index.ts'
import * as tools from '../src/tools/index.ts'
import {
  dispatch,
  pageToolDefinitions,
  type SweepData,
  TOOL_NAMES,
  type UserContext,
} from '../src/tools/index.ts'

// Every tool that takes a `stack` applies the Stack entry rules, on the MCP server and in the tab
// alike. The tools are found from their schemas, so a new tool with a `stack` is covered too.

const COLLECTED_AT = '2026-11-26T07:05:00Z'
const data: SweepData = {
  threats: seedThreats.items,
  reports: seedReports.items,
  status: { collectedAt: COLLECTED_AT, sources: [{ id: 'nvd', ok: true, count: 812 }] },
  collectedAt: COLLECTED_AT,
  sample: false,
  stale: false,
  feedUrl: 'https://tinesoft.github.io/watchdog/data/',
  now: new Date('2026-11-26T10:05:00Z'),
}
const user: UserContext = { stack: ['next'], triage: {}, notes: {}, seen: [], seenExploited: [] }

/** The smallest valid call of each tool that takes a `stack`, less the `stack`. */
const CALL: Record<string, Record<string, unknown>> = {
  get_threat: { id: 'CVE-2025-29927' },
  search_threats: {},
}

const takesStack = (schema: Record<string, unknown>) =>
  'stack' in ((schema.properties as Record<string, unknown> | undefined) ?? {})

const mcpTools = (Object.values(tools) as unknown[])
  .filter(
    (x): x is { name: string; inputSchema: z.ZodType } =>
      typeof x === 'object' &&
      x !== null &&
      'name' in x &&
      'inputSchema' in x &&
      (TOOL_NAMES as readonly unknown[]).includes(x.name),
  )
  .filter(t =>
    takesStack(z.toJSONSchema(t.inputSchema, { io: 'input' }) as Record<string, unknown>),
  )
  .map(t => t.name)

const pageTools = pageToolDefinitions()
  .filter(t => takesStack(t.inputSchema))
  .map(t => t.name)

/** Any tool by name: the names here are found at run time, so the per-tool types can't follow. */
const call = dispatch as (
  name: string,
  input: Record<string, unknown>,
  data: SweepData,
  user?: UserContext,
) => object

const INVALID = ['next@7.x', 'next@latest', 'next@^15.1', 'next@', '@1.2.3', 'tar@@1.2.3']

describe('every tool that takes a `stack`', () => {
  it('is found, and has a call to test it with', () => {
    expect(mcpTools.length).toBeGreaterThan(0)
    expect(pageTools.length).toBeGreaterThan(0)
    for (const name of new Set([...mcpTools, ...pageTools]))
      expect(CALL, `add the smallest valid ${name} call to CALL`).toHaveProperty(name)
  })

  for (const [where, names, ctx] of [
    ['on the MCP server', mcpTools, undefined],
    ['in the tab', pageTools, user],
  ] as const) {
    describe(where, () => {
      for (const name of names) {
        it(`${name} reads a valid versioned Stack`, () => {
          const r = call(name, { ...CALL[name], stack: ['next@15.1.0'] }, data, ctx)
          expect(r).not.toHaveProperty('error')
        })

        it.each(INVALID)(`${name} refuses %s and names it`, entry => {
          const r = call(name, { ...CALL[name], stack: ['next', entry] }, data, ctx)
          expect(r).toHaveProperty('error')
          expect((r as { error: string }).error).toContain(entry)
        })
      }
    })
  }
})
