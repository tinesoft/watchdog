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
  await expect
    .poll(() => toolNames(page))
    .toEqual([
      'get_inbox',
      'get_threat',
      'scan_dependencies',
      'search_threats',
      'set_note',
      'set_triage_status',
      'sweep_status',
      'update_stack',
    ])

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
  expect(log4j.threat).toMatchObject({
    id: 'CVE-2021-44228',
    epss: { score: 0.9447, percentile: 0.9999 },
    status: null,
    inInbox: true,
  })

  const sweep = await call(page, 'sweep_status')
  expect(sweep).toHaveProperty('nextSweep')

  // Reading is not looking: the Inbox is as the user left it.
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('watchdog:v1')!))
  expect(saved.seen).toEqual([])
  await expect(page.getByRole('button', { name: /^Inbox, 12/ })).toBeVisible()
})

test('an agent reads the Inbox the user sees, and reading it leaves the Inbox as it was', async ({
  page,
}) => {
  await withWebMcp(page)
  await page.goto('./')
  await expect(page.getByRole('button', { name: /^Inbox, 12/ })).toBeVisible()
  await expect.poll(() => toolNames(page)).toContain('get_inbox')

  const inbox = await call(page, 'get_inbox', { limit: 5 })
  expect(inbox).toMatchObject({ total: 12, offset: 0, truncated: true, stale: false })
  expect(inbox.threats).toHaveLength(5)
  expect(inbox.threats[0]).toMatchObject({ exploited: true, inInbox: true, status: null })

  await expect(page.getByRole('button', { name: /^Inbox, 12/ })).toBeVisible()
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('watchdog:v1')!))
  expect(saved.seen).toEqual([])
  expect((await call(page, 'get_inbox')).total).toBe(12)
})

test('an agent Scans a file the user pasted, without a network request', async ({ page }) => {
  await withWebMcp(page)
  await page.goto('./')
  await expect.poll(() => toolNames(page)).toContain('scan_dependencies')

  const requested: string[] = []
  page.on('request', r => requested.push(r.url()))
  const text = JSON.stringify({ dependencies: { next: '14.1.0', 'left-pad': '1.3.0' } })
  const scan = await call(page, 'scan_dependencies', {
    contents: [{ fileName: 'package.json', text }],
  })
  expect(scan.files).toEqual([{ path: 'package.json', format: 'package.json', deps: 2 }])
  expect(scan.findings).toEqual([
    expect.objectContaining({
      dep: expect.objectContaining({ name: 'next' }),
      cmd: 'npm install next@14.2.25',
    }),
  ])
  expect(requested).toEqual([])
})

const row = (page: Page, id: string) => page.locator('.trow', { hasText: id })

test("an agent's Triage status shows at once, names itself in a toast, and Undo puts it back", async ({
  page,
}) => {
  await withWebMcp(page)
  await page.goto('./')
  await expect(page.getByRole('button', { name: /^Inbox, 12/ })).toBeVisible()
  await expect.poll(() => toolNames(page)).toContain('set_triage_status')

  const r = await call(page, 'set_triage_status', {
    ids: ['cve-2021-44228', 'CVE-2023-4863', 'CVE-2024-3094'],
    status: 'not_affected',
  })
  expect(r).toEqual({
    status: 'not_affected',
    ids: ['CVE-2021-44228', 'CVE-2023-4863', 'CVE-2024-3094'],
    changed: 3,
  })

  const toast = page.locator('#wd-undo')
  await expect(toast).toContainText('Agent marked 3 Threats not affected')
  await expect(page.getByRole('button', { name: /^Inbox, 10/ })).toBeVisible()
  await page.getByRole('button', { name: /^Triage/ }).click()
  await expect(row(page, 'CVE-2021-44228')).toContainText('Not affected')
  await expect(row(page, 'CVE-2024-3094')).toContainText('Not affected')
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('watchdog:v1')!).triage)
  expect(await saved()).toMatchObject({ 'CVE-2021-44228': 'not_affected' })

  await toast.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('button', { name: /^Inbox, 12/ })).toBeVisible()
  await expect(row(page, 'CVE-2024-3094')).toContainText('Patched')
  await expect(row(page, 'CVE-2021-44228')).toHaveCount(0)
  expect(await saved()).toEqual({ 'CVE-2024-3094': 'patched' })
})

