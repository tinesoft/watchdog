/// <reference types="webmcp-types" />
/**
 * The Page tools: what this tab offers an AI agent in the same browser, through WebMCP. Loaded with
 * a dynamic import only when the document has `modelContext`, so other visitors never download the
 * tool definitions or zod. A thin adapter: every answer comes from the shared dispatcher.
 */
import {
  dispatch,
  pageToolDefinitions,
  type PageToolName,
  type SweepData,
  type UserContext,
} from '@watchdog-sec/core/tools'

/** What the tab holds when a tool is called: the current Sweep data and the user's `Persisted`. */
export interface PageHost {
  data: () => SweepData
  user: () => UserContext
}

/** An answer, or `{ error }` saying how to fix the call: a thrown error reaches the agent as a bare OperationError. */
export function answer(name: PageToolName, input: unknown, host: PageHost): unknown {
  const r = dispatch(name, (input ?? {}) as never, host.data(), host.user())
  return 'error' in r ? { error: r.error } : r.structured
}

/**
 * Registers the Page tools with one abort signal. Abort the returned controller to unregister them
 * all. Reads never touch the user's state: the dispatcher is pure, and `seen` only changes when the
 * user clears the Inbox.
 */
export function registerPageTools(host: PageHost): AbortController {
  const controller = new AbortController()
  const mc = document.modelContext
  if (!mc) return controller
  for (const def of pageToolDefinitions()) {
    mc.registerTool(
      { ...def, execute: input => answer(def.name, input, host) },
      { signal: controller.signal },
    ).catch((err: unknown) => console.warn(`watchdog: could not register ${def.name}`, err))
  }
  return controller
}
