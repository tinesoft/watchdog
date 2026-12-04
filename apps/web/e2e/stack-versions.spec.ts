import { expect, type Page, test } from '@playwright/test'

const saved = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('watchdog:v1')!) as { stack: string[] })

async function add(page: Page, entry: string): Promise<void> {
  const box = page.getByLabel('Not in the list? Add anything you run')
  await box.fill(entry)
  await box.press('Enter')
}

async function myStack(page: Page) {
  await page.getByRole('button', { name: /^My stack/ }).click()
  return page.locator('.trow')
}

test.beforeEach(async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: /^Edit my stack/ }).click()
})

test('a version the Threat leaves out takes it out of My stack, not out of All threats', async ({
  page,
}) => {
  await add(page, 'follow-redirects')
  await expect(await myStack(page)).toContainText(['CVE-2024-28849'])

  await page.getByRole('button', { name: /^Edit my stack/ }).click()
  await add(page, 'follow-redirects@1.15.9')
  await expect(
    page.getByText('follow-redirects now matches only the versions you run'),
  ).toBeVisible()
  expect((await saved(page)).stack).toEqual(['follow-redirects@1.15.9'])
  await expect(await myStack(page)).toHaveCount(0)

  await page.getByRole('button', { name: 'All threats' }).click()
  await expect(page.locator('.trow', { hasText: 'CVE-2024-28849' })).toHaveCount(1)
})

test('an Exploited Threat your version clears does not wake the dog; one matched only by a word does', async ({
  page,
}) => {
  await add(page, 'log4j-core@2.17.1')
  await expect(page.locator('.side-card')).not.toContainText('woof')
  await expect(await myStack(page)).toHaveCount(0)

  await page.getByRole('button', { name: /^Edit my stack/ }).click()
  await add(page, 'log4j@2.14.1')
  await expect(page.locator('.side-card')).toContainText('woof! 1 exploited')
  await expect(await myStack(page)).toContainText(['Log4Shell'])
})

test('a refused entry shows why and leaves the Stack as it was', async ({ page }) => {
  await add(page, 'redis')
  for (const [entry, message] of [
    [
      'tar@7.x',
      'A version must be exact, like 15.1.0. Ranges and words such as 7.x, ^1.2 or latest can’t be checked.',
    ],
    ['tar@', 'Add the version you run after the @, like tar@15.1.0.'],
    ['tar@@1.2.3', 'Type a name before the @, like next@15.1.0.'],
  ]) {
    await add(page, entry!)
    await expect(page.getByRole('alert')).toHaveText(message!)
    await expect(page.getByLabel('Not in the list? Add anything you run')).toHaveValue(entry!)
    expect((await saved(page)).stack).toEqual(['redis'])
  }
  await page.getByLabel('Not in the list? Add anything you run').fill('tar@7.5.30')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('an old saved Stack loads with the same Stack and Mine', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('wd-old')) return
    sessionStorage.setItem('wd-old', '1')
    localStorage.setItem('watchdog:v1', JSON.stringify({ seen: [], stack: ['log4j', 'windows'] }))
  })
  await page.reload()
  await expect(await myStack(page)).toHaveCount(3)
  expect((await saved(page)).stack).toEqual(['log4j', 'windows'])
})

test('an old export imports with the same Stack and Mine', async ({ page }) => {
  const old = { seen: [], stack: ['log4j', 'windows'] }
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('tab', { name: 'Your data' }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Import JSON' }).click()
  await (
    await chooser
  ).setFiles({
    name: 'old.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(old)),
  })
  await expect(page.getByText('Imported')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(await myStack(page)).toHaveCount(3)
  expect((await saved(page)).stack).toEqual(['log4j', 'windows'])
})