test('a later write replaces the toast and its Undo', async ({ page }) => {
  await withWebMcp(page)
  await page.goto('./')
  await expect.poll(() => toolNames(page)).toContain('set_triage_status')

  await call(page, 'set_triage_status', { ids: ['CVE-2021-44228'], status: 'ignored' })
  await call(page, 'set_triage_status', { ids: ['CVE-2024-3094'], status: 'clear' })
  const toast = page.locator('#wd-undo')
  await expect(toast).toContainText('Agent cleared the Triage status of CVE-2024-3094')
  await expect(toast.getByRole('button', { name: 'Undo' })).toHaveCount(1)

  await toast.getByRole('button', { name: 'Undo' }).click()
  const triage = await page.evaluate(() => JSON.parse(localStorage.getItem('watchdog:v1')!).triage)
  expect(triage).toEqual({ 'CVE-2024-3094': 'patched', 'CVE-2021-44228': 'ignored' })
})

const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('watchdog:v1')!))

test('a plain toast shows beside a pending Undo and leaves it working', async ({ page }) => {
  await withWebMcp(page)
  await page.goto('./')
  await expect.poll(() => toolNames(page)).toContain('set_triage_status')

  await call(page, 'set_triage_status', { ids: ['CVE-2021-44228'], status: 'ignored' })
  const undo = page.locator('#wd-undo').getByRole('button', { name: 'Undo' })
  await expect(undo).toBeVisible()

  await row(page, 'CVE-2023-4863').click()
  await page.getByRole('button', { name: 'Copy link' }).click()
  await expect(page.locator('#wd-toast')).toContainText(/Link copied|Copy is blocked/)
  await expect(undo).toBeVisible()

  await undo.click()
  expect((await saved(page)).triage).toEqual({ 'CVE-2024-3094': 'patched' })
})

test("the user's own change drops the Undo, so it can't roll that change back", async ({
  page,
}) => {
  await withWebMcp(page)
  await page.goto('./')
  await expect.poll(() => toolNames(page)).toContain('set_triage_status')

  await call(page, 'set_triage_status', { ids: ['CVE-2021-44228'], status: 'ignored' })
  const undo = page.locator('#wd-undo').getByRole('button', { name: 'Undo' })
  await expect(undo).toBeVisible()

  await page.getByRole('button', { name: 'Switch to light theme' }).first().click()
  await expect(undo).toHaveCount(0)
  const p = await saved(page)
  expect(p.theme).toBe('light')
  expect(p.triage).toEqual({ 'CVE-2024-3094': 'patched', 'CVE-2021-44228': 'ignored' })
})

test("another tab's change drops the Undo", async ({ context }) => {
  await context.addInitScript({ path: POLYFILL })
  await context.addInitScript(user => {
    if (!localStorage.getItem('watchdog:v1'))
      localStorage.setItem('watchdog:v1', JSON.stringify(user))
  }, USER)
  const a = await context.newPage()
  const b = await context.newPage()
  for (const page of [a, b]) {
    await page.goto('./')
    await expect(page.getByRole('button', { name: /^Inbox, 12/ })).toBeVisible()
  }
  await expect.poll(() => toolNames(a)).toContain('set_triage_status')

  await call(a, 'set_triage_status', { ids: ['CVE-2021-44228'], status: 'ignored' })
  const undo = a.locator('#wd-undo').getByRole('button', { name: 'Undo' })
  await expect(undo).toBeVisible()
  await expect(b.getByRole('button', { name: /^Inbox, 11/ })).toBeVisible()

  await b.locator('.trow', { hasText: 'CVE-2023-4863' }).click()
  await b.getByRole('button', { name: 'Investigating' }).click()

  await expect(a.getByRole('button', { name: /^Inbox, 10/ })).toBeVisible()
  await expect(undo).toHaveCount(0)
  expect((await saved(a)).triage).toEqual({
    'CVE-2024-3094': 'patched',
    'CVE-2021-44228': 'ignored',
    'CVE-2023-4863': 'investigating',
  })
})

