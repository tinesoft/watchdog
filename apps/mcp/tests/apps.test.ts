import { describe, expect, it } from 'vitest'
import { connect } from './harness.ts'

describe('App views', () => {
  it('links get_threat to the Threat detail view, visible to the model', async () => {
    const { client } = await connect()
    const { tools } = await client.listTools()
    const get = tools.find(t => t.name === 'get_threat')!
    expect(get._meta?.ui).toMatchObject({ resourceUri: 'ui://watchdog/threat.html' })
    expect((get._meta?.ui as { visibility?: string[] }).visibility ?? ['model', 'app']).toContain(
      'model',
    )
    expect(tools.find(t => t.name === 'scan_dependencies')!._meta?.ui).toMatchObject({
      resourceUri: 'ui://watchdog/scan.html',
    })
    for (const name of ['search_threats', 'sweep_status'])
      expect(tools.find(t => t.name === name)!._meta?.ui).toBeUndefined()
  })

  it.each(['threat', 'scan'])(
    'serves the %s view as one self-contained HTML document under 60 KB',
    async view => {
      const { client } = await connect()
      const r = await client.readResource({ uri: `ui://watchdog/${view}.html` })
      const c = r.contents[0] as { mimeType: string; text: string }
      expect(c.mimeType).toBe('text/html;profile=mcp-app')
      expect(c.text.startsWith('<!doctype html>')).toBe(true)
      expect(new TextEncoder().encode(c.text).length).toBeLessThan(60_000)
      // Nothing loaded from elsewhere: no external scripts, styles or fonts.
      expect(c.text).not.toMatch(/<script[^>]+src=|<link[^>]+href=|@font-face|url\(http/i)
    },
  )
})
