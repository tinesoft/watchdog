/** The Threat detail view, linked from get_threat. */
import { connectHost, type Host } from './host.ts'
import { threatCard, type ThreatResult } from './threat-card.ts'
import { applyTheme, wireActions } from './ui.ts'

const app = document.getElementById('app')!
let host: Host | null = null
wireActions(() => host)

host = await connectHost({
  onContext: applyTheme,
  onResult: r => {
    const data = r.structuredContent as ThreatResult | undefined
    app.innerHTML = data
      ? threatCard(data)
      : `<p class="muted">${r.isError ? 'watchdog could not answer.' : 'No Threat to show.'}</p>`
  },
})
