import type { CallToolResult } from '@modelcontextprotocol/client'
import { expect, type Page } from '@playwright/test'

export const WIDTHS = [360, 760] as const
export const THEMES = ['dark', 'light'] as const

type Host = {
  host: {
    send(r: CallToolResult): Promise<void>
    stub(r: Record<string, CallToolResult>): void
    calls: unknown[]
    links: string[]
  }
}

/** Opens a view in the test host and sends it a result. Returns the view's frame. */
export async function show(
  page: Page,
  view: 'threat' | 'scan',
  result: CallToolResult,
  opts: {
    theme?: 'dark' | 'light'
    width?: number
    height?: number
    clipboard?: 'allow' | 'deny'
  } = {},
) {
  const q = new URLSearchParams({
    view,
    theme: opts.theme ?? 'dark',
    width: String(opts.width ?? 600),
    clipboard: opts.clipboard ?? 'allow',
    ...(opts.height ? { height: String(opts.height) } : {}),
  })
  await page.goto(`host.html?${q}`)
  await expect(page.locator('body[data-ready="true"]')).toBeAttached()
  await page.evaluate(r => (window as unknown as Host).host.send(r), result)
  const frame = page.frameLocator('iframe')
  await expect(frame.locator('#app > *').first()).toBeVisible()
  return frame
}

export const stub = (page: Page, results: Record<string, CallToolResult>) =>
  page.evaluate(r => (window as unknown as Host).host.stub(r), results)
export const calls = (page: Page) => page.evaluate(() => (window as unknown as Host).host.calls)
export const links = (page: Page) => page.evaluate(() => (window as unknown as Host).host.links)

/** The view's page never scrolls sideways. */
export async function expectNoOverflow(page: Page) {
  const f = page.frames().find(x => x !== page.mainFrame())!
  const { scroll, client } = await f.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }))
  expect(scroll).toBeLessThanOrEqual(client)
}
