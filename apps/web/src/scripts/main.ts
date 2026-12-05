import pkg from '../../package.json'
import { issueUrl, toCsv, toMarkdown } from '../lib/export'
import { debounce } from '../lib/debounce'
import { ALARM_COLOR, faviconDataUri } from '../lib/favicon'
import {
  pendingAlerts,
  type Dataset,
  type FieldReport,
  type OfferRow,
  type SweepStatus,
  type Threat,
  type TriageStatus,
  addStackEntry,
  entryName,
  removeStackEntry,
  splitStackEntry,
  stackEntry,
  withNote,
  withStack,
  withTriage,
} from '@watchdog-sec/core'
import type { SweepData, UserContext } from '@watchdog-sec/core/tools'
import { registerServiceWorker } from './pwa'
import {
  acMatches,
  inboxOf as inbox,
  isListView,
  MCP_README_URL,
  SETTINGS_TABS,
  shell,
  stackHot,
  sweepText,
  type Ctx,
} from './templates'
import {
  defaults,
  filtered,
  inView,
  KEY,
  labelList,
  load,
  clearedSeen,
  closedOffer,
  firstSeen,
  isTicked,
  selectOffer,
  migrateSeen,
  PAGE,
  readExport,
  rowsCache,
  writeExport,
  save,
  alertList,
  type AlertLevel,
  type Data,
  type Ephemeral,
  type OfferInput,
  type Persisted,
  type ScanOffer,
  type SettingsTab,
  type Theme,
  type View,
} from './state'

const root = document.getElementById('app')!
const toastEl = document.getElementById('wd-toast')!
const undoEl = document.getElementById('wd-undo')!
const base = import.meta.env.BASE_URL

/** No saved state: the first Threats to arrive start the Inbox (see `firstSeen`). */
let firstVisit = !localStorage.getItem(KEY)
let p: Persisted = load(localStorage)
const e: Ephemeral = {
  view: 'inbox',
  sel: null,
  cat: 'all',
  exp: false,
  clearedOnly: false,
  q: '',
  lab: 'all',
  acQuery: '',
  acIndex: 0,
  acErr: '',
  versionEdit: null,
  versionDraft: '',
  versionError: '',
  labelDraft: '',
  alertsOpen: false,
  settingsOpen: false,
  settingsTab: 'appearance',
  mobileNav: false,
  offline: false,
  scanText: '',
  scanFile: '',
  scanHeld: null,
  scanOsv: false,
  scanBusy: false,
  scan: null,
  offer: closedOffer(),
  limit: PAGE,
  copiedId: null,
}
const data: Data = { threats: null, reports: null, status: null }

const systemTheme = (): Theme =>
  matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
const theme = (): Theme => p.theme ?? systemTheme()

const rows = rowsCache()
const noThreats: Threat[] = []

function ctx(): Ctx {
  return {
    p,
    e,
    data,
    rows: rows(data.threats?.items ?? noThreats, p),
    offer: e.offer.open && e.scan?.offer ? e.scan.offer.rows(p.stack) : null,
    now: new Date(),
    theme: theme(),
    version: pkg.version,
    webMcp: 'modelContext' in document,
  }
}

const faviconEl = document.getElementById('wd-favicon') as HTMLLinkElement | null
const calmFavicon = faviconEl?.getAttribute('href') ?? ''

/** The tab icon takes the dog's alarm colour, and a dot, while a new exploited threat matches the stack. */
function setFavicon(count: number, theme: Theme): void {
  if (!faviconEl) return
  const href = count > 0 ? faviconDataUri(ALARM_COLOR[theme], true) : calmFavicon
  if (faviconEl.getAttribute('href') !== href) faviconEl.setAttribute('href', href)
}

/** Keeps the "next in" countdown moving without re-rendering the page. */
setInterval(() => {
  const el = document.getElementById('wd-sweep')
  if (el) el.innerHTML = sweepText(ctx())
  const drawer = document.querySelector('.wd-sweep-text')
  if (drawer) drawer.innerHTML = sweepText(ctx())
}, 30_000)

/** Search keystrokes render once typing pauses; any other render supersedes the pending one. */
const searchRender = debounce(() => render(), 150)

/** A Threat list draws PAGE rows again whenever what it lists changes. */
let listKey = ''

