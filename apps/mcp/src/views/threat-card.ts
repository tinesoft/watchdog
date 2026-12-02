/** The Threat detail card, shared by the Threat view and the Scan view's drill-in. */
import type { Envelope } from '@watchdog-sec/core/tools'
import type { FullThreat } from '@watchdog-sec/core/tools'
import { banners, cmdBox, esc, link } from './ui.ts'

export type ThreatResult = Envelope & { threat: FullThreat | null }

export function threatCard(r: ThreatResult, opts: { back?: boolean; id?: string } = {}): string {
  const back = opts.back
    ? '<button type="button" class="back" data-back>← Back to Scan results</button>'
    : ''
  const t = r.threat
  if (!t)
    return `${back}${banners(r)}<div class="box empty"><b>Not in watchdog's feed.</b><span class="muted">${opts.id ? `watchdog doesn't list ${esc(opts.id)}.` : "watchdog doesn't list this Threat."}</span></div>`
  const product = t.eco ? `${t.eco} · ${t.pkg}` : t.product
  const n = t.advisories.length + t.reports.length
  const labelled = t.fixCommands.length > 1 || t.fixCommands.some(c => c.label.includes(':'))
  const fixes = t.fixCommands
    .map(
      c =>
        `${labelled ? `<span class="dim cmd-label">${esc(c.label)}</span>` : ''}${cmdBox(c.cmd)}`,
    )
    .join('')
  const sources = [
    ...t.advisories.map(a => `<li>${link(a.url, `${esc(a.source)}: ${esc(a.title)} ↗`)}</li>`),
    ...t.reports.map(
      x =>
        `<li>${link(x.url, `${esc(x.lab)} · ${esc(x.date)}: ${esc(x.title)} ↗`)} <span class="dim">Field report</span></li>`,
    ),
  ].join('')
  return `${back}${banners(r)}<article class="card" data-threat="${esc(t.id)}">
<div class="row"><span class="sev sev-${t.severity}">${esc(t.severity)} ${t.cvss.toFixed(1)}</span>${t.exploited ? '<span class="kev">Exploited</span>' : ''}<span class="mono dim meta">${esc(t.id)} · ${esc(t.published)}</span></div>
<div class="stack"><h1>${esc(t.title)}</h1><p class="muted">${esc(t.summary)}</p></div>
${t.exploited ? `<p class="kev-action">KEV required action: ${esc(t.kevAction ?? 'see the KEV entry.')}</p>` : ''}
<section class="box" aria-label="How to fix"><span class="eyebrow">How to fix</span><dl><dt>Package</dt><dd>${esc(product)}</dd><dt>Affected</dt><dd class="affected">${esc(t.affected ?? 'See the advisory')}</dd><dt>Fixed in</dt><dd class="fixed">${esc(t.fixed ?? 'See the advisory')}</dd></dl>${fixes}</section>
<div class="row between"><details class="sources"><summary>Sources (${n})</summary>${n ? `<ul>${sources}</ul>` : '<p class="dim">No other Sources name this Threat.</p>'}</details><span class="row">${link(t.url, 'open on watchdog ↗')}<button type="button" class="btn small" data-copy="${esc(t.url)}">Copy link</button></span></div>
</article>`
}
