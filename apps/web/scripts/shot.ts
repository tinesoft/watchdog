/**
 * Builds the app, serves it, screenshots one state, and always stops the server.
 *
 *   node scripts/shot.ts [options] <out.png>
 *
 *   --width <px>      viewport width (default 1440; 390 for mobile)
 *   --height <px>     viewport height (default 900)
 *   --click <name>    click the button or tab whose accessible name starts with <name>; repeatable, in order
 *   --type <l>=<text> type <text> into the field whose label starts with <l>, after the clicks; repeatable,
 *                     in order. Typing fires the same events a user's keys do, so suggestions open, e.g.
 *                     --click "Edit my stack" --type "Not in the list"=log4j@
 *   --wheel <px>      scroll the mouse wheel by <px> over the middle of the viewport, after the clicks
 *   --wait <ms>       pause before the shot, for entry animations (default 800)
 *   --full            capture the whole page, not just the viewport
 *   --threats <data>  serve other Threats instead of the seed: "large" (the 2,534-Threat file of the e2e
 *                     tests, @watchdog-sec/core/testing) or the path of a threats.json, e.g. seed Threats
 *                     given Discussions
 *   --storage <json>  saved state to start from, as the app keeps it in localStorage "watchdog:v1",
 *                     e.g. '{"showDiscussions":false}' or '{"seen":[]}' for a returning user
 *   --no-build        serve the existing dist/ instead of building first
 *   --root <dir>      the app folder to build and serve (default: this app); see docs/agents/design.md
 */
import { spawn, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { chromium } from 'playwright'
import { largeDataset } from '@watchdog-sec/core/testing'

const here = fileURLToPath(new URL('../', import.meta.url))
const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    width: { type: 'string', default: '1440' },
    height: { type: 'string', default: '900' },
    click: { type: 'string', multiple: true, default: [] },
    type: { type: 'string', multiple: true, default: [] },
    wheel: { type: 'string' },
    wait: { type: 'string', default: '800' },
    full: { type: 'boolean', default: false },
    'no-build': { type: 'boolean', default: false },
    threats: { type: 'string' },
    storage: { type: 'string' },
    root: { type: 'string', default: here },
  },
})
const out = positionals[0]
const threats = (() => {
  if (!o.threats) return null
  if (o.threats === 'large') return largeDataset()
  try {
    return JSON.parse(readFileSync(resolve(o.threats), 'utf8')) as unknown
  } catch (err) {
    console.error(`--threats takes "large" or a threats.json path: ${(err as Error).message}`)
    process.exit(2)
  }
})()
const storage = (() => {
  if (!o.storage) return null
  try {
    return JSON.stringify(JSON.parse(o.storage))
  } catch {
    console.error(`--storage takes JSON, not ${o.storage}`)
    process.exit(2)
  }
})()
if (!out) {
  console.error('usage: node scripts/shot.ts [options] <out.png>')
  process.exit(2)
}
const root = resolve(o.root)
// The astro binary comes from this checkout, so a worktree without its own install still builds.
const astro = resolve(here, '../../node_modules/.bin/astro')

const run = (cmd: string, args: string[]) => {
  const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit' })
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} exited ${r.status}`)
}
if (!o['no-build']) {
  run(process.execPath, ['scripts/seed.ts'])
  run(astro, ['build'])
  run(process.execPath, ['scripts/build-sw.ts'])
}

/** Matches an accessible name that starts with `name`, taken literally. */
const startsWith = (name: string) => new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))

const port = await new Promise<number>(done => {
  const s = createServer().listen(0, '127.0.0.1', () => {
    const p = (s.address() as { port: number }).port
    s.close(() => done(p))
  })
})
const { BASE } = (await import(resolve(root, 'site.config.mjs'))) as { BASE: string }
// Pinned to IPv4: preview listens on ::1 for "localhost", which Node's fetch does not try.
const url = `http://127.0.0.1:${port}${BASE.endsWith('/') ? BASE : BASE + '/'}`

const server = spawn(
  astro,
  ['preview', '--host', '127.0.0.1', '--port', String(port), '--ignore-lock'],
  {
    cwd: root,
    stdio: ['ignore', 'ignore', 'inherit'],
  },
)
const stop = () => server.kill()
process.on('SIGINT', () => {
  stop()
  process.exit(130)
})

try {
  for (let i = 0; ; i++) {
    if (i > 100) throw new Error(`preview did not answer at ${url}`)
    if (
      await fetch(url).then(
        r => r.ok,
        () => false,
      )
    )
      break
    await new Promise(r => setTimeout(r, 200))
  }
  const browser = await chromium.launch()
  try {
    const width = Number(o.width)
    const height = Number(o.height)
    const page = await browser.newPage({
      viewport: { width, height },
      colorScheme: 'dark',
      // The service worker would answer data requests itself, out of page.route's sight.
      serviceWorkers: threats ? 'block' : 'allow',
    })
    if (threats) await page.route('**/data/threats.json', r => r.fulfill({ json: threats }))
    if (storage) await page.addInitScript(s => localStorage.setItem('watchdog:v1', s), storage)
    await page.goto(url)
    for (const name of o.click) {
      const re = startsWith(name)
      const target = page
        .getByRole('button', { name: re })
        .or(page.getByRole('tab', { name: re }))
        .filter({ visible: true })
        .first()
      try {
        await target.click({ timeout: 3000 })
      } catch {
        const seen = await page
          .getByRole('button')
          .or(page.getByRole('tab'))
          .filter({ visible: true })
          .evaluateAll(els =>
            els
              // A closed drawer's buttons are "visible" off screen, where no click lands.
              .filter(el => {
                const r = el.getBoundingClientRect()
                return r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight
              })
              .map(el => (el.getAttribute('aria-label') ?? el.textContent ?? '').trim()),
          )
        throw new Error(
          `no on-screen button or tab named "${name}"; on screen: ${[...new Set(seen.filter(Boolean))].join(', ')}`,
        )
      }
    }
    for (const step of o.type) {
      const at = step.indexOf('=')
      if (at < 1) throw new Error(`--type takes <label>=<text>, not "${step}"`)
      const label = step.slice(0, at)
      const field = page.getByLabel(startsWith(label)).filter({ visible: true }).first()
      try {
        await field.click({ timeout: 3000 })
      } catch {
        throw new Error(`no on-screen field labelled "${label}"`)
      }
      await field.pressSequentially(step.slice(at + 1))
    }
    if (o.wheel) {
      await page.mouse.move(width / 2, height / 2)
      await page.mouse.wheel(0, Number(o.wheel))
    }
    await page.waitForTimeout(Number(o.wait))
    await page.screenshot({ path: resolve(out), fullPage: o.full })
    console.log(resolve(out))
  } finally {
    await browser.close()
  }
} finally {
  stop()
}
