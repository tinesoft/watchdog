import { expect, type Locator, type Page, test } from '@playwright/test'

/** The design's sample Stack: one case of each verdict on the seed Threats. */
const SAMPLE = ['next@15.1.0', 'windows', 'openssh@9.6p1', 'follow-redirects@1.15.9']

async function withStack(page: Page, stack: string[]): Promise<void> {
  await page.addInitScript(s => {
    if (sessionStorage.getItem('wd-stack')) return
    sessionStorage.setItem('wd-stack', '1')
    localStorage.setItem('watchdog:v1', JSON.stringify({ seen: [], stack: s }))
  }, stack)
  await page.goto('./')
}

async function open(page: Page, view: RegExp | string, id: string) {
  await page.getByRole('button', { name: view }).click()
  await page.locator('.trow', { hasText: id }).click()
  return page.getByRole('complementary', { name: 'Threat details' })
}

const yourVersion = (panel: Locator) =>
  panel
    .locator('div')
    .filter({ has: panel.page().getByText('Your version', { exact: true }) })
    .last()

test('the panel tells an affected version what to upgrade to on its major', async ({ page }) => {
  await withStack(page, SAMPLE)
  const panel = await open(page, /^My stack/, 'CVE-2025-29927')
  const box = yourVersion(panel)
  await expect(box).toContainText('next 15.1.0affected')
  await expect(box).toContainText('Upgrade to 15.2.3, the lowest fix on 15.x.')
  await expect(box).not.toContainText('windows')
})

test('the panel says when there is no fix on the major yet, and what the fix text says', async ({
  page,
}) => {
  await withStack(page, ['next@11.2.0'])
  const box = yourVersion(await open(page, /^My stack/, 'CVE-2025-29927'))
  await expect(box).toContainText('next 11.2.0affected')
  await expect(box).toContainText(
    'No fix on 11.x yet. Fixed in: 12.3.5 · 13.5.9 · 14.2.25 · 15.2.3.',
  )
})

test('the panel says why a version could not be checked against an unreadable range', async ({
  page,
}) => {
  await withStack(page, SAMPLE)
  const panel = await open(page, /^My stack/, 'CVE-2024-6387')
  const box = yourVersion(panel)
  await expect(box).toContainText('openssh 9.6p1unconfirmed')
  await expect(box).toContainText(
    'Its affected versions, 8.5p1 – 9.7p1 (glibc Linux), can’t be compared with yours. Check them against your version.',
  )
})

test('the panel names the range that cleared a Threat, opened from All threats', async ({
  page,
}) => {
  await withStack(page, SAMPLE)
  const panel = await open(page, 'All threats', 'CVE-2024-28849')
  const box = yourVersion(panel)
  await expect(box).toContainText('follow-redirects 1.15.9not affected')
  await expect(box).toContainText('Outside < 1.15.6, so this threat is not in My stack.')
})

test('the panel says which entry to add when a version matched only by a word', async ({
  page,
}) => {
  await withStack(page, ['log4j@2.14.1'])
  const panel = await open(page, /^My stack/, 'CVE-2021-44228')
  const box = yourVersion(panel)
  await expect(box).toContainText('log4j 2.14.1unconfirmed')
  await expect(box).toContainText(
    'Matched by name, but the package is org.apache.logging.log4j:log4j-core, so your version was not checked. Add log4j-core@2.14.1 to check it.',
  )
})

test('a plain entry adds no Your version box', async ({ page }) => {
  await withStack(page, SAMPLE)
  const panel = await open(page, /^My stack/, 'CVE-2024-38063')
  await expect(panel.getByText('How to fix')).toBeVisible()
  await expect(panel.getByText('Your version', { exact: true })).toHaveCount(0)
})

test('the UNCONFIRMED tag marks an Unconfirmed row and not a confirmed one', async ({ page }) => {
  await withStack(page, SAMPLE)
  await page.getByRole('button', { name: /^My stack/ }).click()
  const openssh = page.locator('.trow', { hasText: 'CVE-2024-6387' })
  await expect(openssh.getByText('? unconfirmed')).toBeVisible()
  await expect(openssh).toHaveAccessibleName(/in my stack, unconfirmed/)
  await expect(
    page.locator('.trow', { hasText: 'CVE-2025-29927' }).getByText('? unconfirmed'),
  ).toHaveCount(0)
  await expect(
    page.locator('.trow', { hasText: 'CVE-2024-38063' }).getByText('? unconfirmed'),
  ).toHaveCount(0)
})

test('an Exploited Unconfirmed Mine Threat in the Inbox makes the dog bark', async ({ page }) => {
  await withStack(page, ['log4j@2.14.1'])
  await page.getByRole('button', { name: /^Inbox/ }).click()
  await expect(
    page.locator('.trow', { hasText: 'CVE-2021-44228' }).getByText('? unconfirmed'),
  ).toBeVisible()
  await expect(page.locator('.side-card')).toContainText('woof! 1 exploited')
})

test('the panel offers Add to my stack only when no Stack entry names the Threat', async ({
  page,
}) => {
  await withStack(page, SAMPLE)
  const panel = await open(page, 'All threats', 'CVE-2024-28849')
  await expect(panel.getByRole('button', { name: 'Copy link' })).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Add to my stack' })).toHaveCount(0)
  await page.locator('.trow', { hasText: 'CVE-2024-3094' }).click()
  await expect(panel.getByRole('button', { name: 'Add to my stack' })).toBeVisible()
})
