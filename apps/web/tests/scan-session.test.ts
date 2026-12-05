import { describe, expect, it } from 'vitest'
import * as tools from '@watchdog-sec/core/tools'
import type { SweepData } from '@watchdog-sec/core/tools'
import { createScanSession, type ScanTools } from '../src/scripts/scan-session'

const sweep = (): SweepData => ({
  threats: [],
  reports: [],
  status: null,
  collectedAt: null,
  sample: false,
  stale: false,
  feedUrl: 'https://example.test/data/',
  now: new Date('2026-12-05'),
})

const PACKAGE_JSON = JSON.stringify({
  dependencies: { express: '4.18.2', lodash: '4.17.21' },
})

/** A file as the Scan view's drop area hands it over. */
const file = (name: string, text: string, size = text.length) => ({
  name,
  size,
  text: async () => text,
})

function setup(over: Partial<ScanTools> = {}) {
  const toasts: string[] = []
  let changes = 0
  const scan = createScanSession({
    tools: async () => ({ ...tools, ...over }),
    data: sweep,
    toast: m => toasts.push(m),
    onChange: () => changes++,
  })
  return { scan, toasts, changes: () => changes }
}

/** A session whose package.json Scan has run. */
async function scanned(over: Partial<ScanTools> = {}) {
  const s = setup(over)
  await s.scan.readFile(file('package.json', PACKAGE_JSON))
  await s.scan.run()
  return s
}

describe('a Scan', () => {
  it('asks for a file before running', async () => {
    const { scan, toasts } = setup()
    await scan.run()
    expect(toasts).toEqual(['Drop a file or paste its contents first'])
    expect(scan.outcome).toBeNull()
  })

  it('checks the dropped file against the feed, and offers its packages to the Stack', async () => {
    const { scan } = await scanned()
    expect(scan.outcome).toMatchObject({
      deps: 2,
      osv: null,
      note: 'Checked against 0 threats in today’s feed.',
    })
    expect(scan.outcome!.offer!.file).toBe('package.json')
  })

  it('says so when the text holds no dependencies', async () => {
    const { scan } = setup()
    scan.type('hello')
    await scan.run()
    expect(scan.outcome).toMatchObject({ deps: 0, offer: null })
    expect(scan.outcome!.note).toMatch(/^No dependencies found/)
  })

  it('names pasted text by its format, as the file has no name', async () => {
    const { scan } = setup()
    scan.type(PACKAGE_JSON)
    await scan.run()
    expect(scan.file).toBe('')
    expect(scan.outcome!.offer!.file).toBe('package.json')
    scan.type(
      '{"bomFormat":"CycloneDX","specVersion":"1.5","components":[{"type":"library","name":"a","version":"1.0.0","purl":"pkg:npm/a@1.0.0"}]}',
    )
    await scan.run()
    expect(scan.outcome!.offer!.file).toBe('your CycloneDX SBOM')
  })

  it('tells the user when the Scan could not load', async () => {
    const { scan, toasts } = setup()
    const broken = createScanSession({
      tools: () => Promise.reject(new Error('offline')),
      data: sweep,
      toast: m => toasts.push(m),
      onChange: () => {},
    })
    broken.type(PACKAGE_JSON)
    await broken.run()
    expect(toasts).toEqual(['The Scan could not load. Reload the page and try again'])
    expect(broken.outcome).toBeNull()
    expect(scan.outcome).toBeNull()
  })
})

describe('the OSV.dev opt-in', () => {
  it('asks OSV.dev only when ticked, and is busy meanwhile', async () => {
    let asked = 0
    let busyWhileAsking = false
    const s = setup({
      askOsvAbout: async () => {
        asked++
        busyWhileAsking = s.scan.busy
        return { osv: [] }
      },
    })
    await s.scan.readFile(file('package.json', PACKAGE_JSON))
    await s.scan.run()
    expect(asked).toBe(0)

    s.scan.setOsv(true)
    await s.scan.run()
    expect(asked).toBe(1)
    expect(busyWhileAsking).toBe(true)
    expect(s.scan.busy).toBe(false)
    expect(s.scan.outcome).toMatchObject({
      osv: [],
      note: 'Checked against 0 threats in today’s feed and OSV.dev.',
    })
  })

  it('falls back to the feed alone when OSV.dev cannot be reached', async () => {
    const s = setup({ askOsvAbout: async () => ({ osv: [], osvError: 'offline' }) })
    s.scan.setOsv(true)
    await s.scan.readFile(file('package.json', PACKAGE_JSON))
    await s.scan.run()
    expect(s.scan.outcome).toMatchObject({
      osv: null,
      note: 'OSV.dev could not be reached, so this is today’s feed only.',
    })
  })
})

