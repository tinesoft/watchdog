/** The Scan results view, linked from scan_dependencies: a numbered fix plan in Risk order. */
import type { z } from 'zod/v4'
import type { scanOutput } from '../tools/scan-dependencies.ts'
import { connectHost, type Host } from './host.ts'
import { threatCard, type ThreatResult } from './threat-card.ts'
import { ago, applyTheme, banners, cmdBox, esc, link, wireActions } from './ui.ts'

type ScanResult = z.infer<typeof scanOutput>
type Finding = ScanResult['findings'][number]

const app = document.getElementById('app')!
let host: Host | null = null
let scan: ScanResult | null = null
// Where the plan was left: its scroll, and which of its [data-open] buttons opened a Threat.
let saved = { scroll: 0, opener: -1 }
wireActions(() => host)

const site = (feedUrl: string) => new URL('../', feedUrl).toString()
const exploited = (f: Finding) => f.threats.some(t => t.exploited)

function chip(t: Finding['threats'][number]): string {
  return `<button type="button" class="sev sev-${t.severity}" data-open="${esc(t.id)}" title="${esc(t.title)}">${esc(t.id)} ${t.cvss.toFixed(1)}${t.exploited ? ' · Exploited' : ''}</button>`
}

function step(f: Finding): string {
  // A Gradle line goes into the build file; it isn't a command to run.
  const gradle = f.dep.eco === 'Maven' && /(^|\/)gradle\.lockfile$/.test(f.file)
  const fix = f.cmd
    ? cmdBox(f.cmd) +
      (gradle ? '<span class="dim file">Update the version in build.gradle.</span>' : '')
    : `<p class="nofix">No fixed version known: <button type="button" class="linkish" data-open="${esc(f.threats[0]!.id)}">check its Advisories</button></p>`
  const to = f.target ? ` → <span class="fixed">${esc(f.target)}</span>` : ''
  return `<li class="${exploited(f) ? 'hot' : ''}"><div>${fix}<span class="mono what">${esc(f.dep.name)} ${esc(f.dep.version)}${to}</span><span class="dim file">in <span class="mono">${esc(f.file)}</span></span><span class="row chips">${f.threats.map(chip).join('')}</span></div></li>`
}

function copyAll(findings: Finding[]): string {
  const byEco = new Map<string, Finding[]>()
  for (const f of findings) byEco.set(f.dep.eco, [...(byEco.get(f.dep.eco) ?? []), f])
  return [...byEco]
    .filter(([, fs]) => fs.length > 1)
    .map(([eco, fs]) => {
      const cmds = [...new Set(fs.map(f => f.cmd).filter(Boolean))]
      return cmds.length
        ? `<button type="button" class="btn" data-copy="${esc(cmds.join('\n'))}">Copy all ${esc(eco)} commands (${cmds.length})</button>`
        : ''
    })
    .join('')
}

function plan(r: ScanResult): string {
  const f = r.findings
  const threats = new Set(f.flatMap(x => x.threats.map(t => t.id))).size
  const hot = new Set(f.flatMap(x => x.threats.filter(t => t.exploited).map(t => t.id))).size
  const deps = r.files.reduce((n, x) => n + x.deps, 0)
  const osvWarn = r.osvError
    ? `<div class="warn" role="status">The OSV.dev check failed (${esc(r.osvError)}). Only watchdog's feed was checked.</div>`
    : ''
  const body = f.length
    ? `<div class="stack"><span class="eyebrow">Fix plan</span><b class="headline">${f.length} upgrade${f.length === 1 ? '' : 's'} fix ${threats} Threat${threats === 1 ? '' : 's'}${hot ? `, <span class="ic-critical">${hot} Exploited</span>` : ''}</b><span class="muted">In Risk order. Do number 1 first.</span></div>
<ol class="plan">${f.map(step).join('')}</ol>${r.truncated ? '<p class="dim">Only the top 100 findings are shown.</p>' : ''}
${copyAll(f) ? `<div class="row">${copyAll(f)}</div>` : ''}`
    : `<div class="box empty"><b>Clean.</b><span class="muted">Nothing in watchdog's feed matches these ${deps} dependencies.</span></div>`
  const files = `<p class="dim files">Scanned ${r.files.map(x => `<span class="mono">${esc(x.path)}</span> (${x.deps})`).join(' · ') || 'no file'}${r.unparsed.length ? `. Skipped ${r.unparsed.map(u => `<span class="mono">${esc(u)}</span>`).join(', ')}` : ''}.</p>`
  const osv = r.osv.length
    ? `<section class="box" aria-label="OSV.dev"><span class="eyebrow">Also known to OSV.dev, not in watchdog's feed</span>${r.osv
        .map(
          h =>
            `<div class="row between"><span class="mono">${esc(h.dep.name)} <span class="dim">${esc(h.dep.version)} · ${esc(h.dep.eco)}</span></span><span class="row">${h.ids
              .slice(0, 12)
              .map(id =>
                link(
                  `https://osv.dev/vulnerability/${encodeURIComponent(id)}`,
                  esc(id),
                  'mono small',
                ),
              )
              .join(
                '',
              )}${h.ids.length > 12 ? `<span class="dim">and ${h.ids.length - 12} more</span>` : ''}</span></div>`,
        )
        .join('')}</section>`
    : ''
  const foot = `<div class="foot"><span>watchdog feed · ${r.collectedAt ? `Sweep ${ago(r.collectedAt)} ago` : 'sample data'}</span>${link(site(r.feedUrl), 'Open watchdog ↗')}</div>`
  return `${banners(r)}${osvWarn}${body}${files}${osv}${foot}`
}

function showPlan(): void {
  if (!scan) return
  app.innerHTML = plan(scan)
  document.scrollingElement!.scrollTop = saved.scroll
  if (saved.opener >= 0) app.querySelectorAll<HTMLElement>('[data-open]')[saved.opener]?.focus()
}

async function drill(opener: HTMLElement): Promise<void> {
  const id = opener.dataset.open!
  saved = {
    scroll: document.scrollingElement!.scrollTop,
    opener: [...app.querySelectorAll('[data-open]')].indexOf(opener),
  }
  app.innerHTML = `<button type="button" class="back" data-back>← Back to Scan results</button><p class="muted">Loading ${esc(id)}…</p>`
  try {
    if (!host) throw new Error('no host')
    const r = await host.callTool('get_threat', { id })
    if (r.isError || !r.structuredContent) throw new Error('error')
    app.innerHTML = threatCard(r.structuredContent as ThreatResult, { back: true, id })
  } catch {
    app.innerHTML = `<button type="button" class="back" data-back>← Back to Scan results</button><p class="warn">watchdog couldn't load ${esc(id)}. Try again.</p>`
  }
  document.scrollingElement!.scrollTop = 0
  app.querySelector<HTMLElement>('[data-back]')?.focus()
}

document.addEventListener('click', ev => {
  const el = ev.target as HTMLElement
  const open = el.closest<HTMLElement>('[data-open]')
  if (open) return void drill(open)
  if (el.closest('[data-back]')) showPlan()
})

host = await connectHost({
  onContext: applyTheme,
  onResult: r => {
    scan = (r.structuredContent as ScanResult | undefined) ?? null
    saved = { scroll: 0, opener: -1 }
    if (scan) showPlan()
    else
      app.innerHTML = `<p class="muted">${r.isError ? 'watchdog could not Scan these files.' : 'No Scan to show.'}</p>`
  },
})
