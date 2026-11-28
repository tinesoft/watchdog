/**
 * Smoke test of the built bin through the MCP Inspector CLI, fed by a local static server holding
 * the fixtures (WATCHDOG_FEED_URL, set through the Inspector's --config).
 */
import { execFile, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { sweptFiles } from '../tests/fixtures.ts'

const root = fileURLToPath(new URL('../', import.meta.url))
const bin = join(root, 'dist/index.js')
const inspector = join(root, 'node_modules/.bin/mcp-inspector')
let server: Server
let config: string

beforeAll(async () => {
  const files = sweptFiles()
  server = createServer((req, res) => {
    const name = /\/data\/(\w+)\.json$/.exec(req.url ?? '')?.[1] as keyof typeof files | undefined
    const body = name && files[name]
    if (!body) return void res.writeHead(404).end()
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  })
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r))
  const { port } = server.address() as { port: number }
  const dir = mkdtempSync(join(tmpdir(), 'watchdog-mcp-e2e-'))
  config = join(dir, 'mcp.json')
  writeFileSync(
    config,
    JSON.stringify({
      mcpServers: {
        watchdog: {
          command: process.execPath,
          args: [bin],
          env: { WATCHDOG_FEED_URL: `http://127.0.0.1:${port}/data/` },
        },
      },
    }),
  )
})
afterAll(() => new Promise<void>(r => server.close(() => r())))

// Async: the static feed server runs in this process, so a sync spawn would block it.
function inspect(...args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise(done =>
    execFile(
      inspector,
      ['--cli', '--config', config, '--server', 'watchdog', ...args],
      { env: { ...process.env, MCP_INSPECTOR_SECRET_STORE: 'memory' }, timeout: 60_000 },
      (err, stdout, stderr) => done({ code: err ? Number(err.code ?? 1) : 0, stdout, stderr }),
    ),
  )
}
/** The first JSON document on stdout. */
const json = (stdout: string) =>
  JSON.parse(stdout.slice(0, stdout.lastIndexOf('}') + 1).split('\n{"error"')[0]!)

describe('the built bin, through the Inspector CLI', () => {
  it('lists portable tool schemas', async () => {
    const r = await inspect('--method', 'tools/list', '--strict')
    expect(r.stderr).toContain('0 errors')
    expect(r.code).toBe(0)
  })

  it('answers sweep_status with the envelope', async () => {
    const r = await inspect(
      '--method',
      'tools/call',
      '--tool-name',
      'sweep_status',
      '--format',
      'json',
    )
    expect(r.code).toBe(0)
    const out = json(r.stdout).result.structuredContent
    expect(out).toMatchObject({
      collectedAt: '2026-11-26T07:05:00Z',
      stale: false,
      sample: false,
      feedUrl: expect.stringMatching(/^http:\/\/127\.0\.0\.1:\d+\/data\/$/),
    })
    expect(out.sources).toHaveLength(3)
  })

  it('answers get_threat and search_threats', async () => {
    const g = await inspect(
      ...['--method', 'tools/call', '--tool-name', 'get_threat'],
      ...['--tool-arg', 'id=CVE-2021-44228', '--format', 'json'],
    )
    expect(g.code).toBe(0)
    expect(json(g.stdout).result.structuredContent.threat).toMatchObject({
      id: 'CVE-2021-44228',
      exploited: true,
      fixCommands: [{ label: 'Maven' }, { label: expect.stringMatching(/^Gradle/) }],
    })
    const s = await inspect(
      ...['--method', 'tools/call', '--tool-name', 'search_threats'],
      ...['--tool-arg', 'limit=3', 'exploited=true', '--format', 'json'],
    )
    expect(s.code).toBe(0)
    expect(json(s.stdout).result.structuredContent).toMatchObject({
      total: 4,
      truncated: true,
      threats: [{ id: 'CVE-2021-44228' }, {}, {}],
    })
  })

  it('scans a fixture repo with scan_dependencies', async () => {
    const repo = mkdtempSync(join(tmpdir(), 'watchdog-mcp-repo-'))
    writeFileSync(
      join(repo, 'package.json'),
      JSON.stringify({ dependencies: { next: '14.1.0', 'left-pad': '1.3.0' } }),
    )
    writeFileSync(join(repo, 'Dockerfile'), 'FROM node:22\n')
    const paths = JSON.stringify([join(repo, 'package.json'), join(repo, 'Dockerfile')])
    const r = await inspect(
      ...['--method', 'tools/call', '--tool-name', 'scan_dependencies'],
      ...['--tool-arg', `paths=${paths}`, '--format', 'json'],
    )
    expect(r.code).toBe(0)
    const out = json(r.stdout).result.structuredContent
    expect(out.findings).toHaveLength(1)
    expect(out.findings[0]).toMatchObject({ cmd: 'npm install next@14.2.25' })
    expect(out.unparsed).toEqual([join(repo, 'Dockerfile')])
  })

  it('serves the check_repo prompt', async () => {
    const r = await inspect('--method', 'prompts/get', '--prompt-name', 'check_repo')
    expect(r.code).toBe(0)
    expect(r.stdout).toContain('scan_dependencies')
  })

  it('links get_threat to the Threat detail view', async () => {
    const r = await inspect('--method', 'tools/call', '--tool-name', 'get_threat', '--app-info')
    expect(r.code).toBe(0)
    expect(json(r.stdout)).toMatchObject({ hasApp: true, resourceUri: 'ui://watchdog/threat.html' })
  })

  it('links scan_dependencies to the Scan results view', async () => {
    const r = await inspect(
      ...['--method', 'tools/call', '--tool-name', 'scan_dependencies', '--app-info'],
    )
    expect(r.code).toBe(0)
    expect(json(r.stdout)).toMatchObject({ hasApp: true, resourceUri: 'ui://watchdog/scan.html' })
  })

  it.each(['search_threats', 'sweep_status'])('has no App for %s', async tool => {
    const r = await inspect('--method', 'tools/call', '--tool-name', tool, '--app-info')
    expect(r.code).toBe(2)
  })
})

describe('startup', () => {
  it('exits non-zero with a clear message on an invalid WATCHDOG_FEED_URL', () => {
    const r = spawnSync(process.execPath, [bin], {
      env: { ...process.env, WATCHDOG_FEED_URL: 'file:///etc/passwd' },
      encoding: 'utf8',
      input: '',
    })
    expect(r.status).not.toBe(0)
    expect(r.stderr).toContain('WATCHDOG_FEED_URL must use http or https')
  })
})
