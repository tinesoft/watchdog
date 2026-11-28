import { test } from '@playwright/test'
import { threatResult } from './results.ts'
import { show } from './view.ts'

const out = process.env.SHOTS
test.skip(!out, 'set SHOTS to a folder to write screenshots')
for (const [theme, width] of [
  ['dark', 360],
  ['light', 760],
] as const)
  test(`shot threat ${theme} ${width}`, async ({ page }) => {
    await page.setViewportSize({ width: width + 40, height: 900 })
    await show(page, 'threat', await threatResult('CVE-2021-44228'), { theme, width })
    await page.waitForTimeout(200)
    await page.locator('iframe').screenshot({ path: `${out}/threat-${theme}-${width}.png` })
  })
