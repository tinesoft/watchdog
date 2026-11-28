/**
 * A test host for the App views, built on ext-apps' own AppBridge. It loads a view in a sandboxed
 * iframe, sets the theme and width, sends it a tool result, and answers its tools/call from a stub.
 *
 *   /host.html?view=threat&theme=dark&width=360&clipboard=deny
 */
import type { CallToolResult } from '@modelcontextprotocol/client'
import { AppBridge, PostMessageTransport } from '@modelcontextprotocol/ext-apps/app-bridge'

const q = new URLSearchParams(location.search)
const view = q.get('view') ?? 'threat'
const theme = q.get('theme') === 'light' ? 'light' : 'dark'
const width = Number(q.get('width') ?? 600)
// A fixed height makes the view scroll inside its frame, as in a host that caps it.
const fixed = q.get('height')

const calls: { name: string; arguments: Record<string, unknown> }[] = []
const links: string[] = []
let stub: Record<string, CallToolResult> = {}

const frame = document.createElement('iframe')
frame.title = 'App view'
frame.style.width = `${width}px`
frame.style.height = `${fixed ?? 200}px`
frame.style.border = '1px solid #888'
frame.setAttribute('sandbox', 'allow-scripts allow-same-origin')
frame.setAttribute(
  'allow',
  q.get('clipboard') === 'deny' ? "clipboard-write 'none'" : 'clipboard-write',
)
frame.srcdoc = await (await fetch(`/views/${view}.html`)).text()
document.body.append(frame)
await new Promise(r => frame.addEventListener('load', r, { once: true }))

const bridge = new AppBridge(
  null,
  { name: 'watchdog-test-host', version: '1.0.0' },
  { openLinks: {}, serverTools: {} },
  {
    hostContext: { theme, displayMode: 'inline', containerDimensions: { width, maxHeight: 4000 } },
  },
)
let ready!: () => void
const initialized = new Promise<void>(r => (ready = r))
bridge.oninitialized = () => ready()
bridge.onsizechange = ({ height }) => {
  if (height && !fixed) frame.style.height = `${height}px`
}
bridge.oncalltool = async params => {
  const args = (params.arguments ?? {}) as Record<string, unknown>
  calls.push({ name: params.name, arguments: args })
  const hit = stub[String(args.id ?? params.name)]
  if (!hit) return { content: [{ type: 'text', text: 'no stub' }], isError: true }
  return hit
}
bridge.onopenlink = async ({ url }) => {
  links.push(url)
  return {}
}
await bridge.connect(new PostMessageTransport(frame.contentWindow!, frame.contentWindow!))

Object.assign(window, {
  host: {
    calls,
    links,
    /** Sends the view a tool result, once it has initialized. */
    async send(result: CallToolResult) {
      await initialized
      await bridge.sendToolResult(result)
    },
    stub(results: Record<string, CallToolResult>) {
      stub = results
    },
    setTheme(t: 'light' | 'dark') {
      bridge.setHostContext({ theme: t, displayMode: 'inline', containerDimensions: { width } })
    },
  },
})
document.body.dataset.ready = 'true'
