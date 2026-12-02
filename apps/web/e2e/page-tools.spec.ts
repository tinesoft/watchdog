/// <reference types="webmcp-types" />
import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'

/** The polyfill's IIFE build: it installs `document.modelContext` as soon as it runs. */
const POLYFILL = fileURLToPath(
  new URL('../node_modules/@w3c/webmcp-polyfill/dist/polyfill.js', import.meta.url),
)

// Chromium's own WebMCP would make the polyfill a no-op; keep every test on the polyfill, or on none.
test.use({ launchOptions: { args: ['--disable-features=WebMCP'] } })

/** A returning user who tracks xz, patched it with a note, and hasn't cleared the Inbox. */
const USER = {
  seen: [],
  stack: ['xz'],
  triage: { 'CVE-2024-3094': 'patched' },
  notes: { 'CVE-2024-3094': 'rolled back to 5.4.6' },
}

async function withWebMcp(page: Page): Promise<void> {
  await page.addInitScript({ path: POLYFILL })
  await page.addInitScript(user => {
    if (!localStorage.getItem('watchdog:v1'))
      localStorage.setItem('watchdog:v1', JSON.stringify(user))
  }, USER)
}

const toolNames = (page: Page) =>
  page.evaluate(async () => (await document.modelContext!.getTools()).map(t => t.name))

/** Calls a Page tool the way a browser agent does, and parses its JSON answer. */
const call = (page: Page, name: string, input: object = {}) =>
  page.evaluate(
    async ([name, input]) => {
      const mc = document.modelContext!
      const tool = (await mc.getTools()).find(t => t.name === name)
      if (!tool) throw new Error(`${name} is not registered`)
      return JSON.parse(await mc.executeTool(tool, input))
    },
    [name, input] as const,
  )

test("an agent lists the read tools and sees the user's Triage status, note and Inbox", async ({
  page,
}) => {
  await withWebMcp(page)
  await page.goto('./')
  await expect(page.getByRole('button', { name: /^Inbox, 12/ })).toBeVisible()
  await expect.poll(() => toolNames(page)).toEqual(['get_threat', 'search_threats', 'sweep_status'])

  const patched = await call(page, 'search_threats', { status: 'patched' })
  expect(patched.threats).toEqual([
    expect.objectContaining({
      id: 'CVE-2024-3094',
      mine: true,
      status: 'patched',
      note: 'rolled back to 5.4.6',
      inInbox: false,
    }),
  ])
  expect(patched).toMatchObject({ total: 1, stale: false })

  const inbox = await call(page, 'search_threats', { limit: 100 })
  expect(inbox.threats.filter((t: { inInbox: boolean }) => t.inInbox)).toHaveLength(12)

  const log4j = await call(page, 'get_threat', { id: 'cve-2021-44228' })
  expect(log4j.threat).toMatchObject({ id: 'CVE-2021-44228', status: null, inInbox: true })

  const sweep = await call(page, 'sweep_status')
  expect(sweep).toHaveProperty('nextSweep')

  // Reading is not looking: the Inbox is as the user left it.
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('watchdog:v1')!))
  expect(saved.seen).toEqual([])
  await expect(page.getByRole('button', { name: /^Inbox, 12/ })).toBeVisible()
})

test('the tools register only once the data has loaded', async ({ page }) => {
  await withWebMcp(page)
  let release!: () => void
  const held = new Promise<void>(r => (release = r))
  await page.route('**/data/threats.json', async route => {
    await held
    await route.continue()
  })
  await page.goto('./')
  await page.waitForFunction(() => 'modelContext' in document)
  expect(await toolNames(page)).toEqual([])

  release()
  await expect.poll(() => toolNames(page)).toContain('search_threats')
})

test('offline, the tools answer from the cached data and say it is stale', async ({ page }) => {
  await withWebMcp(page)
  // What the service worker does when the network is gone: answer from its cache, and say so.
  await page.route('**/data/threats.json', async route => {
    const res = await route.fetch()
    await route.fulfill({ response: res, headers: { ...res.headers(), 'x-wd-cache': 'hit' } })
  })
  await page.goto('./')
  await expect.poll(() => toolNames(page)).toContain('sweep_status')

  expect(await call(page, 'sweep_status')).toMatchObject({ stale: true })
  const hit = await call(page, 'get_threat', { id: 'CVE-2024-3094' })
  expect(hit).toMatchObject({ stale: true, threat: { status: 'patched' } })
})

test('without WebMCP the tool module is never requested', async ({ page }) => {
  const requested: string[] = []
  page.on('request', r => requested.push(r.url()))
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'Inbox' })).toBeVisible()
  await expect(page.locator('.trow').first()).toBeVisible()

  expect(await page.evaluate(() => 'modelContext' in document)).toBe(false)
  expect(requested.filter(u => /page-tools/.test(u))).toEqual([])
})
