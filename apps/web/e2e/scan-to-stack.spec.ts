import { expect, type Page, test } from '@playwright/test'
import type { Threat } from '@watchdog-sec/core'
import { seedThreats as seed } from '@watchdog-sec/core/testing'

const leftPad: Threat = {
  ...seed.items.find(t => t.pkg === 'follow-redirects')!,
  id: 'CVE-2026-9001',
  title: 'left-pad flaw in some deployments',
  product: 'npm · left-pad',
  pkg: 'left-pad',
  affected: 'Cloud service',
  fixed: 'Fixed by the vendor in May',
}

const saved = (page: Page) =>
  page.evaluate(
    () => (JSON.parse(localStorage.getItem('watchdog:v1')!) as { stack: string[] }).stack,
  )

async function addToStack(page: Page, entry: string): Promise<void> {
  const box = page.getByLabel('Not in the list? Add anything you run')
  await box.fill(entry)
  await box.press('Enter')
}

async function scan(page: Page, text: string): Promise<void> {
  await page.getByRole('button', { name: 'Scan dependencies' }).click()
  await page.locator('#wd-scan-text').fill(text)
  await page.getByRole('button', { name: 'Sniff it' }).click()
}

/** Drops a file on the Scan view's drop area, as a user dragging it from their desktop. */
async function drop(page: Page, name: string, text: string): Promise<void> {
  const dt = await page.evaluateHandle(
    ([name, text]) => {
      const dt = new DataTransfer()
      dt.items.add(new File([text], name))
      return dt
    },
    [name, text] as const,
  )
  await page.locator('[data-drop]').dispatchEvent('drop', { dataTransfer: dt })
}

const PACKAGE_JSON = JSON.stringify({
  dependencies: {
    next: '15.1.0',
    'follow-redirects': '1.15.5',
    'left-pad': '1.3.0',
    zod: '3.23.8',
  },
})

test.beforeEach(async ({ page }) => {
  await page.route('**/data/threats.json', route =>
    route.fulfill({ json: { ...seed, items: [...seed.items, leftPad] } }),
  )
  await page.goto('./')
})

/** A package-lock.json v3: four Direct dependencies, and two packages pulled in by them. */
const PACKAGE_LOCK = JSON.stringify({
  name: 'app',
  lockfileVersion: 3,
  packages: {
    '': {
      name: 'app',
      dependencies: {
        next: '^15.1.0',
        'follow-redirects': '^1.15.5',
        'left-pad': '^1.3.0',
        zod: '^3.23.8',
      },
    },
    'node_modules/next': { version: '15.1.0' },
    'node_modules/follow-redirects': { version: '1.15.5' },
    'node_modules/left-pad': { version: '1.3.0' },
    'node_modules/zod': { version: '3.23.8' },
    'node_modules/debug': { version: '4.3.4' },
    'node_modules/ms': { version: '2.1.3' },
  },
})

test("a lockfile's Direct dependencies go into the Stack, and Undo takes them back out", async ({
  page,
}) => {
  await page.getByRole('button', { name: /^Edit my stack/ }).click()
  await addToStack(page, 'next@14.2.0')
  await addToStack(page, 'zod@3.23.8')
  const before = await saved(page)
  expect(before).toEqual(['next@14.2.0', 'zod@3.23.8'])

  await page.getByRole('button', { name: 'Scan dependencies' }).click()
  await drop(page, 'package-lock.json', PACKAGE_LOCK)
  await page.getByRole('button', { name: 'Sniff it' }).click()
  const open = page.getByRole('button', { name: 'Add to my stack' })
  await expect(open).toHaveAttribute('aria-expanded', 'false')
  await open.click()
  await expect(open).toHaveAttribute('aria-expanded', 'true')

  const offer = page.getByRole('region', {
    name: 'Add packages from package-lock.json to my stack',
  })
  await expect(offer).toContainText(
    'Your Direct dependencies are ticked. The packages they pull in are not, until you tick them.',
  )
  const box = (entry: string) => offer.getByRole('checkbox', { name: new RegExp(`^${entry}`) })
  await expect(box('follow-redirects@1.15.5')).toBeChecked()
  await expect(box('left-pad@1.3.0')).toBeChecked()
  await expect(box('next@15.1.0')).not.toBeChecked()

  // The packages pulled in sit in a collapsed group, none ticked.
  const pulledIn = offer.getByRole('button', { name: /^Pulled in by them · 2/ })
  await expect(pulledIn).toHaveAttribute('aria-expanded', 'false')
  await expect(pulledIn).toContainText('none ticked')
  await expect(box('ms@2.1.3')).toHaveCount(0)
  await pulledIn.click()
  await expect(box('debug@4.3.4')).not.toBeChecked()
  await expect(box('ms@2.1.3')).not.toBeChecked()
  await expect(offer.locator('.ofrow', { hasText: 'follow-redirects' })).toContainText('medium')
  await expect(offer.locator('.ofrow', { hasText: 'follow-redirects' })).toContainText('new')
  await expect(offer.locator('.ofrow', { hasText: 'left-pad' })).toContainText('Unconfirmed')
  await expect(offer.locator('.ofrow', { hasText: 'next@' })).toContainText('replaces next@14.2.0')
  // The exact entry is in the Stack: no box to tick.
  await expect(offer.locator('.ofrow', { hasText: 'zod@' })).toContainText('in your stack')
  await expect(offer.getByRole('checkbox', { name: /^zod/ })).toHaveCount(0)

  const add = offer.getByRole('button', { name: /^Add \d+ to my stack$/ })
  await expect(add).toHaveText('Add 2 to my stack')
  await box('left-pad@1.3.0').uncheck()
  await expect(add).toHaveText('Add 1 to my stack')
  await box('follow-redirects@1.15.5').uncheck()
  await expect(add).toHaveText('Add 0 to my stack')
  await expect(add).toBeDisabled()
  await box('follow-redirects@1.15.5').check()
  await box('next@15.1.0').check()
  await expect(add).toHaveText('Add 2 to my stack')
  await add.click()

  await expect(page.getByText('Added 2 to your stack')).toBeVisible()
  await expect(offer).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Scan dependencies' })).toBeVisible()
  expect((await saved(page)).sort()).toEqual([
    'follow-redirects@1.15.5',
    'next@15.1.0',
    'zod@3.23.8',
  ])

  await page.getByRole('button', { name: /^My stack/ }).click()
  await expect(page.locator('.trow', { hasText: 'CVE-2024-28849' })).toHaveCount(1)

  await page.locator('#wd-undo').getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByText('Undone')).toBeVisible()
  expect(await saved(page)).toEqual(before)
  await expect(page.locator('.trow', { hasText: 'CVE-2024-28849' })).toHaveCount(0)
})

