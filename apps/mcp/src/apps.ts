import { registerAppResource, RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server'
import type { McpServer } from '@modelcontextprotocol/server'
import { scan, threat } from 'virtual:views'
import { SCAN_VIEW, THREAT_VIEW } from './views/uris.ts'

/** The App views, served from memory: the server reads no files to serve them. */
export function registerViews(server: McpServer): void {
  for (const [name, uri, html, description] of [
    ['Threat detail', THREAT_VIEW, threat, 'A compact card for one Threat'],
    ['Scan results', SCAN_VIEW, scan, 'A numbered fix plan for a Scan'],
  ] as const)
    registerAppResource(server, name, uri, { description }, async () => ({
      contents: [{ uri, mimeType: RESOURCE_MIME_TYPE, text: html }],
    }))
}
