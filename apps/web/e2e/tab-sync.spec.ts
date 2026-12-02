import { expect, test, type BrowserContext, type Page } from '@playwright/test'

/** Two tabs of one returning user, both showing every Threat as new. */
async function twoTabs(context: BrowserContext): Promise<[Page, Page]> {
  await context.addInitScript(() => {
    if (!localStorage.getItem('watchdog:v1')) localStorage.setItem('watchdog:v1', '{"seen":[]}')
  })
  const a = await context.newPage()
  const b = await context.newPage()
  for (const page of [a, b]) {
    await page.goto('./')
    await expect(page.getByRole('button', { name: /^Inbox, 13/ })).toBeVisible()
  }
  return [a, b]
}

const triaged = async (page: Page, id: string) => {
  await page.getByRole('button', { name: /^Triage/ }).click()
  return page.locator('.trow', { hasText: id })
}

test('a Triage status set in one tab shows in the other without a reload', async ({ context }) => {
  const [a, b] = await twoTabs(context)
  await a.locator('.trow', { hasText: 'CVE-2024-3094' }).click()
  await a.getByRole('button', { name: 'Patched' }).click()

  await expect(b.getByRole('button', { name: 'Inbox, 12' })).toBeVisible()
  await expect(await triaged(b, 'CVE-2024-3094')).toContainText('Patched')
})

test('a later action in the other tab keeps the first tab’s change', async ({ context }) => {
  const [a, b] = await twoTabs(context)
  await a.locator('.trow', { hasText: 'CVE-2024-3094' }).click()
  await a.getByRole('button', { name: 'Patched' }).click()
  await expect(b.getByRole('button', { name: 'Inbox, 12' })).toBeVisible()

  await b.locator('.trow', { hasText: 'CVE-2021-44228' }).click()
  await b.getByRole('button', { name: 'Investigating' }).click()

  await expect(a.getByRole('button', { name: 'Inbox, 11' })).toBeVisible()
  await a.reload()
  await expect(await triaged(a, 'CVE-2024-3094')).toContainText('Patched')
  await expect(a.locator('.trow', { hasText: 'CVE-2021-44228' })).toContainText('Investigating')
})

test('malformed data another tab writes is sanitised, not trusted', async ({ context }) => {
  const [a, b] = await twoTabs(context)
  await b.evaluate(() =>
    localStorage.setItem(
      'watchdog:v1',
      JSON.stringify({
        seen: [],
        stack: 'log4j',
        triage: { 'CVE-2024-3094': 'patched', 'CVE-2021-44228': 'pwned' },
      }),
    ),
  )

  await expect(a.getByRole('button', { name: 'Inbox, 12' })).toBeVisible()
  await expect(await triaged(a, 'CVE-2024-3094')).toContainText('Patched')
  await expect(a.locator('.trow')).toHaveCount(1)
  await expect(a.getByRole('button', { name: /^Edit my stack: no stack yet/ })).toBeVisible()
})

test('storage cleared from another tab starts the Inbox afresh, not with every Threat new', async ({
  context,
}) => {
  const [a, b] = await twoTabs(context)
  // As from devtools, or a Reset in a tab with nothing loaded: storage is emptied, nothing written back.
  await b.evaluate(() => localStorage.clear())

  await expect
    .poll(() =>
      a.evaluate(() => JSON.parse(localStorage.getItem('watchdog:v1') ?? '{}').seen?.length),
    )
    .toBeGreaterThan(0)
  await expect(a.getByRole('button', { name: /^Inbox, 13/ })).toHaveCount(0)
})

test('a change from another tab leaves the note being typed, focused, where it was', async ({
  context,
}) => {
  const [a, b] = await twoTabs(context)
  await b.locator('.trow', { hasText: 'CVE-2021-44228' }).click()
  const field = b.getByLabel('Notes')
  await field.click()
  await field.pressSequentially('runs in billing ')

  await a.locator('.trow', { hasText: 'CVE-2024-3094' }).click()
  await a.getByRole('button', { name: 'Patched' }).click()
  await expect(b.getByRole('button', { name: 'Inbox, 12' })).toBeVisible()

  await expect(field).toBeFocused()
  await field.pressSequentially('api')
  await expect(field).toHaveValue('runs in billing api')
})
