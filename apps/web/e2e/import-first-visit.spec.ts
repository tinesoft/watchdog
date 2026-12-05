import { expect, test } from '@playwright/test'

test('an import undone before the data arrives still leaves a first visit Inbox', async ({
  page,
}) => {
  let release!: () => void
  const held = new Promise<void>(r => (release = r))
  await page.route('**/data/threats.json', async route => {
    await held
    await route.continue()
  })
  await page.goto('./')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('tab', { name: 'Your data' }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Import from JSON' }).click()
  await (
    await chooser
  ).setFiles({
    name: 'other.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ seen: [], stack: ['nginx'] })),
  })
  await page.getByRole('button', { name: 'Undo' }).click()
  await page.keyboard.press('Escape')

  release()
  await expect(page.getByRole('button', { name: /^Inbox, 4/ })).toBeVisible()
})
