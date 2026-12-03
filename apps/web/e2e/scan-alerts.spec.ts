import { expect, test } from '@playwright/test'
import { returningUser } from './returning'

const SAMPLE = JSON.stringify({
  dependencies: {
    next: '14.1.0',
    'follow-redirects': '1.15.5',
    '@modelcontextprotocol/inspector': '0.13.0',
    'left-pad': '1.3.0',
  },
})

test.beforeEach(async ({ page }) => {
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'Inbox' })).toBeVisible()
  await page.getByRole('button', { name: 'Scan dependencies' }).click()
})

test('scan finds the design example and offers upgrade commands', async ({ page }) => {
  await page.locator('#wd-scan-text').fill(SAMPLE)
  await page.getByRole('button', { name: 'Sniff it' }).click()
  await expect(page.getByText('4 deps scanned')).toBeVisible()
  await expect(page.getByText('3 vulnerable')).toBeVisible()
  await expect(page.getByText('2 critical')).toBeVisible()
  await expect(page.getByText('npm install next@14.2.25')).toBeVisible()
})

test('scan reads a dropped or chosen file by name', async ({ page }) => {
  await page.locator('#wd-scan-file').setInputFiles({
    name: 'requirements.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('left-pad==1.0.0\n'),
  })
  await page.getByRole('button', { name: 'Sniff it' }).click()
  await expect(page.getByText('1 deps scanned')).toBeVisible()
  await expect(page.getByText('Clean.')).toBeVisible()
})

test('text no Scan format understands says no dependencies were found', async ({ page }) => {
  await page.locator('#wd-scan-text').fill('just some notes, not a lockfile')
  await page.getByRole('button', { name: 'Sniff it' }).click()
  await expect(
    page.getByText('No dependencies found. Is this one of the supported files?'),
  ).toBeVisible()
  await expect(page.getByText('0 deps scanned')).toBeVisible()
})

test('OSV.dev results leave out what the feed already flagged', async ({ page }) => {
  let body = ''
  await page.route('https://api.osv.dev/**', route => {
    body = route.request().postData() ?? ''
    const n = (JSON.parse(body) as { queries: unknown[] }).queries.length
    return route.fulfill({
      json: {
        results: Array.from({ length: n }, (_, i) => ({ vulns: [{ id: `GHSA-osv-${i}` }] })),
      },
    })
  })
  await page.locator('#wd-scan-text').fill(SAMPLE)
  await page.getByLabel('Check with OSV.dev').check()
  await page.getByRole('button', { name: 'Sniff it' }).click()
  await expect(page.getByText('via OSV.dev')).toHaveCount(1)
  await expect(page.getByText('4 vulnerable')).toBeVisible()
  await expect(page.getByText('Checked against')).toContainText('and OSV.dev')
})

test('OSV is off by default and sends only package data when ticked', async ({ page }) => {
  let body = ''
  let calls = 0
  await page.route('https://api.osv.dev/**', route => {
    calls++
    body = route.request().postData() ?? ''
    return route.fulfill({ json: { results: [{ vulns: [{ id: 'GHSA-xxxx-yyyy' }] }] } })
  })
  await page.locator('#wd-scan-text').fill('{"dependencies":{"left-pad":"1.3.0"}}')
  await page.getByRole('button', { name: 'Sniff it' }).click()
  await expect(page.getByText('Clean.')).toBeVisible()
  expect(calls).toBe(0)
  await page.getByLabel('Check with OSV.dev').check()
  await page.getByRole('button', { name: 'Sniff it' }).click()
  await expect(page.getByText('GHSA-xxxx-yyyy')).toBeVisible()
  expect(JSON.parse(body)).toEqual({
    queries: [{ package: { name: 'left-pad', ecosystem: 'npm' }, version: '1.3.0' }],
  })
})

test('a failing OSV call falls back to the local result', async ({ page }) => {
  await page.route('https://api.osv.dev/**', route => route.abort())
  await page.locator('#wd-scan-text').fill(SAMPLE)
  await page.getByLabel('Check with OSV.dev').check()
  await page.getByRole('button', { name: 'Sniff it' }).click()
  await expect(page.getByText('OSV.dev could not be reached')).toBeVisible()
  await expect(page.getByText('3 vulnerable')).toBeVisible()
})

test('browser alerts notify once per new threat in the stack', async ({ page, context }) => {
  await context.grantPermissions(['notifications'])
  await page.addInitScript(() => {
    const calls: string[] = []
    ;(window as unknown as { __notes: string[] }).__notes = calls
    class FakeNotification {
      static permission = 'granted'
      static requestPermission = async () => 'granted'
      onclick: (() => void) | null = null
      constructor(title: string, opts?: { body?: string }) {
        calls.push(`${title} | ${opts?.body ?? ''}`)
      }
    }
    ;(window as unknown as { Notification: unknown }).Notification = FakeNotification
  })
  await returningUser(page)
  await page.goto('./')
  await page.getByRole('button', { name: /^Edit my stack/ }).click()
  await page.getByRole('button', { name: /Log4j/ }).click()
  await page.getByRole('button', { name: 'Alerts' }).click()
  await page.getByRole('switch', { name: /Browser alerts/ }).click()
  const notes = () => page.evaluate(() => (window as unknown as { __notes: string[] }).__notes)
  await expect.poll(notes).toHaveLength(1)
  expect((await notes())[0]).toContain('1 new threat in your stack')
  expect((await notes())[0]).toContain('CVE-2021-44228')
  await page.getByRole('button', { name: 'Close alerts' }).click()
  await page.getByRole('button', { name: /^Edit my stack/ }).click()
  await page.getByRole('button', { name: /Next.js/ }).click()
  await page.getByRole('button', { name: 'Alerts' }).click()
  await page.getByRole('button', { name: 'Anything in my stack' }).click()
  await expect.poll(notes).toHaveLength(2)
  expect((await notes())[1]).toContain('CVE-2025-29927')
  expect((await notes())[1]).not.toContain('CVE-2021-44228')
})

test('a pom.xml finding gets the mvn command, and its Threat shows the Maven and Gradle lines', async ({
  page,
}) => {
  await page
    .locator('#wd-scan-text')
    .fill(
      '<project><dependencies><dependency><groupId>org.apache.logging.log4j</groupId><artifactId>log4j-core</artifactId><version>2.14.1</version></dependency></dependencies></project>',
    )
  await page.getByRole('button', { name: 'Sniff it' }).click()
  const mvn =
    'mvn versions:use-dep-version -Dincludes=org.apache.logging.log4j:log4j-core -DdepVersion=2.17.1 -DforceVersion=true'
  await expect(page.getByText(mvn)).toBeVisible()
  await page.getByRole('button', { name: 'CVE-2021-44228' }).click()
  const pane = page.getByRole('complementary', { name: 'Threat details' })
  await expect(pane.getByText('Gradle: update the version in build.gradle')).toBeVisible()
  await expect(
    pane.getByText('implementation("org.apache.logging.log4j:log4j-core:2.17.1")'),
  ).toBeVisible()
  await expect(pane.getByText(mvn)).toBeVisible()
})