/** Rebuilds the whole shell with innerHTML: hold no element reference across a render. */
function render(): void {
  searchRender.cancel()
  settleUndo()
  const key = [e.view, e.cat, e.exp, e.clearedOnly, e.q].join('\0')
  const listChanged = key !== listKey
  if (listChanged) {
    listKey = key
    e.limit = PAGE
  }
  const active = document.activeElement as HTMLInputElement | null
  const id = active?.id
  const caret =
    id && 'selectionStart' in active! ? [active!.selectionStart, active!.selectionEnd] : null
  // Inner scrollers (large screens) are rebuilt on every render; keep each one where it was.
  const scrolls = new Map(
    [...root.querySelectorAll<HTMLElement>('[data-scroll]')].map(el => [
      el.dataset.scroll,
      el.scrollTop,
    ]),
  )
  const c = ctx()
  // An entrance animation plays when its element first appears, as on a React mount. innerHTML makes
  // every element new, so one that was already on screen would replay it and the page would flicker.
  // A changed list is new, so its rows rise in again.
  const entered = new Set(
    [...root.querySelectorAll<HTMLElement>('[data-enter]')]
      .map(el => el.dataset.enter!)
      .filter(k => !(listChanged && k.startsWith('row:'))),
  )
  root.innerHTML = shell(c)
  for (const el of root.querySelectorAll<HTMLElement>('[data-enter]')) {
    if (entered.has(el.dataset.enter!)) el.classList.add('entered')
  }
  for (const el of root.querySelectorAll<HTMLElement>('[data-scroll]')) {
    const top = scrolls.get(el.dataset.scroll)
    if (top) el.scrollTop = top
  }
  setFavicon(stackHot(c.rows), c.theme)
  document.documentElement.style.colorScheme = theme()
  if (id) {
    const el = document.getElementById(id) as HTMLInputElement | null
    if (el) {
      el.focus()
      if (caret && caret[0] != null) el.setSelectionRange(caret[0], caret[1] ?? caret[0])
    }
  }
}

const persist = () => {
  settleUndo()
  save(localStorage, p)
}
const commit = () => {
  persist()
  render()
}

function setLabels(labels: string[]): void {
  p = { ...p, labels: labelList(labels.join(',')).join(',') }
  commit()
}

let toastTimer = 0
let copiedTimer = 0
/** Shows `msg` in the plain toast, replacing the plain one on screen. A pending Undo stays below it. */
function toast(msg: string): void {
  toastEl.textContent = msg
  toastEl.classList.add('on')
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => toastEl.classList.remove('on'), 2200)
}

/**
 * The last undoable write (an agent's, or a Scan's packages added to the Stack), while it can still
 * be undone: `after` is the `Persisted` it left. Persisted is replaced, never mutated, so once `p`
 * is anything else, something else has changed it (the user, another tab, the Inbox settling) and
 * the Undo goes: restoring `before` would roll that back too.
 */
let undo: { before: Persisted; after: Persisted } | null = null
let undoTimer = 0

function dropUndo(): void {
  undo = null
  clearTimeout(undoTimer)
  undoEl.classList.remove('on')
  undoEl.replaceChildren()
}

/** Runs wherever `p` may have changed (every save and render). */
function settleUndo(): void {
  if (undo && p !== undo.after) dropUndo()
}

async function copy(text: string, what = 'Copied'): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    toast(what)
  } catch {
    toast('Copy is blocked in this browser')
  }
}

