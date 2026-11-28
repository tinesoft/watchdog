import { defineConfig, devices } from '@playwright/test'

const port = 4390

export default defineConfig({
  testDir: 'e2e/views',
  fullyParallel: true,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: `http://127.0.0.1:${port}/`, ...devices['Desktop Chrome'] },
  webServer: {
    command: `node e2e/host/serve.ts`,
    url: `http://127.0.0.1:${port}/host.html`,
    env: { PORT: String(port) },
    reuseExistingServer: !process.env.CI,
  },
})
