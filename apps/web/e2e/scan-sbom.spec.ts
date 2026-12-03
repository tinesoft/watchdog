import { expect, test } from '@playwright/test'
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
