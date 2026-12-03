import { execFileSync } from 'node:child_process'
import { defineConfig } from '@playwright/test'

// A free port by default, so a dev server or another run never holds it. Workers inherit
// E2E_PORT from the runner, so they read the same port it picked. Set E2E_PORT to pin one.
process.env.E2E_PORT ??= execFileSync(
  process.execPath,
  [
    '-e',
    "const s=require('net').createServer().listen(0,()=>{process.stdout.write(String(s.address().port));s.close()})",
  ],
  { encoding: 'utf8' },
)
const port = Number(process.env.E2E_PORT)
const base = `http://localhost:${port}/watchdog/`

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: base,
    colorScheme: 'dark',
    // A service worker answers reloads itself, out of page.route's sight. pwa.spec.ts opts back in.
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'app', testIgnore: /perf\.spec\.ts/ },
    // Timing: alone, once the rest has finished.
    { name: 'perf', testMatch: /perf\.spec\.ts/, dependencies: ['app'] },
  ],
  webServer: {
    command: `node scripts/seed.ts && ../../node_modules/.bin/astro build && node scripts/build-sw.ts && exec ../../node_modules/.bin/astro preview --port ${port} --ignore-lock`,
    url: base,
    // Never reuse a running server: a leftover one serves a stale build and tests pass or fail on old code.
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
