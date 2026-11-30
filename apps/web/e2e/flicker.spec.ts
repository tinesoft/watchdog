import { expect, test, type Page } from '@playwright/test'

// Every render rebuilds the shell with innerHTML, so each element is new. An entrance animation
// (rise, slidein, popin) must play only when its element first appears, as it would on a React mount,
// not again on every click: replaying it on the rows and the detail pane makes the page flicker.

/** The entrance animations started since the last render, by animation name. */
const entrances = (page: Page) =>
  page.evaluate(() =>
    document
      .getAnimations()
      .filter(
        a =>
          a instanceof CSSAnimation &&
          a.playState === 'running' &&
          a.effect?.getComputedTiming().iterations !== Infinity,
      )
      .map(a => (a as CSSAnimation).animationName),
  )

test.beforeEach(async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: /^All threats/ }).click()
  await expect(page.locator('.trow').first()).toBeVisible()
  await expect.poll(() => entrances(page)).toEqual([])
})

test('the rows and the detail pane do not replay their entrance on a click', async ({ page }) => {
  await page.locator('.trow').nth(1).click()
  expect(await entrances(page)).toEqual(['slidein'])
  await expect.poll(() => entrances(page)).toEqual([])

  await page.locator('.trow').nth(2).click()
  expect(await entrances(page)).toEqual([])
  await page.getByRole('button', { name: 'Collapse sidebar' }).click()
  expect(await entrances(page)).toEqual([])
})

test('a dialog does not replay its entrance when something inside it is clicked', async ({
  page,
}) => {
  await page
    .getByRole('button', { name: /settings/i })
    .first()
    .click()
  await expect.poll(() => entrances(page)).toEqual([])
  await page.getByRole('dialog').getByRole('button').nth(1).click()
  expect(await entrances(page)).toEqual([])
})

test('the rows still rise in when the list changes', async ({ page }) => {
  await page.getByRole('button', { name: /^Inbox/ }).click()
  expect(await entrances(page)).toContain('rise')
})
