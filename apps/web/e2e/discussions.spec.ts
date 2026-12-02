import { expect, test, type Page } from '@playwright/test'
import type { Discussion } from '@watchdog-sec/core'
import { seedThreats as seed } from '@watchdog-sec/core/testing'

const LOG4J = 'CVE-2021-44228'
const threads: Discussion[] = [
  {
    site: 'hn',
    title: 'Log4j RCE found',
    url: 'https://news.ycombinator.com/item?id=101',
    points: 1561,
    comments: 712,
    date: '2021-12-10',
  },
  {
    site: 'hn',
    title: 'Log4Shell explained',
    url: 'https://news.ycombinator.com/item?id=102',
    points: 405,
    comments: 96,
    date: '2021-12-10',
  },
]

async function serve(page: Page, discussions: Discussion[] | null) {
  await page.route('**/data/threats.json', route =>
    route.fulfill({
      json: {
        ...seed,
        items: seed.items.map(t => (t.id === LOG4J && discussions ? { ...t, discussions } : t)),
      },
    }),
  )
}
const row = (page: Page) => page.locator('.trow', { hasText: LOG4J })
const pane = (page: Page) => page.getByRole('complementary', { name: 'Threat details' })

async function open(page: Page) {
  await page.goto('./')
  await row(page).click()
  await expect(pane(page)).toContainText(LOG4J)
}

async function setDiscussions(page: Page, label: 'On' | 'Off') {
  await page.getByRole('button', { name: 'Settings', exact: true }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Settings', exact: true })
  await dialog
    .getByRole('group', { name: 'Hacker News discussions' })
    .getByRole('button', { name: label })
    .click()
  await dialog.getByRole('button', { name: 'Done' }).click()
}

test('a discussed Threat shows its HN tag and its Discussions, top thread first', async ({
  page,
}) => {
  await serve(page, threads)
  await open(page)
  await expect(row(page)).toContainText('▲ HN 1.6K')
  await expect(
    page.getByRole('button', { name: `${LOG4J}: `, exact: false }).first(),
  ).toHaveAccessibleName(/discussed on Hacker News, top thread 1,561 points$/)
  const box = pane(page).getByRole('region', { name: 'Discussions' })
  await expect(box.getByRole('link')).toHaveCount(2)
  await expect(box.getByRole('link').first()).toHaveAttribute('href', threads[0]!.url)
  await expect(box.getByRole('link').first()).toContainText('hn · 1,561 pts · 712 comments')
})

test('with Discussions off, the row and detail pane are as before Discussions existed', async ({
  browser,
}) => {
  const markup = async (page: Page) => ({
    row: await row(page).evaluate(e => e.outerHTML),
    pane: await pane(page).evaluate(e => e.outerHTML),
  })
  const before = await browser.newPage()
  await serve(before, null)
  await open(before)
  const expected = await markup(before)

  const page = await browser.newPage()
  await serve(page, threads)
  await open(page)
  await setDiscussions(page, 'Off')
  await page.reload()
  await row(page).click()
  await expect(row(page)).not.toContainText('HN')
  expect(await markup(page)).toEqual(expected)
})