function download(name: string, mime: string, body: string): void {
  const url = URL.createObjectURL(new Blob([body], { type: mime }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const linkFor = (id: string) => `${location.origin}${base}#${id}`
/** Puts `package@` in the add box to wait for the version the user runs. */
function fillAc(label: string): void {
  e.acQuery = label
  e.acIndex = 0
  e.acErr = ''
  render()
  const box = document.getElementById('wd-stack-add') as HTMLInputElement | null
  box?.focus()
  box?.setSelectionRange(label.length, label.length)
}

/** Enter or Add: the highlighted suggestion (a fill one waits for the version), else what was typed. */
function pickAc(): void {
  const m = acMatches(ctx())
  const x = m[Math.min(e.acIndex, m.length - 1)]
  if (x?.fill) fillAc(x.label)
  else addToStack(x ? x.label : e.acQuery)
}

const selected = () => ctx().rows.find(r => r.id === e.sel)

/**
 * Adds one Stack entry by the core rules. A refused entry shows its message under the field it was
 * typed in (the add box, or a chip's version field) and keeps what was typed; an added one clears
 * that field; a replacement is confirmed with a toast. Whether the entry was added.
 */
function addToStack(entry: string, from: 'ac' | 'ver' = 'ac'): boolean {
  if (!stackEntry(entry)) return false
  const r = addStackEntry(p.stack, entry)
  if ('error' in r) {
    if (from === 'ver') e.versionError = r.error
    else e.acErr = r.error
    render()
    return false
  }
  const { name, version } = splitStackEntry(stackEntry(entry))
  p = { ...p, stack: r.stack }
  if (from === 'ver') closeVersionField()
  else {
    e.acQuery = ''
    e.acIndex = 0
    e.acErr = ''
  }
  commit()
  if (r.replaced.length)
    toast(
      version
        ? `${name} now matches only the versions you run`
        : `${name} now matches every version`,
    )
  return true
}

/** Closes the open chip version field, dropping what was typed and its message. */
function closeVersionField(): void {
  e.versionEdit = null
  e.versionDraft = ''
  e.versionError = ''
}

/** Focuses the button `data-act="act"` for `arg` after a render took the focused one away. */
function focusAct(act: string, arg: string): void {
  for (const el of root.querySelectorAll<HTMLElement>(`[data-act="${act}"]`))
    if (el.dataset.arg === arg) return el.focus()
}

/** Commits a Stack edit made by a chip button, keeping keyboard focus in the chips. */
function chipEdit(stack: string[], name: string): void {
  p = { ...p, stack }
  if (e.versionEdit && !stack.some(x => entryName(x) === e.versionEdit)) closeVersionField()
  commit()
  if (stack.some(x => entryName(x) === name)) focusAct('version-edit', name)
  else document.getElementById('wd-stack-add')?.focus()
}

function go(view: View): void {
  e.view = view
  e.cat = 'all'
  e.clearedOnly = false
  e.alertsOpen = false
  e.mobileNav = false
  render()
  if (location.hash) history.replaceState(null, '', location.pathname + location.search)
}

/** Sets the Triage status of the Threats `ids`, or clears it with `null`. */
function setTriageOf(ids: readonly string[], status: TriageStatus | null): void {
  p = { ...p, triage: withTriage(p.triage, ids, status) }
  commit()
}

/** The Triage buttons: a status on the selected Threat, or off when it already has it. */
function setTriage(status: TriageStatus): void {
  const v = selected()
  if (v) setTriageOf([v.id], p.triage[v.id] === status ? null : status)
}

/** An agent changed the user's state through a Page tool: save it, with an Undo. */
function agentWrite(next: UserContext, change: string): void {
  undoableWrite(
    { ...p, stack: [...next.stack], triage: { ...next.triage }, notes: { ...next.notes } },
    `Agent ${change}`,
  )
}

/**
 * Saves `next` and offers an Undo of it for 8 seconds, or until anything else changes the state. A
 * later undoable write's toast replaces this one, and its Undo. `onUndo` puts back anything outside
 * the state that the write changed.
 */
function undoableWrite(next: Persisted, message: string, onUndo?: () => void): void {
  const before = p
  p = next
  undo = { before, after: p }
  commit()
  const btn = Object.assign(document.createElement('button'), {
    type: 'button',
    textContent: 'Undo',
  })
  btn.addEventListener('click', () => {
    if (!undo) return
    p = undo.before
    dropUndo()
    onUndo?.()
    commit()
    toast('Undone')
  })
  undoEl.replaceChildren(message, btn)
  undoEl.classList.add('on')
  clearTimeout(undoTimer)
  undoTimer = window.setTimeout(dropUndo, 8000)
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

function importJson(): void {
  const input = Object.assign(document.createElement('input'), {
    type: 'file',
    accept: 'application/json,.json',
  })
  input.onchange = async () => {
    const file = input.files?.[0]
    if (!file) return
    let text: string
    try {
      text = await file.text()
    } catch {
      toast('That file could not be read')
      return
    }
    const r = readExport(text, p)
    if (!r.ok) {
      toast(
        r.reason === 'newer'
          ? 'This file is from a newer version of watchdog'
          : 'That file is not a watchdog export',
      )
      return
    }
    // Settle the Inbox cursor first: a later change to the state would drop the Undo.
    const items = data.threats?.items
    const wasFirstVisit = firstVisit
    firstVisit = false
    const { stack, triage, notes } = r.counts
    undoableWrite(
      items?.length ? migrateSeen(r.next, items) : r.next,
      `Imported ${plural(stack, 'Stack entry', 'Stack entries')}, ${plural(triage, 'Triage status', 'Triage statuses')}, ${plural(notes, 'Note')}`,
      // Undone before the data arrived: the first visit's Inbox settling must still run.
      () => (firstVisit = wasFirstVisit),
    )
  }
  input.click()
}

/**
 * Scans the dropped or pasted file with the shared Scan, then, when ticked, asks OSV.dev: the page's
 * own request (ADR 0001). The Scan is loaded on first use, so other visitors never download it.
 */
async function runScan(): Promise<void> {
  if (!e.scanText.trim()) {
    toast('Drop a file or paste its contents first')
    return
  }
  let core: typeof import('@watchdog-sec/core/tools')
  try {
    core = await import('@watchdog-sec/core/tools')
  } catch (err) {
    console.warn('watchdog: could not load the Scan', err)
    toast('The Scan could not load. Reload the page and try again')
    return
  }
  const contents = [{ ...(e.scanFile ? { fileName: e.scanFile } : {}), text: e.scanText }]
  const r = core.dispatch('scan_dependencies', { contents }, sweepData())
  forgetScan()
  const none = () => {
    e.scan = {
      offer: null,
      deps: 0,
      findings: [],
      unconfirmed: [],
      unconfirmedTotal: 0,
      osv: null,
      note: 'No dependencies found. Is this one of the supported files?',
      notChecked: '',
    }
    render()
  }
  if ('error' in r) return none()
  const s = r.structured
  const deps = s.files.reduce((n, f) => n + f.deps, 0)
  const notChecked = core.notCheckedLine(s.notChecked.map(f => f.reasons))
  if (!deps && !notChecked) return none()
  const threats = data.threats?.items ?? []
  e.scan = {
    offer: deps ? scanOffer(core, contents, threats, s.files[0]?.format ?? '') : null,
    deps,
    findings: s.findings,
    unconfirmed: s.unconfirmed,
    unconfirmedTotal: s.unconfirmedTotal,
    osv: null,
    note: `Checked against ${threats.length} threats in today’s feed.`,
    notChecked,
  }
  if (e.scanOsv) {
    e.scanBusy = true
    render()
    const { osv, osvError } = await core.askOsvAbout(contents, threats)
    e.scan = osvError
      ? { ...e.scan, note: 'OSV.dev could not be reached, so this is today’s feed only.' }
      : {
          ...e.scan,
          osv,
          note: `Checked against ${threats.length} threats in today’s feed and OSV.dev.`,
        }
    e.scanBusy = false
  }
  render()
}

/**
 * What a Scan of `contents` offers the Stack. The files are read again only when the checklist first
 * opens, against the Threats the Scan used.
 */
function scanOffer(
  core: typeof import('@watchdog-sec/core/tools'),
  contents: { fileName?: string; text: string }[],
  threats: Threat[],
  format: string,
): ScanOffer {
  let input: OfferInput | null = null
  let rows: { stack: string[]; rows: OfferRow[] } | null = null
  const fileLabel = format.startsWith('*')
    ? `your ${format.slice(1)} file`
    : /^(CycloneDX|SPDX)$/.test(format)
      ? `your ${format} SBOM`
      : format || 'your file'
  return {
    file: e.scanFile || fileLabel,
    input: () => (input ??= core.offerOfFiles(core.readContents(contents).read, threats)),
    rows(stack) {
      if (rows?.stack !== stack) rows = { stack, rows: core.stackOffer({ ...this.input(), stack }) }
      return rows.rows
    },
    add: (stack, ticked) => core.addOfferToStack(stack, ticked).stack,
  }
}

/** The checklist behind "Add to my stack" closes, and forgets its ticks. */
function closeOffer(): void {
  e.offer = closedOffer()
  render()
}

/**
 * Adds the ticked rows to the Stack: out go the entries the ticked "replaces" rows replace, in go
 * the ticked entries. The checklist closes, the user stays on the Scan, and the toast offers Undo.
 */
function addOffer(): void {
  const offer = e.scan?.offer
  const ticked = ctx().offer?.filter(r => isTicked(r, e.offer)) ?? []
  if (!offer || !ticked.length) return
  e.offer = closedOffer()
  undoableWrite(
    { ...p, stack: offer.add(p.stack, ticked) },
    `Added ${ticked.length.toLocaleString('en-US')} to your stack`,
  )
  document.getElementById('wd-addstack')?.focus()
}

/** The largest file the Scan view reads. */
const MAX_SCAN_FILE = 50_000_000
/** A dropped file over this is kept out of the paste box, which would freeze the tab drawing it. */
const HOLD_SCAN_FILE = 200_000

async function readScanFile(file: File): Promise<void> {
  if (file.size > MAX_SCAN_FILE) {
    toast('That file is too large to scan')
    return
  }
  const text = await file.text()
  let held: number | null = null
  if (file.size > HOLD_SCAN_FILE) {
    try {
      const { componentCount, readContents } = await import('@watchdog-sec/core/tools')
      held = componentCount(readContents([{ fileName: file.name, text }]).read)
    } catch (err) {
      console.warn('watchdog: could not load the Scan', err)
      toast('The Scan could not load. Reload the page and try again')
      return
    }
  }
  setScanFile(text, file.name, held)
}

function clearScanFile(): void {
  setScanFile('', '', null)
}

/** The Scan view's file, in place of the last one, whose Scan it forgets. */
function setScanFile(text: string, name: string, held: number | null): void {
  e.scanText = text
  e.scanFile = name
  e.scanHeld = held
  forgetScan()
  render()
}

/** The last Scan's results go, and its checklist closes and forgets its ticks. */
function forgetScan(): void {
  e.scan = null
  e.offer = closedOffer()
}

/** One notification per new Mine Threat at the user's alert level, never repeated. */
function notifyNew(): void {
  if (!p.alertsOn || !('Notification' in window) || Notification.permission !== 'granted') return
  const c = ctx()
  const fresh = pendingAlerts(alertList(inbox(c.rows), p.alertLevel), p.notified)
  if (!fresh.length) return
  const top = fresh
    .slice(0, 3)
    .map(v => `${v.id}: ${v.title}`)
    .join('\n')
  const n = new Notification(
    `watchdog: ${fresh.length} new ${fresh.length === 1 ? 'threat' : 'threats'} in your stack`,
    { body: top, icon: `${base}favicon.svg`, tag: 'watchdog-alerts' },
  )
  n.onclick = () => {
    focus()
    e.view = 'stack-feed'
    render()
  }
  p = { ...p, notified: [...new Set([...p.notified, ...fresh.map(v => v.id)])] }
  persist()
}

async function toggleAlertsOn(): Promise<void> {
  if (p.alertsOn) {
    p = { ...p, alertsOn: false }
    commit()
    return
  }
  if (!('Notification' in window)) {
    toast('This browser has no notifications')
    return
  }
  const perm =
    Notification.permission === 'default'
      ? await Notification.requestPermission()
      : Notification.permission
  if (perm !== 'granted') {
    toast('Notifications are blocked for this site')
    return
  }
  p = { ...p, alertsOn: true }
  commit()
  notifyNew()
}

const actions: Record<string, (arg: string, el: HTMLElement) => void> = {
  go: a => go(a as View),
  pick: a => {
    e.sel = a
    render()
    // On a phone the details stack below the list, so bring them into view.
    if (matchMedia('(max-width: 760px)').matches) {
      const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
      document
        .querySelector('aside[aria-label="Threat details"]')
        ?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
    }
  },
  'close-detail': () => {
    e.sel = null
    render()
  },
  cat: a => {
    e.cat = a as Ephemeral['cat']
    render()
  },
  'show-more': () => {
    e.limit += PAGE
    render()
  },
  exploited: () => {
    e.exp = !e.exp
    render()
  },
  'cleared-only-off': () => {
    e.clearedOnly = false
    render()
  },
  'show-cleared': () => {
    e.exp = false
    e.q = ''
    go('all')
    e.clearedOnly = true
    render()
  },
  'clear-inbox': () => {
    p = { ...p, ...clearedSeen(data.threats?.items ?? []) }
    e.alertsOpen = false
    commit()
  },
  triage: a => setTriage(a as TriageStatus),
  copy: a => void copy(a, 'Command copied'),
  'copy-id': () => {
    const v = selected()
    if (!v) return
    // Feedback shows even when the clipboard is blocked, as in the design.
    navigator.clipboard?.writeText(v.id).catch(() => {})
    e.copiedId = v.id
    clearTimeout(copiedTimer)
    copiedTimer = window.setTimeout(() => {
      e.copiedId = null
      render()
    }, 1600)
    render()
  },
  'copy-md': () => {
    const v = selected()
    if (v) void copy(toMarkdown(v, linkFor(v.id)), 'Markdown copied')
  },
  'copy-link': () => {
    const v = selected()
    if (v) void copy(linkFor(v.id), 'Link copied')
  },
  'add-stack': () => {
    const v = selected()
    if (!v) return
    if (addToStack(v.pkg === 'stdlib' ? v.product : v.pkg)) toast('Added to your stack')
  },
  issue: () => {
    const v = selected()
    if (!v) return
    const url = issueUrl(p.repo, p.labels, v, linkFor(v.id))
    if (!url) {
      toast('Set a repository (owner/repo) in Settings first')
      e.settingsOpen = true
      e.settingsTab = 'github'
      render()
      return
    }
    window.open(url, '_blank', 'noopener')
  },
  'export-csv': () => {
    const c = ctx()
    download('watchdog-threats.csv', 'text/csv', toCsv(filtered(inView(c.rows, e.view), e)))
  },
  'export-json': () => {
    const { name, text } = writeExport(p, new Date())
    download(name, 'application/json', text)
  },
  'import-json': importJson,
  reset: () => {
    if (!confirm('Erase your stack, triage statuses, notes and settings from this browser?')) return
    p = defaults()
    localStorage.removeItem(KEY)
    firstVisit = true
    settleSeen()
    render()
  },
  theme: () => {
    p = { ...p, theme: theme() === 'dark' ? 'light' : 'dark' }
    commit()
  },
  'set-discussions': a => {
    p = { ...p, showDiscussions: a === 'on' }
    commit()
  },
  'set-theme': a => {
    p = { ...p, theme: a as Theme }
    commit()
  },
  'toggle-nav': () => {
    e.mobileNav = !e.mobileNav
    e.alertsOpen = false
    render()
  },
  side: () => {
    p = { ...p, sideCollapsed: !p.sideCollapsed }
    commit()
  },
  preset: a => {
    // A preset is on while its name is in the Stack, with or without versions; off removes them all.
    const on = p.stack.some(x => entryName(x) === a)
    p = { ...p, stack: on ? removeStackEntry(p.stack, a) : withStack(p.stack, [a]) }
    commit()
  },
  'ac-pick': a => addToStack(a),
  'ac-fill': a => fillAc(a),
  'ac-add': () => pickAc(),
  'label-remove': a => {
    setLabels(labelList(p.labels).filter(x => x !== a))
    document.getElementById('wd-labels')?.focus()
  },
  'stack-remove': a => chipEdit(removeStackEntry(p.stack, a), a),
  'version-remove': a => chipEdit(removeStackEntry(p.stack, a), entryName(a)),
  'version-edit': a => {
    closeVersionField()
    e.versionEdit = a
    render()
    document.getElementById('wd-ver')?.focus()
  },
  lab: a => {
    e.lab = a
    render()
  },
  'open-cve': a => {
    e.sel = a
    e.view = 'all'
    e.cat = 'all'
    render()
  },
  'open-alert': a => {
    e.sel = a
    e.view = 'all'
    e.alertsOpen = false
    render()
  },
  'toggle-alerts': () => {
    e.alertsOpen = !e.alertsOpen
    e.settingsOpen = false
    render()
  },
  'alerts-on': () => void toggleAlertsOn(),
  'scan-run': () => void runScan(),
  'scan-clear': clearScanFile,
  'offer-toggle': () => {
    if (e.offer.open) closeOffer()
    else {
      e.offer = { ...closedOffer(), open: true }
      render()
    }
  },
  'offer-cancel': () => {
    closeOffer()
    document.getElementById('wd-addstack')?.focus()
  },
  'offer-add': addOffer,
  'offer-more': () => {
    e.offer = { ...e.offer, expanded: !e.offer.expanded }
    render()
  },
  'offer-select': a => {
    e.offer = selectOffer(e.scan?.offer?.rows(p.stack) ?? [], e.offer, a === 'all')
    render()
  },
  'alert-level': a => {
    p = { ...p, alertLevel: a as AlertLevel }
    commit()
    notifyNew()
  },
  'open-mcp': () => {
    window.open(MCP_README_URL, '_blank', 'noopener')
  },
  'open-webmcp': () => {
    e.settingsOpen = true
    e.settingsTab = 'webmcp'
    e.alertsOpen = false
    e.mobileNav = false
    render()
  },
  'open-settings': () => {
    e.settingsOpen = true
    e.settingsTab = 'appearance'
    e.alertsOpen = false
    e.mobileNav = false
    render()
  },
  'settings-tab': a => {
    e.settingsTab = a as SettingsTab
    render()
  },
  'close-settings': () => {
    e.settingsOpen = false
    render()
  },
  scrim: (_a, el) => {
    if (el === lastClickTarget) {
      e.settingsOpen = false
      render()
    }
  },
}

let lastClickTarget: EventTarget | null = null

root.addEventListener('click', ev => {
  lastClickTarget = ev.target
  const el = (ev.target as HTMLElement).closest<HTMLElement>('[data-act]')
  if (!el) return
  const act = actions[el.dataset.act ?? '']
  if (!act) return
  if (el.tagName === 'A' && el.dataset.act !== 'copy') ev.preventDefault()
  act(el.dataset.arg ?? '', el)
})

root.addEventListener('input', ev => {
  const el = ev.target as HTMLInputElement
  switch (el.dataset.in) {
    case 'q':
      e.q = el.value
      if (!isListView(e.view)) {
        e.view = 'all'
        render()
      } else if (!e.q) render()
      else searchRender()
      break
    case 'ac':
      e.acQuery = el.value
      e.acIndex = 0
      e.acErr = ''
      render()
      break
    case 'ver':
      e.versionDraft = el.value
      if (e.versionError) {
        e.versionError = ''
        render()
      }
      break
    case 'note': {
      const v = selected()
      if (v) {
        p = { ...p, notes: withNote(p.notes, v.id, el.value) }
        persist()
      }
      break
    }
    case 'offer-q':
      e.offer = { ...e.offer, q: el.value }
      render()
      break
    case 'scan-text':
      e.scanText = el.value
      e.scanFile = ''
      break
    case 'repo':
      p = { ...p, repo: el.value }
      persist()
      break
    case 'label-draft': {
      // A comma ends a label, so pasting "a, b, c" makes three chips.
      const parts = el.value.split(',')
      e.labelDraft = parts.pop()!
      if (parts.length) setLabels([...labelList(p.labels), ...parts])
      break
    }
  }
})

root.addEventListener('keydown', ev => {
  const el = ev.target as HTMLElement
  if (el.getAttribute('role') === 'tab' && el.dataset.act === 'settings-tab') {
    const step = { ArrowRight: 1, ArrowLeft: -1, Home: -Infinity, End: Infinity }[ev.key]
    if (step === undefined) return
    ev.preventDefault()
    const i = SETTINGS_TABS.findIndex(t => t.key === e.settingsTab)
    const n = SETTINGS_TABS.length
    const next = Number.isFinite(step) ? (i + step + n) % n : step < 0 ? 0 : n - 1
    e.settingsTab = SETTINGS_TABS[next]!.key
    render()
    document.getElementById(`wd-tab-${e.settingsTab}`)?.focus()
    return
  }
  if (el.dataset.in === 'q') {
    if (ev.key === 'Enter') searchRender.flush()
    return
  }
  if (el.dataset.in === 'label-draft') {
    const labels = labelList(p.labels)
    if (ev.key === 'Enter') {
      ev.preventDefault()
      e.labelDraft = ''
      setLabels([...labels, (el as HTMLInputElement).value])
    } else if (ev.key === 'Backspace' && !e.labelDraft && labels.length) {
      setLabels(labels.slice(0, -1))
    }
    return
  }
  if (el.dataset.in === 'ver') {
    // Enter adds the version (or closes an empty field); Escape closes it.
    if (ev.key !== 'Enter' && ev.key !== 'Escape') return
    ev.preventDefault()
    const name = e.versionEdit!
    if (ev.key === 'Enter' && e.versionDraft.trim()) {
      if (!addToStack(`${name}@${e.versionDraft.trim()}`, 'ver')) return
    } else {
      closeVersionField()
      render()
    }
    focusAct('version-edit', name)
    return
  }
  if (el.dataset.in !== 'ac') return
  const m = acMatches(ctx())
  if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
    ev.preventDefault()
    if (!m.length) return
    e.acIndex =
      (Math.min(e.acIndex, m.length - 1) + (ev.key === 'ArrowDown' ? 1 : m.length - 1)) % m.length
    render()
  } else if (ev.key === 'Enter') {
    ev.preventDefault()
    pickAc()
  } else if (ev.key === 'Escape') {
    e.acQuery = ''
    e.acIndex = 0
    e.acErr = ''
    render()
  }
})

root.addEventListener('change', ev => {
  const el = ev.target as HTMLInputElement
  if (el.dataset.in === 'scan-file' && el.files?.[0]) void readScanFile(el.files[0])
  if (el.dataset.in === 'offer-tick') {
    const flipped = new Set(e.offer.flipped)
    const entry = el.dataset.arg!
    if (!flipped.delete(entry)) flipped.add(entry)
    e.offer = { ...e.offer, flipped }
    render()
  }
  if (el.dataset.in === 'scan-osv') {
    e.scanOsv = el.checked
    render()
  }
})

root.addEventListener('dragover', ev => {
  if ((ev.target as HTMLElement).closest('[data-drop]')) ev.preventDefault()
})
root.addEventListener('drop', ev => {
  if (!(ev.target as HTMLElement).closest('[data-drop]')) return
  ev.preventDefault()
  const f = ev.dataTransfer?.files[0]
  if (f) void readScanFile(f)
})

document.addEventListener('keydown', ev => {
  const t = ev.target as HTMLElement
  const typing = t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement
  if (ev.key === '/' && !typing && !ev.metaKey && !ev.ctrlKey) {
    ev.preventDefault()
    document.getElementById('wd-q')?.focus()
  } else if (
    ev.key === 'Escape' &&
    !(typing && (t.dataset.in === 'ac' || t.dataset.in === 'ver'))
  ) {
    if (e.settingsOpen || e.alertsOpen || e.mobileNav) {
      e.settingsOpen = false
      e.alertsOpen = false
      e.mobileNav = false
      render()
    }
  }
})

function applyHash(): void {
  const id = decodeURIComponent(location.hash.slice(1))
  if (/^[\w-]+$/.test(id) && data.threats?.items.some(t => t.id === id)) {
    e.sel = id
    e.view = 'all'
  }
}
addEventListener('hashchange', () => {
  applyHash()
  render()
})

// Another tab saved (or cleared storage): take its state, through sanitize, so a stale tab never
// writes over it on the user's next click.
addEventListener('storage', ev => {
  if (ev.storageArea !== localStorage || (ev.key !== null && ev.key !== KEY)) return
  // What the other tab saved already settled the first visit; storage emptied with nothing written
  // back (devtools, or a Reset with no data loaded) starts one afresh, as on boot.
  firstVisit = !localStorage.getItem(KEY)
  p = load(localStorage)
  settleSeen()
  render()
})

/** The Sweep data in memory, as the shared tools answer from it. */
function sweepData(): SweepData {
  return {
    threats: data.threats?.items ?? [],
    reports: data.reports?.items ?? [],
    status: data.status,
    collectedAt: data.threats?.collectedAt ?? null,
    sample: data.threats?.sample ?? false,
    stale: e.offline,
    feedUrl: new URL(`${base}data/`, location.href).href,
    now: new Date(),
  }
}

/** The Page tools are registered once, for the life of the tab, once their module has loaded. */
let pageToolsOffered = false

/** Offers the Page tools to the browser's agent, once, when WebMCP is there and data is in memory. */
function offerPageTools(): void {
  if (pageToolsOffered || !('modelContext' in document) || !data.threats) return
  pageToolsOffered = true
  import('./page-tools')
    .then(m =>
      m.registerPageTools({
        user: () => p,
        write: agentWrite,
        data: sweepData,
      }),
    )
    .catch((err: unknown) => {
      // The module didn't load (offline, or a deploy dropped the old chunk): the next refresh tries again.
      pageToolsOffered = false
      console.warn('watchdog: could not load the Page tools', err)
    })
}

/** A dataset, or null when it could not be had; `offline` when it is missing or from the cache. */
async function fetchDataset<T>(
  name: string,
): Promise<{ set: Dataset<T> | null; offline: boolean }> {
  try {
    const res = await fetch(`${base}data/${name}.json`)
    if (!res.ok) throw new Error(String(res.status))
    // The service worker answers from its cache when the network is gone, and says so.
    return {
      set: (await res.json()) as Dataset<T>,
      offline: res.headers.get('x-wd-cache') === 'hit',
    }
  } catch {
    return { set: null, offline: true }
  }
}

/** The Sweep's per-source results. Absent on seed builds, which is not an offline signal. */
async function fetchStatus(): Promise<SweepStatus | null> {
  try {
    const res = await fetch(`${base}data/status.json`)
    return res.ok ? ((await res.json()) as SweepStatus) : null
  } catch {
    return null
  }
}

let lastFetch = 0
async function refresh(): Promise<void> {
  const [fetched, fetchedReports] = await Promise.all([
    fetchDataset<Threat>('threats'),
    fetchDataset<FieldReport>('reports'),
  ])
  // What is on screen stays stale until fresh data has actually arrived.
  e.offline = fetched.offline || fetchedReports.offline
  const threats = fetched.set
  const reports = fetchedReports.set
  // Offline: keep what is already on screen rather than replacing it with nothing.
  data.threats = threats ?? data.threats ?? { sample: false, collectedAt: null, items: [] }
  data.reports = reports ?? data.reports ?? { sample: false, collectedAt: null, items: [] }
  data.status = (await fetchStatus()) ?? data.status
  lastFetch = Date.now()
  settleSeen()
  render()
  notifyNew()
  // Cached or fresh, a dataset arrived: the tools can answer now.
  if (threats) offerPageTools()
}

/** Once Threats are here: start the Inbox on a first visit, or migrate seen saved by an older version. */
function settleSeen(): void {
  const items = data.threats?.items
  if (!items?.length) return
  const before = p
  if (firstVisit) {
    firstVisit = false
    p = { ...p, ...firstSeen(items) }
  } else p = migrateSeen(p, items)
  if (p !== before) persist()
}

async function boot(): Promise<void> {
  render()
  await refresh()
  applyHash()
  render()
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && Date.now() - lastFetch > 10 * 60_000) void refresh()
})

registerServiceWorker(apply => {
  const bar = document.getElementById('wd-update')!
  bar.hidden = false
  document.getElementById('wd-update-go')!.onclick = apply
})

void boot()
