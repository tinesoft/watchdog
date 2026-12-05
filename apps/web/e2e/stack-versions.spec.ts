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
  await page.getByRole('button', { name: 'Import from JSON' }).click()
  await (
    await chooser
  ).setFiles({
    name: 'old.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(old)),
  })
  await expect(page.getByText('Imported 2 Stack entries, 0 Triage statuses, 0 Notes')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(await myStack(page)).toHaveCount(3)
  expect((await saved(page)).stack).toEqual(['log4j', 'windows'])
})

test.describe('Stack chips', () => {
  const versions = (page: Page, name: string) =>
    page
      .locator('.schip')
      .filter({ has: page.getByRole('button', { name: `Add a version of ${name}` }) })
      .locator('.sver')

  async function addVersion(page: Page, name: string, version: string): Promise<void> {
    await page.getByRole('button', { name: `Add a version of ${name}` }).click()
    const field = page.getByLabel(`Version of ${name} you run`)
    await expect(field).toBeFocused()
    await field.fill(version)
    await field.press('Enter')
  }

  test('"+ version" adds a version to the chip and the plain name goes', async ({ page }) => {
    await add(page, 'next')
    await addVersion(page, 'next', '15.1.0')
    await expect(page.getByText('next now matches only the versions you run')).toBeVisible()
    await expect(versions(page, 'next')).toHaveText(['15.1.0'])
    expect((await saved(page)).stack).toEqual(['next@15.1.0'])
    await expect(page.getByLabel('Version of next you run')).toHaveCount(0)
  })

  test('removing one of two versions, then the last one, keeps the plain name', async ({
    page,
  }) => {
    await add(page, 'next@14.2.0')
    await addVersion(page, 'next', '15.1.0')
    await expect(versions(page, 'next')).toHaveText(['14.2.0', '15.1.0'])

    await page.getByRole('button', { name: 'Remove version 14.2.0 of next' }).click()
    expect((await saved(page)).stack).toEqual(['next@15.1.0'])
    await page.getByRole('button', { name: 'Remove version 15.1.0 of next' }).click()
    expect((await saved(page)).stack).toEqual(['next'])
    await expect(versions(page, 'next')).toHaveCount(0)
  })

  test("the chip's ✕ removes every entry of the name", async ({ page }) => {
    await add(page, 'redis')
    await add(page, 'next@14.2.0')
    await add(page, 'next@15.1.0')
    await page.getByRole('button', { name: 'Remove next and its versions' }).click()
    expect((await saved(page)).stack).toEqual(['redis'])
    await page.getByRole('button', { name: 'Remove redis', exact: true }).click()
    expect((await saved(page)).stack).toEqual([])
  })

  test('an invalid version in the chip field shows why and changes nothing', async ({ page }) => {
    await add(page, 'next')
    await addVersion(page, 'next', 'latest')
    await expect(page.getByRole('alert')).toHaveText(
      'A version must be exact, like 15.1.0. Ranges and words such as 7.x, ^1.2 or latest can’t be checked.',
    )
    await expect(page.getByLabel('Version of next you run')).toHaveValue('latest')
    expect((await saved(page)).stack).toEqual(['next'])

    await page.getByLabel('Version of next you run').press('Escape')
    await expect(page.getByLabel('Version of next you run')).toHaveCount(0)
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Add a version of next' })).toBeFocused()
  })

  test('Enter on an empty version field closes it', async ({ page }) => {
    await add(page, 'next')
    await page.getByRole('button', { name: 'Add a version of next' }).click()
    await page.getByLabel('Version of next you run').press('Enter')
    await expect(page.getByLabel('Version of next you run')).toHaveCount(0)
    expect((await saved(page)).stack).toEqual(['next'])
  })

  test('a preset reads as added with a version, and turning it off removes every entry', async ({
    page,
  }) => {
    await add(page, 'next@15.1.0')
    await add(page, 'next@14.2.0')
    const preset = page.getByRole('button', { name: /Next\.js/ })
    await expect(preset).toHaveAttribute('aria-pressed', 'true')
    await preset.click()
    expect((await saved(page)).stack).toEqual([])
    await expect(preset).toHaveAttribute('aria-pressed', 'false')
  })

  test('every chip control is reachable by keyboard', async ({ page }) => {
    await add(page, 'next@15.1.0')
    await page.getByRole('button', { name: 'Remove version 15.1.0 of next' }).focus()
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: 'Add a version of next' })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: 'Remove next and its versions' })).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Enter')
    await page.keyboard.type('15.2.3')
    await page.keyboard.press('Enter')
    expect((await saved(page)).stack).toEqual(['next@15.1.0', 'next@15.2.3'])
    await expect(page.getByRole('button', { name: 'Add a version of next' })).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(page.getByRole('button', { name: 'Remove version 15.2.3 of next' })).toBeFocused()
  })
})

