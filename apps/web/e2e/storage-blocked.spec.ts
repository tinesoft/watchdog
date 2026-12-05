import { expect, test } from '@playwright/test'

// Blocked site data (a privacy setting, or the app in a third-party iframe) makes reading
// `localStorage` itself throw. The app still runs for the session; nothing persists.
test('the app runs, and keeps changes for the session, when the browser blocks storage', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Access is denied for this document.', 'SecurityError')
      },
    })
  })
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))

  await page.goto('./')
  await page.getByRole('button', { name: /^All threats/ }).click()
  await page.locator('.trow', { hasText: 'CVE-2024-3094' }).click()
  await page.getByRole('button', { name: 'Patched' }).click()
  await page.getByRole('button', { name: /^Triage/ }).click()

  await expect(page.locator('.trow', { hasText: 'CVE-2024-3094' })).toContainText('Patched')
  expect(errors).toEqual([])
})
