/**
 * Builds each MCP App view into one self-contained HTML string: its TypeScript and CSS bundled by
 * esbuild and inlined, with watchdog's colour tokens and no fonts. Hosts give views no network by
 * default, so nothing is loaded from elsewhere.
 */
import { build } from 'esbuild'

export const VIEWS = ['threat', 'scan'] as const
export type ViewName = (typeof VIEWS)[number]

const root = new URL('../', import.meta.url)
const path = (p: string) => new URL(p, root).pathname

async function bundle(entry: string, loader: 'ts' | 'css'): Promise<string> {
  const r = await build({
    entryPoints: [path(entry)],
    bundle: true,
    write: false,
    minify: true,
    format: loader === 'ts' ? 'esm' : undefined,
    platform: 'browser',
    target: ['es2022', 'chrome111', 'safari16.4', 'firefox115'],
    legalComments: 'none',
    logLevel: 'warning',
  })
  return r.outputFiles[0]!.text
}

export async function buildView(name: ViewName): Promise<string> {
  const [js, css] = await Promise.all([
    bundle(`src/views/${name}.ts`, 'ts'),
    bundle('src/views/view.css', 'css'),
  ])
  // Inline code must not close its own tag.
  const script = js.replace(/<\/(script)/gi, '<\\/$1')
  const style = css.replace(/<\/(style)/gi, '<\\/$1')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light"><title>watchdog</title><style>${style}</style></head><body><main id="app" aria-live="polite"></main><script type="module">${script}</script></body></html>`
}

export async function buildViews(): Promise<Record<ViewName, string>> {
  const html = await Promise.all(VIEWS.map(buildView))
  return Object.fromEntries(VIEWS.map((v, i) => [v, html[i]!])) as Record<ViewName, string>
}

/** An esbuild/Vite-style module for `virtual:views`, exporting each view's HTML as a string. */
export async function viewsModule(): Promise<string> {
  const views = await buildViews()
  return Object.entries(views)
    .map(([name, html]) => `export const ${name} = ${JSON.stringify(html)}`)
    .join('\n')
}
