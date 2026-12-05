import { readFile } from 'node:fs/promises'
import { expect, type Page, test } from '@playwright/test'

/** A user who tracks xz and patched it with a Note. */
const USER = {
  seen: [],
  stack: ['xz'],
  triage: { 'CVE-2024-3094': 'patched' },
  notes: { 'CVE-2024-3094': 'rolled back to 5.4.6' },
}

const IMPORTED = 'Imported 1 Stack entry, 1 Triage status, 1 Note'

// Saved before the app's script runs: written under a live page, a first visit settling on the
// Threats' arrival would save over it.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(u => {
    if (!sessionStorage.getItem('wd-seeded')) {
      sessionStorage.setItem('wd-seeded', '1')
      localStorage.setItem('watchdog:v1', JSON.stringify(u))
    }
  }, USER)
  await page.goto('./')
})

async function yourData(page: Page) {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('tab', { name: 'Your data' }).click()
}

async function importFile(page: Page, file: { name: string; buffer: Buffer }) {
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Import from JSON' }).click()
  await (await chooser).setFiles({ ...file, mimeType: 'application/json' })
}

async function eraseEverything(page: Page) {
  page.once('dialog', d => d.accept())
  await page.getByRole('button', { name: 'Reset everything' }).click()
}

const savedStack = (page: Page) =>
  page.evaluate(
    () => (JSON.parse(localStorage.getItem('watchdog:v1')!) as { stack: string[] }).stack,
  )

async function noteOn(page: Page, id: string) {
  await page.getByRole('button', { name: 'All threats' }).click()
  await page.locator('.trow', { hasText: id }).click()
  return page.locator('#wd-note')
}

test('an export imported after erasing everything brings the Stack, Triage and Notes back', async ({
  page,
}) => {
  await yourData(page)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export as JSON' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^watchdog-data-\d{4}-\d{2}-\d{2}\.json$/)
  const buffer = await readFile((await file.path())!)

  await eraseEverything(page)
  await importFile(page, { name: file.suggestedFilename(), buffer })
  await expect(page.getByText(IMPORTED)).toBeVisible()
  await page.keyboard.press('Escape')

  expect(await savedStack(page)).toEqual(['xz'])
  await expect(await noteOn(page, 'CVE-2024-3094')).toHaveValue('rolled back to 5.4.6')
  await expect(page.locator('.trow', { hasText: 'CVE-2024-3094' })).toContainText('Patched')
})

test('Undo after an import puts back what this browser had', async ({ page }) => {
  await yourData(page)
  const other = { seen: [], stack: ['nginx'], triage: {}, notes: {} }
  await importFile(page, { name: 'other.json', buffer: Buffer.from(JSON.stringify(other)) })
  await expect(page.getByText('Imported 1 Stack entry, 0 Triage statuses, 0 Notes')).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await page.keyboard.press('Escape')

  expect(await savedStack(page)).toEqual(['xz'])
  await expect(await noteOn(page, 'CVE-2024-3094')).toHaveValue('rolled back to 5.4.6')
})

test('a file that is not an export changes nothing', async ({ page }) => {
  await yourData(page)
  const pkg = { name: 'app', dependencies: { react: '^19.0.0' } }
  await importFile(page, { name: 'package.json', buffer: Buffer.from(JSON.stringify(pkg)) })
  await expect(page.getByText('That file is not a watchdog export')).toBeVisible()
  await page.keyboard.press('Escape')

  expect(await savedStack(page)).toEqual(['xz'])
  await expect(await noteOn(page, 'CVE-2024-3094')).toHaveValue('rolled back to 5.4.6')
})
