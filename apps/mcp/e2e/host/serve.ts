/** Serves the test host and the built views for the Playwright view tests. */
import { createServer } from 'node:http'
import { build } from 'esbuild'
import { buildViews } from '../../scripts/views.ts'

const port = Number(process.env.PORT ?? 4390)
const here = new URL('./', import.meta.url)
const [views, host] = await Promise.all([
  buildViews(),
  build({
    entryPoints: [new URL('host.ts', here).pathname],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    logLevel: 'warning',
  }).then(r => r.outputFiles[0]!.text),
])
const page = `<!doctype html><html><head><meta charset="utf-8"><title>watchdog test host</title></head><body style="margin:16px;background:#777"><script type="module" src="/host.js"></script></body></html>`

createServer((req, res) => {
  const path = new URL(req.url ?? '/', 'http://x').pathname
  const view = /^\/views\/(\w+)\.html$/.exec(path)?.[1] as keyof typeof views | undefined
  if (path === '/host.html') res.writeHead(200, { 'content-type': 'text/html' }).end(page)
  else if (path === '/host.js') res.writeHead(200, { 'content-type': 'text/javascript' }).end(host)
  else if (view && views[view]) res.writeHead(200, { 'content-type': 'text/html' }).end(views[view])
  else res.writeHead(404).end()
}).listen(port, '127.0.0.1', () => console.log(`test host on http://127.0.0.1:${port}/host.html`))