test('a file whose every package is a Direct dependency ticks them all', async ({ page }) => {
  await page.getByRole('button', { name: 'Scan dependencies' }).click()
  await drop(
    page,
    'go.mod',
    'module example.com/app\n\ngo 1.22\n\nrequire (\n\tgithub.com/spf13/cobra v1.8.0\n\tgithub.com/gin-gonic/gin v1.9.1\n)\n',
  )
  await page.getByRole('button', { name: 'Sniff it' }).click()
  await page.getByRole('button', { name: 'Add to my stack' }).click()

  const offer = page.getByRole('region', { name: 'Add packages from go.mod to my stack' })
  await expect(offer).toContainText(
    'Every package in go.mod is a Direct dependency, so all are ticked.',
  )
  // The Go toolchain the go directive names is a Direct dependency too.
  await expect(offer.getByRole('checkbox', { checked: true })).toHaveCount(3)
  await expect(offer.getByRole('button', { name: /^Pulled in/ })).toHaveCount(0)
})

test('Cancel, a new Scan and Clear each close the checklist and drop its ticks', async ({
  page,
}) => {
  await scan(page, PACKAGE_JSON)
  const open = page.getByRole('button', { name: 'Add to my stack' })
  const offer = page.getByRole('region', { name: /^Add packages from/ })
  const leftPadBox = offer.getByRole('checkbox', { name: /^left-pad/ })

  await open.click()
  await leftPadBox.uncheck()
  await offer.getByRole('button', { name: 'Cancel' }).click()
  await expect(offer).toHaveCount(0)
  await expect(open).toHaveAttribute('aria-expanded', 'false')
  await open.click()
  await expect(leftPadBox).toBeChecked()

  // The toggle closes it too.
  await leftPadBox.uncheck()
  await open.click()
  await open.click()
  await expect(leftPadBox).toBeChecked()

  await leftPadBox.uncheck()
  await page.getByRole('button', { name: 'Sniff it' }).click()
  await expect(offer).toHaveCount(0)
  await open.click()
  await expect(leftPadBox).toBeChecked()

  await drop(page, 'bom.cdx.json', '{"bomFormat":"CycloneDX","specVersion":"1.5","components":[]}')
  await expect(offer).toHaveCount(0)
})

test("a yarn.lock, which can't say which packages are direct, ticks only the vulnerable and Unconfirmed ones, first", async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Scan dependencies' }).click()
  await drop(
    page,
    'yarn.lock',
    [
      '# yarn lockfile v1',
      '',
      'ms@^2.1.1:\n  version "2.1.3"',
      'follow-redirects@^1.15.0:\n  version "1.15.5"',
      'axios@^1.6.0:\n  version "1.6.0"',
      'left-pad@^1.3.0:\n  version "1.3.0"',
      '',
    ].join('\n\n'),
  )
  await page.getByRole('button', { name: 'Sniff it' }).click()
  await page.getByRole('button', { name: 'Add to my stack' }).click()

  const offer = page.getByRole('region', { name: 'Add packages from yarn.lock to my stack' })
  await expect(offer).toContainText(
    'yarn.lock doesn’t say which packages are direct, so the vulnerable and Unconfirmed ones are ticked and listed first.',
  )
  const boxes = offer.getByRole('checkbox')
  await expect(boxes).toHaveCount(4)
  const names = await offer.locator('.ofname').allTextContents()
  expect(names).toEqual(['follow-redirects@1.15.5', 'left-pad@1.3.0', 'axios@1.6.0', 'ms@2.1.3'])
  expect(await boxes.evaluateAll(els => els.map(el => (el as HTMLInputElement).checked))).toEqual([
    true,
    true,
    false,
    false,
  ])
  await expect(offer.getByRole('button', { name: 'Add 2 to my stack' })).toBeEnabled()
})