test('an update_stack call that changes nothing saves nothing and shows no toast', async ({
  page,
}) => {
  await withWebMcp(page)
  await page.goto('./')
  await expect.poll(() => toolNames(page)).toContain('update_stack')
  const before = await page.evaluate(() => localStorage.getItem('watchdog:v1'))

  const r = await call(page, 'update_stack', { add: ['XZ'], remove: ['redis'] })
  expect(r).toEqual({ stack: ['xz'], added: [], removed: [] })
  await expect(page.locator('#wd-undo')).toBeEmpty()
  await expect(page.locator('#wd-toast')).toBeEmpty()
  expect(await page.evaluate(() => localStorage.getItem('watchdog:v1'))).toBe(before)
})

test('an unknown id rejects the call and changes nothing', async ({ page }) => {
  await withWebMcp(page)
  await page.goto('./')
  await expect.poll(() => toolNames(page)).toContain('set_triage_status')

  const r = await call(page, 'set_triage_status', {
    ids: ['CVE-2021-44228', 'CVE-1999-0001'],
    status: 'patched',
  })
  expect(r.error).toContain('CVE-1999-0001')
  await expect(page.getByRole('button', { name: /^Inbox, 12/ })).toBeVisible()
  await expect(page.locator('#wd-undo')).not.toContainText('Agent')
})

test("a second tab shows the agent's change", async ({ context }) => {
  await context.addInitScript({ path: POLYFILL })
  await context.addInitScript(user => {
    if (!localStorage.getItem('watchdog:v1'))
      localStorage.setItem('watchdog:v1', JSON.stringify(user))
  }, USER)
  const a = await context.newPage()
  const b = await context.newPage()
  for (const page of [a, b]) {
    await page.goto('./')
    await expect(page.getByRole('button', { name: /^Inbox, 12/ })).toBeVisible()
  }
  await expect.poll(() => toolNames(a)).toContain('set_triage_status')

  await call(a, 'set_triage_status', { ids: ['CVE-2021-44228'], status: 'patched' })

  await expect(b.getByRole('button', { name: /^Inbox, 11/ })).toBeVisible()
  await b.getByRole('button', { name: /^Triage/ }).click()
  await expect(row(b, 'CVE-2021-44228')).toContainText('Patched')
})

test("an agent's Stack change makes a Threat Mine at once, and Undo restores the Stack", async ({
  page,
}) => {
  await withWebMcp(page)
  await page.goto('./')
  await expect(page.getByRole('button', { name: /^My stack, 1/ })).toBeVisible()
  await expect.poll(() => toolNames(page)).toContain('update_stack')

  const r = await call(page, 'update_stack', { add: ['  RunC '] })
  expect(r).toEqual({ stack: ['xz', 'runc'], added: ['runc'], removed: [] })

  const toast = page.locator('#wd-undo')
  await expect(toast).toContainText('Agent updated your Stack: added runc')
  await page.getByRole('button', { name: /^My stack, 2/ }).click()
  await expect(row(page, 'CVE-2024-21626')).toBeVisible()
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('watchdog:v1')!).stack)
  expect(await saved()).toEqual(['xz', 'runc'])

  await toast.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('button', { name: /^My stack, 1/ })).toBeVisible()
  await expect(row(page, 'CVE-2024-21626')).toHaveCount(0)
  expect(await saved()).toEqual(['xz'])
})

