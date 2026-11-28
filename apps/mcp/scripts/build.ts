/**
 * Bundles the server and @watchdog-sec/core into one ESM bin, dist/index.js. The SDK, ext-apps and
 * zod stay external: they are regular dependencies of the published package.
 */
import { chmodSync } from 'node:fs'
import { build } from 'esbuild'

const root = new URL('../', import.meta.url)
const out = new URL('dist/index.js', root)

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
})
chmodSync(out, 0o755)
