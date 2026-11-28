import { expect, test } from '@playwright/test'
import type { Threat } from '@watchdog-sec/core'
import { seedThreats as seed } from '@watchdog-sec/core/testing'

const nuget: Threat = {
  ...seed.items[0]!,
  id: 'CVE-2024-21907',
  title: 'Newtonsoft.Json stack overflow on deeply nested input',
  product: 'NuGet · Newtonsoft.Json',
  eco: 'NuGet',
  pkg: 'Newtonsoft.Json',
  affected: '< 13.0.1',
  fixed: '13.0.1',
}

test('a pasted packages.lock.json gives a NuGet finding with a dotnet command', async ({
  page,
}) => {
  await page.route('**/data/threats.json', route =>
    route.fulfill({ json: { ...seed, items: [...seed.items, nuget] } }),
  )
  await page.goto('./')
  await page.getByRole('button', { name: 'Scan dependencies' }).click()
  await expect(page.getByText('packages.lock.json · *.csproj')).toBeVisible()
  await page.locator('#wd-scan-text').fill(
    JSON.stringify({
      version: 1,
      dependencies: {
        'net8.0': {
          'Newtonsoft.Json': { type: 'Direct', requested: '[12.0.3, )', resolved: '12.0.3' },
        },
      },
    }),
  )
  await page.getByRole('button', { name: 'Sniff it' }).click()
  await expect(page.getByText('1 vulnerable')).toBeVisible()
  await expect(page.getByText('dotnet add package Newtonsoft.Json --version 13.0.1')).toBeVisible()
})
