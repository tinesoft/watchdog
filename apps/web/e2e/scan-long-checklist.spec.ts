import { expect, type Page, test } from '@playwright/test'

/** `n` names that sort in the order they are numbered: dep-0000, dep-0001, ... */
const many = (n: number) => Array.from({ length: n }, (_, i) => `dep-${String(i).padStart(4, '0')}`)

/**
 * A package-lock.json v3 whose root lists three Direct dependencies (next@14.1.0 is vulnerable in
 * the seed feed), which pull in 1,200 more.
 */
const PULLED = 1200
const lock = JSON.stringify({
  name: 'app',
  lockfileVersion: 3,
  packages: {
    '': {
      name: 'app',
      dependencies: { next: '14.1.0', 'follow-redirects': '1.15.5', react: '18.2.0' },
    },
    'node_modules/next': { version: '14.1.0' },
    'node_modules/follow-redirects': { version: '1.15.5' },
    'node_modules/react': { version: '18.2.0' },
    ...Object.fromEntries(many(PULLED).map(n => [`node_modules/${n}`, { version: '1.0.0' }])),
  },
})

const saved = (page: Page) =>
  page.evaluate(
    () => (JSON.parse(localStorage.getItem('watchdog:v1')!) as { stack: string[] }).stack,
  )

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

async function scan(page: Page, name: string, text: string): Promise<void> {
  await page.getByRole('button', { name: 'Scan dependencies' }).click()
  await drop(page, name, text)
  await page.getByRole('button', { name: 'Sniff it' }).click()
  await page.getByRole('button', { name: 'Add to my stack' }).click()
}

test.beforeEach(async ({ page }) => {
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'Inbox' })).toBeVisible()
})

test("a 1,200-package lockfile's checklist: Direct dependencies first, the rest collapsed, a filter and Select all / none", async ({
  page,
}) => {
  await page.getByRole('button', { name: /^Edit my stack/ }).click()
  const add = page.getByLabel('Not in the list? Add anything you run')
  await add.fill('react@17.0.2')
  await add.press('Enter')
  const before = await saved(page)

  await scan(page, 'package-lock.json', lock)
  const offer = page.getByRole('region', {
    name: 'Add packages from package-lock.json to my stack',
  })
  await expect(offer).toContainText('Your Direct dependencies are ticked.')
  const box = (entry: string) => offer.getByRole('checkbox', { name: new RegExp(`^${entry}@`) })
  const addN = offer.getByRole('button', { name: /^Add [\d,]+ to my stack$/ })
  const filter = offer.getByRole('searchbox', { name: 'Filter packages' })

  // Direct dependencies come first, ticked but for the one that replaces a version in the Stack.
  const direct = offer.getByRole('group', { name: 'Direct dependencies · 3' })
  await expect(direct.getByRole('checkbox')).toHaveCount(3)
  await expect(box('follow-redirects')).toBeChecked()
  await expect(box('next')).toBeChecked()
  await expect(box('react')).not.toBeChecked()
  await expect(direct.locator('.ofrow', { hasText: 'react@' })).toContainText(
    'replaces react@17.0.2',
  )
  await expect(addN).toHaveText('Add 2 to my stack')

  // The packages they pull in sit collapsed, with a count.
  const more = offer.getByRole('button', { name: /^Pulled in by them/ })
  await expect(more).toHaveText('Pulled in by them · 1,200 none ticked')
  await expect(more).toHaveAttribute('aria-expanded', 'false')
  const pulled = offer.getByRole('group', { name: /^Pulled in by them/ })
  await expect(pulled.getByRole('checkbox')).toHaveCount(0)

  // Expanded, it draws its first 200 rows and points the filter at the rest.
  await more.click()
  await expect(more).toHaveAttribute('aria-expanded', 'true')
  await expect(more).toBeFocused()
  await expect(pulled.getByRole('checkbox')).toHaveCount(200)
  await expect(pulled).toContainText('1,000 more. Filter to find one.')
  await box('dep-0003').check()
  await expect(box('dep-0003')).toBeFocused()
  await expect(more).toHaveText('Pulled in by them · 1,200 1 ticked')
  await expect(addN).toHaveText('Add 3 to my stack')

  // The filter finds a row past the drawn ones, and keeps every tick.
  await filter.fill('DEP-1150')
  await expect(offer.getByRole('checkbox')).toHaveCount(1)
  await expect(pulled).not.toContainText('more.')
  await box('dep-1150').check()
  await expect(addN).toHaveText('Add 4 to my stack')
  await filter.fill('next@')
  await expect(offer.getByRole('checkbox')).toHaveCount(1)
  await expect(box('next')).toBeChecked()
  await filter.fill('nothing-like-it')
  await expect(offer.getByRole('checkbox')).toHaveCount(0)
  await expect(offer).toContainText('No package matches “nothing-like-it”.')

  // Filtered, Select all ticks only the rows it shows: dep-1100 to dep-1199, one already ticked.
  await filter.fill('dep-11')
  await expect(offer.getByRole('checkbox')).toHaveCount(100)
  await offer.getByRole('button', { name: 'Select all' }).click()
  await expect(addN).toHaveText('Add 103 to my stack')
  await filter.fill('')
  await expect(box('dep-0003')).toBeChecked()
  await expect(box('dep-0004')).not.toBeChecked()
  await expect(box('react')).not.toBeChecked()

  // Collapsing keeps the count; unfiltered, Select none and Select all reach every row with a box.
  await more.click()
  await expect(pulled.getByRole('checkbox')).toHaveCount(0)
  await expect(more).toHaveText('Pulled in by them · 1,200 101 ticked')
  await expect(addN).toHaveText('Add 103 to my stack')
  await offer.getByRole('button', { name: 'Select none' }).click()
  await expect(addN).toHaveText('Add 0 to my stack')
  await expect(addN).toBeDisabled()
  await expect(more).toHaveText('Pulled in by them · 1,200 none ticked')
  await offer.getByRole('button', { name: 'Select all' }).click()
  await expect(addN).toHaveText('Add 1,203 to my stack')
  await expect(box('react')).toBeChecked()

  await addN.click()
  await expect(page.getByText('Added 1,203 to your stack')).toBeVisible()
  const after = await saved(page)
  expect(after).toHaveLength(1203)
  expect(after).toContain('react@18.2.0')
  expect(after).not.toContain('react@17.0.2')

  await page.locator('#wd-undo').getByRole('button', { name: 'Undo' }).click()
  expect(await saved(page)).toEqual(before)
})

test("a long file that can't say which packages are direct draws one list, capped, by name", async ({
  page,
}) => {
  const yarn = [
    '# yarn lockfile v1',
    ...many(300).map(n => `${n}@^1.0.0:\n  version "1.0.0"`),
    'follow-redirects@^1.15.0:\n  version "1.15.5"',
  ].join('\n\n')
  await scan(page, 'yarn.lock', `${yarn}\n`)

  const offer = page.getByRole('region', { name: 'Add packages from yarn.lock to my stack' })
  const list = offer.getByRole('group', { name: 'Packages checked · 301' })
  await expect(list.getByRole('checkbox')).toHaveCount(200)
  await expect(list.locator('.ofname').first()).toHaveText('follow-redirects@1.15.5')
  await expect(list).toContainText('101 more, by name. Filter to find one.')
  await expect(offer.getByRole('button', { name: /^Pulled in/ })).toHaveCount(0)
  await expect(offer.getByRole('button', { name: 'Add 1 to my stack' })).toBeEnabled()
})