describe('a Scan still waiting on OSV.dev', () => {
  /** A session whose OSV.dev answer waits until `answer()`. */
  async function waiting() {
    let answer = () => {}
    const s = setup({
      askOsvAbout: () => new Promise(resolve => (answer = () => resolve({ osv: [] }))),
    })
    s.scan.setOsv(true)
    await s.scan.readFile(file('package.json', PACKAGE_JSON))
    const running = s.scan.run()
    await Promise.resolve()
    return { ...s, running, answer: () => answer() }
  }

  it('is forgotten when a new file arrives, and its answer draws nothing', async () => {
    const { scan, running, answer } = await waiting()
    await scan.readFile(file('other.json', '{}'))
    answer()
    await running
    expect(scan.outcome).toBeNull()
    expect(scan.busy).toBe(false)
  })

  it('is forgotten on Clear', async () => {
    const { scan, running, answer } = await waiting()
    scan.clear()
    answer()
    await running
    expect(scan.outcome).toBeNull()
    expect(scan.busy).toBe(false)
  })
})

describe('the Scan view’s file', () => {
  it('refuses a file too large to scan', async () => {
    const { scan, toasts } = setup()
    await scan.readFile(file('huge.json', '{}', 50_000_001))
    expect(toasts).toEqual(['That file is too large to scan'])
    expect(scan.file).toBe('')
  })

  it('holds a large file out of the paste box, with its component count', async () => {
    const { scan } = setup()
    await scan.readFile(file('package.json', PACKAGE_JSON, 300_000))
    expect(scan.held).toBe(2)
    expect(scan.text).toBe(PACKAGE_JSON)
  })

  it('replaces the last one, whose Scan and checklist it forgets', async () => {
    const { scan } = await scanned()
    scan.toggleOffer()
    await scan.readFile(file('other.json', '{}'))
    expect(scan.file).toBe('other.json')
    expect(scan.outcome).toBeNull()
    expect(scan.offer.open).toBe(false)
  })

  it('goes on Clear, with its Scan', async () => {
    const { scan } = await scanned()
    scan.clear()
    expect([scan.text, scan.file, scan.held, scan.outcome]).toEqual(['', '', null, null])
  })

  it('loses its name, not its Scan, once the paste box is typed in', async () => {
    const { scan, changes } = await scanned()
    const before = changes()
    scan.type(`${PACKAGE_JSON} `)
    expect(scan.file).toBe('')
    expect(scan.outcome).not.toBeNull()
    expect(changes()).toBe(before)
  })
})

describe('the checklist behind "Add to my stack"', () => {
  it('shows rows only while open', async () => {
    const { scan } = await scanned()
    expect(scan.offerRows([])).toBeNull()
    scan.toggleOffer()
    expect(scan.offerRows([])!.map(r => r.entry)).toEqual(['express@4.18.2', 'lodash@4.17.21'])
    scan.toggleOffer()
    expect(scan.offerRows([])).toBeNull()
  })

  it('adds the ticked rows to the Stack, and closes', async () => {
    const { scan } = await scanned()
    scan.toggleOffer()
    scan.tick('lodash@4.17.21')
    expect(scan.add(['react'])).toEqual({ stack: ['react', 'express@4.18.2'], added: 1 })
    expect(scan.offer.open).toBe(false)
  })

  it('adds nothing when nothing is ticked, and stays open', async () => {
    const { scan } = await scanned()
    scan.toggleOffer()
    scan.select(false, [])
    expect(scan.add([])).toBeNull()
    expect(scan.offer.open).toBe(true)
  })

  it('forgets its filter and ticks when closed', async () => {
    const { scan } = await scanned()
    scan.toggleOffer()
    scan.filterOffer('lod')
    scan.tick('lodash@4.17.21')
    scan.toggleMore()
    scan.closeOffer()
    scan.toggleOffer()
    expect(scan.offer).toMatchObject({ open: true, q: '', expanded: false })
    expect(scan.offer.flipped.size).toBe(0)
  })

  it('selects only the rows the filter keeps', async () => {
    const { scan } = await scanned()
    scan.toggleOffer()
    scan.select(false, [])
    scan.filterOffer('lod')
    scan.select(true, [])
    scan.filterOffer('')
    expect(scan.add([])).toEqual({ stack: ['lodash@4.17.21'], added: 1 })
  })

  it('closes on a new Scan', async () => {
    const { scan } = await scanned()
    scan.toggleOffer()
    await scan.run()
    expect(scan.offer.open).toBe(false)
  })
})
