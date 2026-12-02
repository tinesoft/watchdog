/** Shared pieces of the App views: escaping, theme, banners, commands, links and copying. */
import type { McpUiHostContext } from '@modelcontextprotocol/ext-apps'
import type { Envelope } from '@watchdog-sec/core/tools'
import type { Host } from './host.ts'

export const esc = (s: unknown) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  )

/** Only http(s) links become links. */
export const safeUrl = (u: string) => (/^https?:\/\//i.test(u) ? u : '#')

/** watchdog's dark or light tokens, from the host's theme, else the system's. */
export function applyTheme(ctx: McpUiHostContext): void {
  const dark = ctx.theme ? ctx.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches
  document.body.classList.toggle('wd-dark', dark)
  document.body.classList.toggle('wd-light', !dark)
}

export function ago(iso: string, now = Date.now()): string {
  const min = Math.max(0, Math.round((now - Date.parse(iso)) / 60000))
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  return h < 48 ? `${h} h` : `${Math.floor(h / 24)} d`
}

export function banners(e: Envelope): string {
  let out = ''
  if (e.stale)
    out += `<div class="warn" role="status">Data from the Sweep ${e.collectedAt ? `${ago(e.collectedAt)} ago` : 'before the first one'}. watchdog couldn't refresh it, so it may be missing recent Threats.</div>`
  if (e.overdue && e.collectedAt)
    out += `<div class="warn" role="status">The last Sweep was ${ago(e.collectedAt)} ago; watchdog's collection may be failing.</div>`
  if (e.sample)
    out += `<div class="warn" role="status">Sample data: watchdog's feed holds the seed Threats until its first Sweep.</div>`
  return out
}

export const cmdBox = (cmd: string) =>
  `<div class="cmd"><code>${esc(cmd)}</code><button type="button" data-copy="${esc(cmd)}">Copy</button></div>`

export const link = (url: string, label: string, cls = '') =>
  `<a href="${esc(safeUrl(url))}" data-link${cls ? ` class="${cls}"` : ''} target="_blank" rel="noopener">${label}</a>`

/**
 * Copy, Copy all, Copy link and links, wired once on the document. A refused clipboard selects the
 * text instead and says how to copy it by hand.
 */
export function wireActions(host: () => Host | null): void {
  document.addEventListener('click', async ev => {
    const el = ev.target as HTMLElement
    const a = el.closest<HTMLAnchorElement>('a[data-link]')
    if (a) {
      ev.preventDefault()
      const h = host()
      try {
        if (!h) throw new Error('no host')
        await h.openLink(a.href)
      } catch {
        window.open(a.href, '_blank', 'noopener')
      }
      return
    }
    const btn = el.closest<HTMLButtonElement>('button[data-copy]')
    if (!btn) return
    const text = btn.dataset.copy ?? ''
    const label = btn.dataset.label ?? btn.textContent ?? 'Copy'
    btn.dataset.label = label
    try {
      await navigator.clipboard.writeText(text)
      btn.textContent = 'Copied'
    } catch {
      selectFor(btn, text)
      btn.textContent = 'Selected: press ⌘C'
    }
    setTimeout(() => (btn.textContent = label), 2500)
  })
}

/** Selects the command beside a button, or shows the text in a field and selects it. */
function selectFor(btn: HTMLElement, text: string): void {
  const code = btn.parentElement?.querySelector('code')
  if (code && code.textContent === text) {
    getSelection()?.selectAllChildren(code)
    return
  }
  let field = btn.parentElement?.querySelector<HTMLTextAreaElement>('textarea.copyfield')
  if (!field) {
    field = document.createElement('textarea')
    field.className = 'copyfield'
    field.readOnly = true
    field.rows = Math.min(6, text.split('\n').length)
    field.setAttribute('aria-label', 'Text to copy')
    btn.insertAdjacentElement('afterend', field)
  }
  field.value = text
  field.focus()
  field.select()
}
