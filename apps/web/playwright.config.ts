import { defineConfig } from '@playwright/test'

/** E2E_PORT moves the preview server off 4321 when an `astro dev` already holds that port. */
const port = Number(process.env.E2E_PORT ?? 4321)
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
