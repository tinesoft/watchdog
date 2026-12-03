import { expect, test, type Page } from '@playwright/test'

/** A package-lock.json well over the paste-box threshold: next@14.1.0 (in the seed feed) plus filler. */
const FILLER = 4000
const bigLock = JSON.stringify({
  name: 'app',
  lockfileVersion: 3,
  packages: {
    '': { name: 'app' },
    'node_modules/next': { version: '14.1.0' },
    ...Object.fromEntries(
      Array.from({ length: FILLER }, (_, i) => [
        `node_modules/filler-package-number-${i}`,
        {
          version: '1.0.0',
          resolved: `https://registry.npmjs.org/filler-${i}/-/filler-${i}-1.0.0.tgz`,
        },
      ]),
    ),
  },
})

/** Drops a file on the Scan view's drop area, as a user dragging it from their desktop. */
async function drop(page: Page, name: string, text: string | { bytes: number }): Promise<void> {
  const dt = await page.evaluateHandle(
    ([name, text]) => {
      const dt = new DataTransfer()
      const body = typeof text === 'string' ? text : new Uint8Array(text.bytes)
      dt.items.add(new File([body], name))
      return dt
    },
    [name, text] as const,
  )
  await page.locator('[data-drop]').dispatchEvent('drop', { dataTransfer: dt })
}

test.beforeEach(async ({ page }) => {
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'Inbox' })).toBeVisible()
  await page.getByRole('button', { name: 'Scan dependencies' }).click()
})

test('a large dropped lockfile shows its name and component count, then Scans', async ({
  page,
}) => {
  expect(bigLock.length).toBeGreaterThan(300_000)
  await drop(page, 'package-lock.json', bigLock)
  await expect(page.getByText('package-lock.json', { exact: true })).toBeVisible()
  await expect(page.getByText('4,001 components')).toBeVisible()
  await expect(page.locator('#wd-scan-text')).toHaveCount(0)
  await page.getByRole('button', { name: 'Sniff it' }).click()
  await expect(page.getByText('4001 deps scanned')).toBeVisible()
  await expect(page.getByText('npm install next@14.2.25')).toBeVisible()
})

test('clearing a large dropped file empties the Scan and brings the paste box back', async ({
  page,
}) => {
  await drop(page, 'package-lock.json', bigLock)
  await page.getByRole('button', { name: 'Sniff it' }).click()
  await expect(page.getByText('4001 deps scanned')).toBeVisible()
  await page.getByRole('button', { name: 'Clear file' }).click()
  await expect(page.locator('#wd-scan-text')).toHaveValue('')
  await expect(page.getByText('4001 deps scanned')).toHaveCount(0)
  await expect(page.getByText('4,001 components')).toHaveCount(0)
  await page.getByRole('button', { name: 'Sniff it' }).click()
  await expect(page.getByText('Drop a file or paste its contents first')).toBeVisible()
})

test('a small dropped file still goes into the paste box', async ({ page }) => {
  await drop(page, 'requirements.txt', 'left-pad==1.0.0\n')
  await expect(page.locator('#wd-scan-text')).toHaveValue('left-pad==1.0.0\n')
})

test('a file over 50 MB is refused as too large, one under it is kept', async ({ page }) => {
  await drop(page, 'bom.json', { bytes: 50_000_001 })
  await expect(page.getByText('That file is too large to scan')).toBeVisible()
  await drop(page, 'requirements.txt', { bytes: 6_000_000 })
  await expect(page.getByText('requirements.txt', { exact: true })).toBeVisible()
  await expect(page.locator('#wd-scan-text')).toHaveCount(0)
})
