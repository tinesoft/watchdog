import type { OfferRow } from '@watchdog-sec/core'
import type { SweepData } from '@watchdog-sec/core/tools'
import {
  closedOffer,
  isTicked,
  selectOffer,
  type OfferInput,
  type OfferView,
  type ScanOffer,
  type ScanOutcome,
} from './state'

export type ScanTools = typeof import('@watchdog-sec/core/tools')

/** What the Scan view draws: the file, the run, its outcome and the checklist. */
export interface ScanView {
  /** The file's text, dropped or pasted. */
  readonly text: string
  /** The dropped file's name; '' once the paste box is typed in. */
  readonly file: string
  /**
   * The component count of a dropped file too large for the paste box: its text stays in `text`
   * but is never drawn. Null when the paste box shows the text.
   */
  readonly held: number | null
  /** Whether "Check with OSV.dev" is ticked. */
  readonly osv: boolean
  /** OSV.dev is being asked. */
  readonly busy: boolean
  readonly outcome: ScanOutcome | null
  /** The checklist behind "Add to my stack". */
  readonly offer: OfferView
  /** The checklist's rows against `stack` while it is open; else null. */
  offerRows(stack: string[]): OfferRow[] | null
}

/** One Scan, from the file the user drops to the packages they add to the Stack. */
export interface ScanSession extends ScanView {
  /** The paste box was typed in: the file loses its name. Not drawn, so the box keeps its focus. */
  type(text: string): void
  /** Takes a dropped or chosen file in place of the last one, whose Scan it forgets. */
  readFile(file: Pick<File, 'name' | 'size' | 'text'>): Promise<void>
  /** Clear file: back to an empty paste box. */
  clear(): void
  setOsv(on: boolean): void
  /**
   * Scans the file with the shared Scan, then, when ticked, asks OSV.dev: the page's own request
   * (ADR 0001). The Scan is loaded on first use, so other visitors never download it.
   */
  run(): Promise<void>
  /** Opens the checklist afresh, or closes it. */
  toggleOffer(): void
  /** The checklist closes, and forgets its ticks. */
  closeOffer(): void
  filterOffer(q: string): void
  /** Expands or collapses the "Pulled in by them" group. */
  toggleMore(): void
  /** Flips a row's tick. */
  tick(entry: string): void
  /** Select all or Select none, of the rows the filter keeps. */
  select(all: boolean, stack: string[]): void
  /**
   * `stack` with the ticked rows added: out go the entries the ticked "replaces" rows replace, in go
   * the ticked entries. The checklist closes. Null, and it stays open, when nothing is ticked.
   * Not drawn: the caller saves the returned Stack, which draws.
   */
  add(stack: string[]): { stack: string[]; added: number } | null
}

export interface ScanSessionDeps {
  /** Loads the shared Scan. */
  tools: () => Promise<ScanTools>
  /** The Sweep data a Scan checks against. */
  data: () => SweepData
  toast: (msg: string) => void
  /** Draws the session after a change. */
  onChange: () => void
}

/** The largest file the Scan view reads. */
const MAX_SCAN_FILE = 50_000_000
/** A dropped file over this is kept out of the paste box, which would freeze the tab drawing it. */
const HOLD_SCAN_FILE = 200_000

const NOT_LOADED = 'The Scan could not load. Reload the page and try again'

