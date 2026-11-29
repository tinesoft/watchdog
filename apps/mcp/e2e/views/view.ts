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
/**
 * What the view asked the host for: its `tools/call`s and its `ui/open-link`s. They arrive after the
 * click that causes them, so these retry until they match.
 */
export const expectCalls = (page: Page, expected: unknown[]) =>
  expect.poll(() => page.evaluate(() => (window as unknown as Host).host.calls)).toEqual(expected)
export const expectLinks = (page: Page, expected: string[]) =>
  expect.poll(() => page.evaluate(() => (window as unknown as Host).host.links)).toEqual(expected)

/** The view's page never scrolls sideways. */
export async function expectNoOverflow(page: Page) {
  const f = page.frames().find(x => x !== page.mainFrame())!
  const { scroll, client } = await f.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }))
  expect(scroll).toBeLessThanOrEqual(client)
}
