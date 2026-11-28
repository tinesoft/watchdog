import { expect, test } from '@playwright/test'
import { seedThreats } from '@watchdog-sec/core/testing'
import { threatResult } from './results.ts'
import { expectNoOverflow, links, show, THEMES, WIDTHS } from './view.ts'

for (const theme of THEMES)
  for (const width of WIDTHS)
    test(`the Threat card fits ${width}px in ${theme}`, async ({ page }) => {
      const view = await show(page, 'threat', await threatResult('CVE-2021-44228'), {
        theme,
        width,
      })
      await expect(view.locator('body')).toHaveClass(`wd-${theme}`)
      await expect(view.getByRole('heading')).toHaveText(
        'Log4Shell: JNDI lookup remote code execution',
      )
      await expectNoOverflow(page)
    })

test('an Exploited Threat shows its KEV action, and a Maven one both its commands', async ({
  page,
}) => {
  const view = await show(page, 'threat', await threatResult('CVE-2021-44228'))
  await expect(view.getByText('Exploited', { exact: true })).toBeVisible()
  await expect(view.getByText(/^KEV required action: /)).toBeVisible()
  await expect(view.locator('.cmd code')).toHaveText([
    /^mvn versions:use-dep-version /,
    'implementation("org.apache.logging.log4j:log4j-core:2.17.1")',
  ])
  await expect(view.getByText('Gradle: update the version in build.gradle')).toBeVisible()
})

test('a Threat with no command shows no command box', async ({ page }) => {
  const view = await show(page, 'threat', await threatResult('CVE-2024-3094'))
  await expect(view.getByText('Revert to 5.4.6, or 5.6.2+')).toBeVisible()
  await expect(view.locator('.cmd')).toHaveCount(0)
  await expect(view.getByText(/^KEV required action/)).toHaveCount(0)
})

test('shows the stale and the overdue banners', async ({ page }) => {
  const stale = await show(page, 'threat', await threatResult('CVE-2025-29927', 'stale'))
  await expect(stale.getByText(/couldn't refresh it/)).toBeVisible()
  const overdue = await show(page, 'threat', await threatResult('CVE-2025-29927', 'overdue'))
  await expect(overdue.getByText(/watchdog's collection may be failing/)).toBeVisible()
})

test('Sources expand, and links go through the host', async ({ page }) => {
  const threats = seedThreats.items.map(t =>
    t.id === 'CVE-2024-3094'
      ? {
          ...t,
          advisories: [
            {
              source: 'NVD',
              title: 'CVE-2024-3094 Detail',
              url: 'https://nvd.nist.gov/vuln/detail/CVE-2024-3094',
            },
          ],
        }
      : t,
  )
  const view = await show(page, 'threat', await threatResult('CVE-2024-3094', 'normal', threats))
  const nvd = view.getByRole('link', { name: /^NVD: CVE-2024-3094 Detail/ })
  await expect(nvd).toBeHidden()
  await view.getByText('Sources (2)').click()
  await expect(nvd).toBeVisible()
  await expect(view.getByRole('link', { name: /The xz backdoor story/ })).toBeVisible()
  await view.getByRole('link', { name: 'open on watchdog ↗' }).click()
  await expect
    .poll(() => links(page))
    .toEqual(['https://tinesoft.github.io/watchdog/#CVE-2024-3094'])
})

test('Copy puts the command on the clipboard', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const view = await show(page, 'threat', await threatResult('CVE-2025-29927'))
  // One command for each release line the fix names, so nobody on 14.x is sent to 15.
  await expect(view.locator('.cmd-label')).toHaveText([
    'npm 12.x',
    'npm 13.x',
    'npm 14.x',
    'npm 15.x',
  ])
  await view
    .locator('.cmd', { hasText: 'next@14.2.25' })
    .getByRole('button', { name: 'Copy', exact: true })
    .click()
  await expect(view.getByRole('button', { name: 'Copied' })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('npm install next@14.2.25')
})

test('a refused clipboard selects the command and says to press ⌘C', async ({ page }) => {
  const view = await show(page, 'threat', await threatResult('CVE-2025-29927'), {
    clipboard: 'deny',
  })
  await view
    .locator('.cmd', { hasText: 'next@15.2.3' })
    .getByRole('button', { name: 'Copy', exact: true })
    .click()
  await expect(view.getByRole('button', { name: 'Selected: press ⌘C' })).toBeVisible()
  const f = page.frames().find(x => x !== page.mainFrame())!
  expect(await f.evaluate(() => getSelection()?.toString())).toBe('npm install next@15.2.3')
})