export function createScanSession({ tools, data, toast, onChange }: ScanSessionDeps): ScanSession {
  let text = ''
  let file = ''
  let held: number | null = null
  let osv = false
  let busy = false
  let outcome: ScanOutcome | null = null
  let offer = closedOffer()
  /** Which Scan is on show: forgetting one moves it on, so an OSV.dev answer for it draws nothing. */
  let scanNo = 0

  async function load(): Promise<ScanTools | null> {
    try {
      return await tools()
    } catch (err) {
      console.warn('watchdog: could not load the Scan', err)
      toast(NOT_LOADED)
      return null
    }
  }

  /**
   * The last Scan's results go, along with any OSV.dev answer still on its way, and its checklist
   * closes and forgets its ticks.
   */
  function forget(): void {
    scanNo++
    busy = false
    outcome = null
    offer = closedOffer()
  }

  function setFile(t: string, name: string, h: number | null): void {
    text = t
    file = name
    held = h
    forget()
    onChange()
  }

  /**
   * What a Scan of `contents` offers the Stack. The files are read again only when the checklist
   * first opens, against the Threats the Scan used.
   */
  function scanOffer(
    core: ScanTools,
    contents: { fileName?: string; text: string }[],
    threats: SweepData['threats'],
    format: string,
  ): ScanOffer {
    let input: OfferInput | null = null
    let rows: { stack: string[]; rows: OfferRow[] } | null = null
    const fileLabel = format.startsWith('*')
      ? `your ${format.slice(1)} file`
      : /^(CycloneDX|SPDX)$/.test(format)
        ? `your ${format} SBOM`
        : format || 'your file'
    const readInput = () => (input ??= core.offerOfFiles(core.readContents(contents).read, threats))
    return {
      file: file || fileLabel,
      input: readInput,
      rows(stack) {
        if (rows?.stack !== stack)
          rows = { stack, rows: core.stackOffer({ ...readInput(), stack }) }
        return rows.rows
      },
      add: (stack, ticked) => core.addOfferToStack(stack, ticked).stack,
    }
  }

  function offerRows(stack: string[]): OfferRow[] | null {
    return offer.open && outcome?.offer ? outcome.offer.rows(stack) : null
  }

  function closeOffer(): void {
    offer = closedOffer()
    onChange()
  }

  return {
    get text() {
      return text
    },
    get file() {
      return file
    },
    get held() {
      return held
    },
    get osv() {
      return osv
    },
    get busy() {
      return busy
    },
    get outcome() {
      return outcome
    },
    get offer() {
      return offer
    },
    offerRows,
    type(t) {
      text = t
      file = ''
    },
    async readFile(f) {
      if (f.size > MAX_SCAN_FILE) {
        toast('That file is too large to scan')
        return
      }
      const t = await f.text()
      let h: number | null = null
      if (f.size > HOLD_SCAN_FILE) {
        const core = await load()
        if (!core) return
        h = core.componentCount(core.readContents([{ fileName: f.name, text: t }]).read)
      }
      setFile(t, f.name, h)
    },
    clear() {
      setFile('', '', null)
    },
    setOsv(on) {
      osv = on
      onChange()
    },
    async run() {
      if (!text.trim()) {
        toast('Drop a file or paste its contents first')
        return
      }
      const core = await load()
      if (!core) return
      const sweep = data()
      const contents = [{ ...(file ? { fileName: file } : {}), text }]
      const r = core.dispatch('scan_dependencies', { contents }, sweep)
      forget()
      const thisScan = scanNo
      const none = () => {
        outcome = {
          offer: null,
          deps: 0,
          findings: [],
          unconfirmed: [],
          unconfirmedTotal: 0,
          osv: null,
          note: 'No dependencies found. Is this one of the supported files?',
          notChecked: '',
        }
        onChange()
      }
      if ('error' in r) return none()
      const s = r.structured
      const deps = s.files.reduce((n, f) => n + f.deps, 0)
      const notChecked = core.notCheckedLine(s.notChecked.map(f => f.reasons))
      if (!deps && !notChecked) return none()
      const threats = sweep.threats
      outcome = {
        offer: deps ? scanOffer(core, contents, threats, s.files[0]?.format ?? '') : null,
        deps,
        findings: s.findings,
        unconfirmed: s.unconfirmed,
        unconfirmedTotal: s.unconfirmedTotal,
        osv: null,
        note: `Checked against ${threats.length} threats in today’s feed.`,
        notChecked,
      }
      if (osv) {
        busy = true
        onChange()
        const asked = await core.askOsvAbout(contents, threats)
        if (thisScan !== scanNo) return
        outcome = asked.osvError
          ? { ...outcome, note: 'OSV.dev could not be reached, so this is today’s feed only.' }
          : {
              ...outcome,
              osv: asked.osv,
              note: `Checked against ${threats.length} threats in today’s feed and OSV.dev.`,
            }
        busy = false
      }
      onChange()
    },
    toggleOffer() {
      if (offer.open) closeOffer()
      else {
        offer = { ...closedOffer(), open: true }
        onChange()
      }
    },
    closeOffer,
    filterOffer(q) {
      offer = { ...offer, q }
      onChange()
    },
    toggleMore() {
      offer = { ...offer, expanded: !offer.expanded }
      onChange()
    },
    tick(entry) {
      const flipped = new Set(offer.flipped)
      if (!flipped.delete(entry)) flipped.add(entry)
      offer = { ...offer, flipped }
      onChange()
    },
    select(all, stack) {
      offer = selectOffer(offerRows(stack) ?? [], offer, all)
      onChange()
    },
    add(stack) {
      const current = outcome?.offer
      const ticked = offerRows(stack)?.filter(r => isTicked(r, offer)) ?? []
      if (!current || !ticked.length) return null
      offer = closedOffer()
      return { stack: current.add(stack, ticked), added: ticked.length }
    },
  }
}