test('after name@, suggestions are exact package names, and picking one waits for the version', async ({
  page,
}) => {
  const box = page.getByLabel('Not in the list? Add anything you run')
  await box.fill('log4j@')
  const option = page.getByRole('option', { name: /^log4j-core@/ })
  await expect(option).toContainText('Maven package')
  await option.click()
  await expect(box).toHaveValue('log4j-core@')
  await expect(page.getByRole('button', { name: /^Remove/ })).toHaveCount(0)
  await box.press('End')
  await box.pressSequentially('2.14.1')
  await box.press('Enter')
  await expect(page.getByRole('button', { name: /^Remove/ })).not.toHaveCount(0)
  expect((await saved(page)).stack).toEqual(['log4j-core@2.14.1'])
})

test('after name@, ↑ ↓ and Enter pick a package name, then Enter adds the version', async ({
  page,
}) => {
  const box = page.getByLabel('Not in the list? Add anything you run')
  await box.fill('next@')
  await expect(page.getByRole('option')).toHaveText([/^next@\s*npm package$/])
  await box.press('ArrowDown')
  await box.press('ArrowUp')
  await expect(page.getByRole('option', { selected: true })).toContainText('next@')
  await box.press('Enter')
  await expect(box).toHaveValue('next@')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await box.pressSequentially('15.1.0')
  await expect(page.getByRole('option')).toHaveText([/^next@15\.1\.0\s*Add as typed$/])
  await box.press('Enter')
  expect((await saved(page)).stack).toEqual(['next@15.1.0'])

  await box.fill('nex')
  await expect(page.getByRole('option')).toHaveText([/^nex\s*Add as typed$/])
})

test('a version that is not exact gets no suggestion, and Enter says why', async ({ page }) => {
  const box = page.getByLabel('Not in the list? Add anything you run')
  await box.fill('next@7.x')
  await expect(page.getByRole('listbox')).toHaveCount(0)
  await box.press('Enter')
  await expect(page.getByRole('alert')).toHaveText(
    'A version must be exact, like 15.1.0. Ranges and words such as 7.x, ^1.2 or latest can’t be checked.',
  )
})

test('My stack says what your versions cleared, and Show it lists them in All threats', async ({
  page,
}) => {
  await add(page, 'follow-redirects@1.15.9')
  await page.getByRole('button', { name: 'All threats' }).click()
  await page.getByRole('button', { name: /^Exploited only/ }).click()
  await myStack(page)
  await expect(
    page.getByText('1 threat matches your stack by name, but not the versions you run.'),
  ).toBeVisible()

  await page.getByRole('button', { name: 'Show it' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('All threats')
  await expect(page.getByRole('button', { name: /^Exploited only/ })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
  await expect(page.locator('.trow')).toHaveCount(1)
  await expect(page.locator('.trow')).toContainText(['CVE-2024-28849'])

  await page.getByRole('button', { name: /^Not affected by your versions/ }).click()
  await expect(page.getByRole('button', { name: /^Not affected by your versions/ })).toHaveCount(0)
  await expect(page.locator('.trow')).toHaveCount(13)
})

test('with no versioned entries, My stack has no cleared line', async ({ page }) => {
  await add(page, 'follow-redirects')
  await expect(await myStack(page)).toContainText(['CVE-2024-28849'])
  await expect(page.getByText(/your stack by name, but not the versions/)).toHaveCount(0)
})
