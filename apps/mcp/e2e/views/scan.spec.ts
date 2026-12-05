import { expect, test } from '@playwright/test'
import { scanResult, threatResult } from './results.ts'
import { expectCalls, expectNoOverflow, show, stub, THEMES, WIDTHS } from './view.ts'

for (const theme of THEMES)
  for (const width of WIDTHS)
    test(`the fix plan fits ${width}px in ${theme}`, async ({ page }) => {
      const view = await show(page, 'scan', await scanResult({ osv: 'hits' }), { theme, width })
      await expect(view.locator('body')).toHaveClass(`wd-${theme}`)
      await expect(view.locator('ol.plan > li')).toHaveCount(5)
      await expectNoOverflow(page)
    })

test('steps come in Risk order, Exploited first and drawn hot', async ({ page }) => {
  const view = await show(page, 'scan', await scanResult())
  await expect(view.getByText('5 upgrades fix 5 Threats, 1 Exploited')).toBeVisible()
  await expect(view.getByText('In Risk order. Do number 1 first.')).toBeVisible()
  await expect(view.locator('ol.plan .what')).toHaveText([
    'org.apache.logging.log4j:log4j-core 2.14.1 → 2.17.1',
    // An Exploit likelihood of at least 10% ranks next above higher CVSS.
    'next 14.1.0 → 14.2.25',
    'stdlib 1.22.3 → 1.22.4',
    '@modelcontextprotocol/inspector 0.13.0 → 0.14.1',
    'follow-redirects 1.15.5 → 1.15.6',
  ])
  await expect(view.locator('ol.plan > li').first()).toHaveClass('hot')
  await expect(view.locator('ol.plan > li.hot')).toHaveCount(1)
  await expect(view.getByText('in services/api/pom.xml')).toBeVisible()
})

test('Copy all npm commands copies every npm command, one per line', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const view = await show(page, 'scan', await scanResult())
  await view.getByRole('button', { name: 'Copy all npm commands (3)' }).click()
  await expect(view.getByRole('button', { name: 'Copied' })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    [
      'npm install next@14.2.25',
      'npm install @modelcontextprotocol/inspector@0.14.1',
      'npm install follow-redirects@1.15.6',
    ].join('\n'),
  )
  await expect(view.getByRole('button', { name: /^Copy all Maven/ })).toHaveCount(0)
})

test('lists the files scanned and skipped, and what only OSV.dev knows', async ({ page }) => {
  const view = await show(
    page,
    'scan',
    await scanResult({
      osv: 'hits',
      contents: [...(await import('./results.ts')).REPO, { fileName: 'broken.json', text: 'nope' }],
    }),
  )
  await expect(view.locator('.files')).toHaveText(
    'Scanned package-lock.json (4) · services/api/pom.xml (1) · tools/go.mod (1). Skipped broken.json.',
  )
  const osv = view.getByRole('region', { name: 'OSV.dev' })
  await expect(osv).toContainText("Also known to OSV.dev, not in watchdog's feed")
  await expect(osv.getByRole('link', { name: 'GHSA-wf5p-g6vw-rhxx' })).toBeVisible()
  await expect(view.getByText(/^watchdog feed · Sweep \d+ (min|h|d) ago/)).toBeVisible()
})

test('says Clean when nothing matches', async ({ page }) => {
  const view = await show(
    page,
    'scan',
    await scanResult({
      contents: [{ fileName: 'package.json', text: '{"dependencies":{"left-pad":"1.3.0"}}' }],
    }),
  )
  await expect(view.getByText('Clean.')).toBeVisible()
  await expect(view.locator('ol.plan')).toHaveCount(0)
})

