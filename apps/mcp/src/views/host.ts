/**
 * The view's side of MCP Apps: JSON-RPC over postMessage with the host (spec 2026-01-26). It is
 * written against the ext-apps types, but not its `App` class: that class brings the MCP client and
 * zod along, about 650 KB, where this view needs a few messages.
 *
 * The test host in e2e/host drives these views through ext-apps' own AppBridge, so a drift from the
 * protocol fails there.
 */
import type { CallToolResult } from '@modelcontextprotocol/client'
import type {
  LATEST_PROTOCOL_VERSION,
  McpUiHostCapabilities,
  McpUiHostContext,
  McpUiInitializeResult,
} from '@modelcontextprotocol/ext-apps'

const PROTOCOL: typeof LATEST_PROTOCOL_VERSION = '2026-01-26'

export interface Host {
  context: McpUiHostContext
  capabilities: McpUiHostCapabilities
  /** A `tools/call` to this view's own server, through the host. */
  callTool(name: string, args: Record<string, unknown>): Promise<CallToolResult>
  /** Asks the host to open a link; rejects when it can't or won't. */
  openLink(url: string): Promise<void>
}

export interface Handlers {
  onResult(result: CallToolResult): void
  onContext(context: McpUiHostContext): void
}

type Message = {
  jsonrpc: '2.0'
  id?: number | string
  method?: string
  params?: Record<string, unknown>
  result?: unknown
  error?: { code: number; message: string }
}

export async function connectHost(handlers: Handlers): Promise<Host> {
  const parent = window.parent
  const send = (m: Omit<Message, 'jsonrpc'>) => parent.postMessage({ jsonrpc: '2.0', ...m }, '*')
  let next = 1
  const pending = new Map<number, { ok: (v: unknown) => void; fail: (e: Error) => void }>()
  const request = <T>(method: string, params: Record<string, unknown>) =>
    new Promise<T>((ok, fail) => {
      const id = next++
      pending.set(id, { ok: ok as (v: unknown) => void, fail })
      send({ id, method, params })
    })
  let context: McpUiHostContext = {}

  window.addEventListener('message', (ev: MessageEvent) => {
    if (ev.source !== parent) return
    const m = ev.data as Message
    if (m?.jsonrpc !== '2.0') return
    if (m.method === undefined && m.id !== undefined) {
      const p = pending.get(Number(m.id))
      pending.delete(Number(m.id))
      if (m.error) p?.fail(new Error(m.error.message))
      else p?.ok(m.result)
      return
    }
    if (m.id !== undefined) {
      // Requests from the host: answer the ones this view knows, refuse the rest.
      if (m.method === 'ping' || m.method === 'ui/resource-teardown') send({ id: m.id, result: {} })
      else send({ id: m.id, error: { code: -32601, message: `Method not found: ${m.method}` } })
      return
    }
    if (m.method === 'ui/notifications/tool-result')
      handlers.onResult(m.params as unknown as CallToolResult)
    if (m.method === 'ui/notifications/host-context-changed') {
      context = { ...context, ...(m.params as McpUiHostContext) }
      handlers.onContext(context)
    }
  })

  const init = await request<McpUiInitializeResult>('ui/initialize', {
    appInfo: { name: 'watchdog', version: '1.0.0' },
    appCapabilities: {},
    protocolVersion: PROTOCOL,
  })
  context = init.hostContext ?? {}
  handlers.onContext(context)
  send({ method: 'ui/notifications/initialized', params: {} })

  // Height follows the content: tell the host whenever it changes.
  let last = ''
  new ResizeObserver(() => {
    const el = document.documentElement
    const size = { width: Math.ceil(el.scrollWidth), height: Math.ceil(el.scrollHeight) }
    if (JSON.stringify(size) === last) return
    last = JSON.stringify(size)
    send({ method: 'ui/notifications/size-changed', params: size })
  }).observe(document.body)

  return {
    get context() {
      return context
    },
    capabilities: init.hostCapabilities ?? {},
    callTool: (name, args) => request<CallToolResult>('tools/call', { name, arguments: args }),
    openLink: async url => {
      const r = await request<{ isError?: boolean }>('ui/open-link', { url })
      if (r?.isError) throw new Error('refused')
    },
  }
}
