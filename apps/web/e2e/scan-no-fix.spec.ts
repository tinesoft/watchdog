import { expect, test } from '@playwright/test'
import { seedThreats as seed } from '@watchdog-sec/core/testing'

test('a finding with no fixed version says so instead of offering a command', async ({ page }) => {
  await page.route('**/data/threats.json', route =>
    route.fulfill({
      json: {
        ...seed,
        items: seed.items.map(t =>
          t.pkg === 'follow-redirects' ? { ...t, fixed: 'See the advisory' } : t,
        ),
      },
    }),
  )
  await page.goto('./')
  await page.getByRole('button', { name: 'Scan dependencies' }).click()
  await page.locator('#wd-scan-text').fill('{"dependencies":{"follow-redirects":"1.15.5"}}')
  await page.getByRole('button', { name: 'Sniff it' }).click()
  await expect(page.getByText('No fixed version known')).toBeVisible()
  await expect(page.getByText(/npm install follow-redirects/)).toHaveCount(0)
})
