/**
 * Bundles the server and @watchdog-sec/core into one ESM bin, dist/index.js. The SDK, ext-apps and
 * zod stay external: they are regular dependencies of the published package.
 */
import { chmodSync } from 'node:fs'
import { build, type Plugin } from 'esbuild'
import { viewsModule } from './views.ts'

const root = new URL('../', import.meta.url)
const out = new URL('dist/index.js', root)

/** `virtual:views`: each App view's HTML, inlined as a string. */
const views: Plugin = {
  name: 'views',
  setup(b) {
    b.onResolve({ filter: /^virtual:views$/ }, () => ({ path: 'views', namespace: 'views' }))
    b.onLoad({ filter: /.*/, namespace: 'views' }, async () => ({
      contents: await viewsModule(),
      loader: 'js',
    }))
  },
}

await build({
  entryPoints: [new URL('src/index.ts', root).pathname],
  outfile: out.pathname,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  banner: { js: '#!/usr/bin/env node' },
  external: ['@modelcontextprotocol/server', '@modelcontextprotocol/ext-apps', 'zod'],
  legalComments: 'none',
  logLevel: 'warning',
  plugins: [views],
})
chmodSync(out, 0o755)