test('shows the stale, overdue and OSV-failed states', async ({ page }) => {
  const stale = await show(page, 'scan', await scanResult({ edge: 'stale' }))
  await expect(stale.getByText(/couldn't refresh it/)).toBeVisible()
  const overdue = await show(page, 'scan', await scanResult({ edge: 'overdue' }))
  await expect(overdue.getByText(/watchdog's collection may be failing/)).toBeVisible()
  const failed = await show(page, 'scan', await scanResult({ osv: 'fail' }))
  await expect(failed.getByText(/The OSV.dev check failed \(OSV.dev answered 503\)/)).toBeVisible()
  await expect(failed.locator('ol.plan > li')).toHaveCount(5)
})

type Step = { cmd: string; target: string; threats: { id: string; exploited: boolean }[] }

test('the header counts each Exploited Threat once, not the upgrades that fix them', async ({
  page,
}) => {
  const r = await scanResult()
  const s = r.structuredContent as { findings: Step[] }
  const hot = s.findings[0]!.threats[0]!
  // One upgrade fixes three Exploited Threats; a second upgrade fixes one of the same three.
  s.findings[0]!.threats.push({ ...hot, id: 'CVE-2021-45046' }, { ...hot, id: 'CVE-2021-45105' })
  s.findings[1]!.threats.push({ ...hot })
  const view = await show(page, 'scan', r)
  await expect(view.getByText('5 upgrades fix 7 Threats, 3 Exploited')).toBeVisible()
  await expect(view.locator('ol.plan > li.hot')).toHaveCount(2)
})

test('a step with no fixed version opens its Threat in place, to its Advisories', async ({
  page,
}) => {
  const r = await scanResult()
  const s = r.structuredContent as { findings: Step[] }
  s.findings[3] = { ...s.findings[3]!, cmd: '', target: '' }
  const id = s.findings[3].threats[0]!.id
  const view = await show(page, 'scan', r)
  await stub(page, { [id]: await threatResult(id) })
  await expect(view.getByText('No fixed version known:')).toBeVisible()
  await expect(view.locator('ol.plan .cmd')).toHaveCount(4)
  await view.getByRole('button', { name: 'check its Advisories' }).click()
  await expect(view.getByText(/^Sources \(\d+\)$/)).toBeVisible()
  await expectCalls(page, [{ name: 'get_threat', arguments: { id } }])
  await view.getByRole('button', { name: '← Back to Scan results' }).click()
  await expect(view.getByRole('button', { name: 'check its Advisories' })).toBeFocused()
})

test('a CVE chip opens the Threat in place, and Back returns to the plan where it was', async ({
  page,
}) => {
  const view = await show(page, 'scan', await scanResult({ osv: 'hits' }), { height: 320 })
  await stub(page, { 'CVE-2024-28849': await threatResult('CVE-2024-28849') })
  const frame = page.frames().find(f => f !== page.mainFrame())!
  const chip = view.getByRole('button', { name: /^CVE-2024-28849/ })
  await chip.scrollIntoViewIfNeeded()
  const before = await frame.evaluate(() => document.scrollingElement!.scrollTop)
  expect(before).toBeGreaterThan(0)
  await chip.click()
  await expect(view.getByRole('heading')).toHaveText(/follow-redirects/)
  await expectCalls(page, [{ name: 'get_threat', arguments: { id: 'CVE-2024-28849' } }])
  await view.getByRole('button', { name: '← Back to Scan results' }).click()
  await expect(view.locator('ol.plan')).toBeVisible()
  expect(await frame.evaluate(() => document.scrollingElement!.scrollTop)).toBe(before)
  await expect(view.getByRole('button', { name: /^CVE-2024-28849/ })).toBeFocused()
})

test('a Gradle step says to update build.gradle', async ({ page }) => {
  const view = await show(
    page,
    'scan',
    await scanResult({
      contents: [
        {
          fileName: 'gradle.lockfile',
          text: 'org.apache.logging.log4j:log4j-core:2.14.1=runtimeClasspath\n',
        },
      ],
    }),
  )
  await expect(view.locator('.cmd code')).toHaveText(
    'implementation("org.apache.logging.log4j:log4j-core:2.17.1")',
  )
  await expect(view.getByText('Update the version in build.gradle.')).toBeVisible()
})