test("an agent's note shows on the Threat, and Undo puts the old one back", async ({ page }) => {
  await withWebMcp(page)
  await page.goto('./')
  await expect.poll(() => toolNames(page)).toContain('set_note')

  const r = await call(page, 'set_note', { id: 'cve-2024-3094', text: 'Rebuilt from 5.6.2' })
  expect(r).toEqual({ id: 'CVE-2024-3094', note: 'Rebuilt from 5.6.2' })
  const toast = page.locator('#wd-undo')
  await expect(toast).toContainText('Agent wrote a note on CVE-2024-3094')
  await page.getByRole('button', { name: /^Triage/ }).click()
  await row(page, 'CVE-2024-3094').click()
  await expect(page.locator('#wd-note')).toHaveValue('Rebuilt from 5.6.2')
  const notes = () => page.evaluate(() => JSON.parse(localStorage.getItem('watchdog:v1')!).notes)
  expect(await notes()).toEqual({ 'CVE-2024-3094': 'Rebuilt from 5.6.2' })

  await toast.getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('#wd-toast')).toContainText('Undone')
  await expect(toast.getByRole('button', { name: 'Undo' })).toHaveCount(0)
  await expect(page.locator('#wd-note')).toHaveValue('rolled back to 5.4.6')
  expect(await notes()).toEqual({ 'CVE-2024-3094': 'rolled back to 5.4.6' })

  const unknown = await call(page, 'set_note', { id: 'CVE-1999-0001', text: 'x' })
  expect(unknown.error).toContain('CVE-1999-0001')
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

test('cached data stays stale while a refresh is in flight, until fresh data arrives', async ({
  page,
}) => {
  await withWebMcp(page)
  let calls = 0
  let release!: () => void
  const held = new Promise<void>(r => (release = r))
  await page.route('**/data/threats.json', async route => {
    const res = await route.fetch()
    // The first load comes from the service worker's cache; the refresh waits, then is fresh.
    if (++calls === 1)
      return route.fulfill({ response: res, headers: { ...res.headers(), 'x-wd-cache': 'hit' } })
    await held
    await route.fulfill({ response: res })
  })
  await page.goto('./')
  await expect.poll(() => toolNames(page)).toContain('sweep_status')
  expect(await call(page, 'sweep_status')).toMatchObject({ stale: true })

  // Back to the tab after ten minutes: watchdog refreshes.
  await page.evaluate(() => {
    const now = Date.now
    Date.now = () => now() + 11 * 60_000
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect.poll(() => calls).toBe(2)
  expect(await call(page, 'sweep_status')).toMatchObject({ stale: true })

  release()
  await expect.poll(async () => (await call(page, 'sweep_status')).stale).toBe(false)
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

test('the 🧪 button beside the MCP link opens Settings on the WebMCP tab, On with WebMCP', async ({
  page,
}) => {
  await withWebMcp(page)
  await page.goto('./')
  await page.getByRole('button', { name: /Support for experimental WebMCP/ }).click()
  await expect(page.getByRole('tab', { name: '🧪 WebMCP' })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  const panel = page.getByRole('tabpanel')
  await expect(panel.getByText(/offers Page tools to your browser's AI agent/)).toBeVisible()
  await expect(panel.getByText('● On in this browser')).toBeVisible()
  await expect(panel.getByText('chrome://flags/#enable-webmcp-testing')).toBeVisible()
  await expect(panel.getByText('edge://flags/#enable-webmcp-testing')).toBeVisible()
})

test('without WebMCP, the WebMCP tab says it is Off and how to enable it', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Settings', exact: true }).first().click()
  await page.getByRole('tab', { name: '🧪 WebMCP' }).click()
  const panel = page.getByRole('tabpanel')
  await expect(panel.getByText('○ Off in this browser')).toBeVisible()
  // Nothing in the panel claims the tab offers Page tools while WebMCP is off.
  await expect(panel).not.toContainText('This tab has support')
  await expect(panel).toContainText(
    "When experimental WebMCP is on in your browser, this app offers Page tools to your browser's AI agent",
  )
  await expect(panel.getByRole('heading', { name: 'How to enable it?' })).toBeVisible()
  // The flags arrived in 146; the origin trials (149 and 150) are a separate thing.
  await expect(panel).toContainText('These flags are in Chrome and Edge 146 or later.')
})

test('Settings → Your data no longer carries the Page tools line', async ({ page }) => {
  await withWebMcp(page)
  await page.goto('./')
  await page.getByRole('button', { name: 'Settings', exact: true }).first().click()
  await page.getByRole('tab', { name: 'Your data' }).click()
  await expect(page.getByRole('tabpanel').getByText(/Export them/)).toBeVisible()
  await expect(page.getByRole('tabpanel').getByText(/Page tools/)).toHaveCount(0)
})

test('a write that changes nothing keeps the earlier Undo working', async ({ page }) => {
  await withWebMcp(page)
  await page.goto('./')
  await expect.poll(() => toolNames(page)).toContain('set_note')
  await call(page, 'set_triage_status', { ids: ['CVE-2021-44228'], status: 'ignored' })
  const toast = page.locator('#wd-undo')
  await expect(toast).toContainText('Agent marked CVE-2021-44228 ignored')
  const before = await page.evaluate(() => localStorage.getItem('watchdog:v1'))

  // An agent retrying the same call, or rewriting a note as it was.
  const again = await call(page, 'set_triage_status', {
    ids: ['cve-2021-44228'],
    status: 'ignored',
  })
  expect(again).toMatchObject({ changed: 0 })
  await call(page, 'set_note', { id: 'CVE-2024-3094', text: 'rolled back to 5.4.6' })
  await call(page, 'set_triage_status', { ids: ['CVE-2023-4863'], status: 'clear' })
  expect(await page.evaluate(() => localStorage.getItem('watchdog:v1'))).toBe(before)
  await expect(toast).toContainText('Agent marked CVE-2021-44228 ignored')

  await toast.getByRole('button', { name: 'Undo' }).click()
  expect((await saved(page)).triage).toEqual({ 'CVE-2024-3094': 'patched' })
})

test('a tool the browser refuses to register leaves the others offered', async ({ page }) => {
  await withWebMcp(page)
  // One registration throws at once; the others answer with no promise, as a browser may.
  await page.addInitScript(() => {
    const mc = document.modelContext!
    const register = mc.registerTool.bind(mc)
    mc.registerTool = ((tool: { name: string }, ...rest: unknown[]) => {
      if (tool.name === 'search_threats') throw new TypeError('refused')
      void (register as (...a: unknown[]) => Promise<void>)(tool, ...rest)
      return undefined
    }) as typeof mc.registerTool
  })
  await page.goto('./')
  await expect.poll(() => toolNames(page)).toContain('set_note')
  expect((await toolNames(page)).sort()).toEqual([
    'get_inbox',
    'get_threat',
    'scan_dependencies',
    'set_note',
    'set_triage_status',
    'sweep_status',
    'update_stack',
  ])
})

test('if the tool module fails to load, the next refresh offers the tools again', async ({
  page,
}) => {
  await withWebMcp(page)
  await page.clock.install()
  let failed = false
  await page.route(/page-tools/, route => {
    if (failed) return route.continue()
    failed = true
    return route.abort()
  })
  await page.goto('./')
  await expect(page.locator('.trow').first()).toBeVisible()
  await expect.poll(() => failed).toBe(true)
  expect(await toolNames(page)).toEqual([])

  // The tab comes back to the foreground after a while and refreshes its data.
  await page.clock.fastForward('11:00')
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect.poll(() => toolNames(page)).toContain('search_threats')
})
