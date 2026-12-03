import { expect, test } from '@playwright/test'
import { seedThreats as seed } from '@watchdog-sec/core/testing'

test('a Threat with unknown affected versions shows as Unconfirmed, after the findings, with no command', async ({
  page,
}) => {
  const base = seed.items.find(t => t.pkg === 'follow-redirects')!
  await page.route('**/data/threats.json', route =>
    route.fulfill({
      json: {
        ...seed,
        items: [
          ...seed.items,
          {
            ...base,
            id: 'CVE-2026-9001',
            title: 'left-pad flaw in some deployments',
            pkg: 'left-pad',
            affected: 'Cloud service',
            fixed: 'Fixed by the vendor in May',
          },
        ],
      },
    }),
  )
  await page.goto('./')
  await page.getByRole('button', { name: 'Scan dependencies' }).click()
  await page
    .locator('#wd-scan-text')
    .fill('{"dependencies":{"follow-redirects":"1.15.5","left-pad":"1.3.0"}}')
  await page.getByRole('button', { name: 'Sniff it' }).click()

  const section = page.getByRole('region', { name: /Unconfirmed/ })
  await expect(section).toBeVisible()
  await expect(section).toContainText('left-pad')
  await expect(section).toContainText('CVE-2026-9001')
  await expect(section).toContainText('Fixed by the vendor in May')
  await expect(section.locator('.cmd')).toHaveCount(0)
  await expect(page.getByText(/npm install left-pad/)).toHaveCount(0)
  // After the findings.
  const finding = page.getByText(/npm install follow-redirects/)
  const findingBox = (await finding.boundingBox())!
  const sectionBox = (await section.boundingBox())!
  expect(sectionBox.y).toBeGreaterThan(findingBox.y)
})
