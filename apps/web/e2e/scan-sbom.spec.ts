import { expect, test, type Page } from '@playwright/test'
import type { Threat } from '@watchdog-sec/core'
import { seedThreats as seed } from '@watchdog-sec/core/testing'

const angular: Threat = {
  ...seed.items[0]!,
  id: 'CVE-2026-1001',
  title: 'Angular core flaw',
  product: 'npm · @angular/core',
  eco: 'npm',
  pkg: '@angular/core',
  affected: '< 17.3.1',
  fixed: '17.3.1',
}

const leftPad: Threat = {
  ...seed.items[0]!,
  id: 'CVE-2026-9001',
  title: 'left-pad flaw in some deployments',
  product: 'npm · left-pad',
  eco: 'npm',
  pkg: 'left-pad',
  affected: 'Cloud service',
  fixed: 'Fixed by the vendor in May',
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

test('a pasted CycloneDX SBOM gives a finding and says what it could not check', async ({
  page,
}) => {
  await page.route('**/data/threats.json', route =>
    route.fulfill({ json: { ...seed, items: [...seed.items, angular] } }),
  )
  await page.goto('./')
  await page.getByRole('button', { name: 'Scan dependencies' }).click()
  await expect(page.getByText(/CycloneDX/)).toBeVisible()
  await page.locator('#wd-scan-text').fill(
    JSON.stringify({
      bomFormat: 'CycloneDX',
      specVersion: '1.5',
      components: [
        { name: 'core', purl: 'pkg:npm/%40angular/core@17.0.0' },
        { name: 'libc6', purl: 'pkg:deb/debian/libc6@2.36' },
        { name: 'zlib', purl: 'pkg:rpm/redhat/zlib@1.2.11' },
        { name: 'openssl', purl: 'pkg:deb/debian/openssl@3.0.11' },
      ],
    }),
  )
  await page.getByRole('button', { name: 'Sniff it' }).click()
  await expect(page.getByText('1 vulnerable')).toBeVisible()
  await expect(page.getByText('npm install @angular/core@17.3.1')).toBeVisible()
  await expect(page.getByText('3 components not checked: 2 deb · 1 rpm.')).toBeVisible()
})

test('a large dropped SBOM shows its name and component count, then a finding, the Unconfirmed section and the not-checked line', async ({
  page,
}) => {
  const OS_PACKAGES = 3000
  const bom = JSON.stringify({
    bomFormat: 'CycloneDX',
    specVersion: '1.5',
    components: [
      { name: 'core', purl: 'pkg:npm/%40angular/core@17.0.0' },
      { name: 'left-pad', purl: 'pkg:npm/left-pad@1.3.0' },
      ...Array.from({ length: OS_PACKAGES }, (_, i) => ({
        name: `os-package-number-${i}`,
        purl: `pkg:deb/debian/os-package-number-${i}@1.0.${i}-1+deb12u1`,
      })),
    ],
  })
  expect(bom.length).toBeGreaterThan(200_000)
  await page.route('**/data/threats.json', route =>
    route.fulfill({ json: { ...seed, items: [...seed.items, angular, leftPad] } }),
  )
  await page.goto('./')
  await page.getByRole('button', { name: 'Scan dependencies' }).click()
  await drop(page, 'bom.json', bom)
  await expect(page.getByText('bom.json', { exact: true })).toBeVisible()
  await expect(page.getByText('3,002 components')).toBeVisible()
  await expect(page.locator('#wd-scan-text')).toHaveCount(0)
  await expect(page.getByText(/os-package-number-0/)).toHaveCount(0)
  await page.getByRole('button', { name: 'Sniff it' }).click()
  await expect(page.getByText('1 vulnerable')).toBeVisible()
  await expect(page.getByText('npm install @angular/core@17.3.1')).toBeVisible()
  const unconfirmed = page.getByRole('region', { name: /Unconfirmed/ })
  await expect(unconfirmed).toContainText('left-pad')
  await expect(unconfirmed).toContainText('CVE-2026-9001')
  await expect(page.getByText('3000 components not checked: 3000 deb.')).toBeVisible()
})
