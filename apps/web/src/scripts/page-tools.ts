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
  /**
   * A write tool changed the user's state to `next`: replace `Persisted` with it, save, re-render,
   * and show a toast "Agent <change>" whose Undo restores the state from before. Not called when
   * the call changed nothing.
   */
  write: (next: UserContext, change: string) => void
}

/** An answer, or `{ error }` saying how to fix the call: a thrown error reaches the agent as a bare OperationError. */
export function answer(name: PageToolName, input: unknown, host: PageHost): unknown {
  const r = dispatch(name, (input ?? {}) as never, host.data(), host.user())
  if ('error' in r) return { error: r.error }
  if ('next' in r) host.write(r.next, r.change)
  return r.structured
}

/**
 * Registers the Page tools for the life of the tab. Call it once: a second registration of a name
 * is rejected. Reads never touch the user's state: the dispatcher is pure, and `seen` only changes
 * when the user clears the Inbox. Writes carry no read-only hint, so the browser asks the user first.
 */
export function registerPageTools(host: PageHost): void {
  const mc = document.modelContext
  if (!mc) return
  for (const def of pageToolDefinitions()) {
    // One refused tool mustn't stop the rest: a browser may throw at once, or answer with no promise.
    const refused = (err: unknown) => console.warn(`watchdog: could not register ${def.name}`, err)
    try {
      void Promise.resolve(
        mc.registerTool({ ...def, execute: input => answer(def.name, input, host) }),
      ).catch(refused)
    } catch (err) {
      refused(err)
    }
  }
}
