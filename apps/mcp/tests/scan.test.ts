import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Client } from '@modelcontextprotocol/client'
import type { Threat } from '@watchdog-sec/core'
import { seedThreats } from '@watchdog-sec/core/testing'
import { beforeAll, describe, expect, it } from 'vitest'
import { USER_AGENT } from '../src/config.ts'
import { connect, dataOf, fakeFeed, sweptFiles, textOf } from './harness.ts'

const SECRET = 'do-not-echo-0xC0FFEE'
let repo: string

beforeAll(() => {
  repo = mkdtempSync(join(tmpdir(), 'watchdog-scan-'))
  const put = (path: string, body: string) => {
    mkdirSync(join(repo, path, '..'), { recursive: true })
    writeFileSync(join(repo, path), body)
  }
  put(
    'package-lock.json',
    JSON.stringify({
      lockfileVersion: 3,
      packages: {
        '': {},
        'node_modules/next': { version: '14.1.0' },
        'node_modules/follow-redirects': { version: '1.15.5' },
        'node_modules/left-pad': { version: '1.3.0' },
      },
    }),
  )
  put(
    'services/api/pom.xml',
    '<project><dependencies><dependency><groupId>org.apache.logging.log4j</groupId><artifactId>log4j-core</artifactId><version>2.14.1</version></dependency></dependencies></project>',
  )
  put('tools/go.mod', 'module example.com/tools\n\ngo 1.22.3\n')
  put(
    'app.csproj',
    '<Project Sdk="Microsoft.NET.Sdk"><ItemGroup><PackageReference Include="Newtonsoft.Json" Version="12.0.3" /></ItemGroup></Project>',
  )
  put('Dockerfile', `FROM node:22\nENV TOKEN=${SECRET}\n`)
  put('broken/package.json', `{ "dependencies": { "x": "${SECRET}"`)
})

const PATHS = [
  'package-lock.json',
  'services/api/pom.xml',
  'tools/go.mod',
  'app.csproj',
  'Dockerfile',
  'broken/package.json',
  'missing/requirements.txt',
]

type Scan = {
  files: { path: string; format: string; deps: number }[]
  findings: {
    dep: { name: string; version: string; eco: string }
    file: string
    threats: { id: string }[]
    target: string
    cmd: string
  }[]
  osv: { dep: { name: string }; file: string; ids: string[] }[]
  osvError?: string
  unparsed: string[]
  truncated: boolean
}
const scan = (client: Client, args: Record<string, unknown>) =>
  client.callTool({ name: 'scan_dependencies', arguments: args })

/** Records every file the server reads. */
function spyRead() {
  const reads: string[] = []
  return { reads, readFile: (p: string) => (reads.push(p), readFile(p, 'utf8')) }
}

describe('scan_dependencies on a repo', () => {
  it('reads the dependency files, relative to cwd, and gives findings in Risk order', async () => {
    const spy = spyRead()
    const { client } = await connect({ cwd: repo, readFile: spy.readFile })
    const r = await scan(client, { paths: PATHS })
    const s = dataOf<Scan>(r)
    expect(s.files).toEqual([
      { path: 'package-lock.json', format: 'package-lock.json', deps: 3 },
      { path: 'services/api/pom.xml', format: 'pom.xml', deps: 1 },
      { path: 'tools/go.mod', format: 'go.mod', deps: 1 },
      { path: 'app.csproj', format: '*.csproj', deps: 1 },
    ])
    expect(s.findings.map(f => [f.dep.name, f.file])).toEqual([
      ['org.apache.logging.log4j:log4j-core', 'services/api/pom.xml'],
      // Exploit likelihood of at least 10% ranks next (9.1) above stdlib (9.8): Scan has no Mine
      ['next', 'package-lock.json'],
      ['stdlib', 'tools/go.mod'],
      ['follow-redirects', 'package-lock.json'],
    ])
    expect(s.findings[0]).toMatchObject({
      target: '2.17.1',
      cmd: 'mvn versions:use-dep-version -Dincludes=org.apache.logging.log4j:log4j-core -DdepVersion=2.17.1 -DforceVersion=true',
    })
    expect(s.findings[1]!.cmd).toBe('npm install next@14.2.25')
    expect(s.findings[2]!.cmd).toBe('go mod edit -toolchain=go1.22.4')
    expect(s.unparsed).toEqual(['Dockerfile', 'broken/package.json', 'missing/requirements.txt'])
    expect(s.truncated).toBe(false)
    expect(textOf(r)).toContain(
      '1. org.apache.logging.log4j:log4j-core 2.14.1 (Maven) → 1 Threat, top CVE-2021-44228 10.0 Exploited · fix: mvn versions:use-dep-version',
    )
    expect(textOf(r)).toContain(
      'Skipped: Dockerfile (not a Scan format), broken/package.json (not parseable), missing/requirements.txt (not found).',
    )
  })

  it('accepts absolute paths', async () => {
    const { client } = await connect({ cwd: tmpdir() })
    const s = dataOf<Scan>(await scan(client, { paths: [join(repo, 'tools/go.mod')] }))
    expect(s.findings.map(f => f.dep.name)).toEqual(['stdlib'])
  })

  it('never opens a file whose name is not a Scan format', async () => {
    const spy = spyRead()
    const { client } = await connect({ cwd: repo, readFile: spy.readFile })
    await scan(client, { paths: PATHS })
    expect(spy.reads.some(p => p.endsWith('Dockerfile'))).toBe(false)
    expect(spy.reads).toHaveLength(6)
  })

  it('never puts file contents in its answer', async () => {
    const { client } = await connect({ cwd: repo })
    const r = await scan(client, { paths: PATHS })
    expect(JSON.stringify(r)).not.toContain(SECRET)
    const pasted = await scan(client, {
      contents: [{ fileName: 'package.json', text: `{ "x": "${SECRET}"` }],
    })
    expect(JSON.stringify(pasted)).not.toContain(SECRET)
    expect(dataOf<Scan>(pasted).unparsed).toEqual(['package.json'])
  })

  it('says so when a fix has no known version', async () => {
    const threats = seedThreats.items.map((t: Threat) =>
      t.pkg === 'follow-redirects' ? { ...t, fixed: 'See the advisory' } : t,
    )
    const { client } = await connect({ cwd: repo, feed: fakeFeed(sweptFiles(undefined, threats)) })
    const r = await scan(client, { paths: ['package-lock.json'] })
    expect(dataOf<Scan>(r).findings.at(-1)).toMatchObject({ target: '', cmd: '' })
    expect(textOf(r)).toMatch(/follow-redirects 1\.15\.5 \(npm\) → .* · fix: none known/)
  })

  it('reads pasted contents, sniffing the format', async () => {
    const { client } = await connect()
    const r = await scan(client, {
      contents: [{ text: readFileSync(join(repo, 'package-lock.json'), 'utf8') }],
    })
    expect(dataOf<Scan>(r).files).toEqual([
      { path: 'contents[0]', format: 'package-lock.json', deps: 3 },
    ])
  })

  it('says Clean when nothing matches', async () => {
    const { client } = await connect()
    const r = await scan(client, {
      contents: [{ fileName: 'package.json', text: '{"dependencies":{"left-pad":"1.3.0"}}' }],
    })
    expect(dataOf<Scan>(r).findings).toEqual([])
    expect(textOf(r)).toContain("Clean: no dependency matches a Threat in watchdog's feed.")
  })
})

describe('scan_dependencies arguments', () => {
  it('needs exactly one of paths or contents', async () => {
    const { client } = await connect()
    for (const args of [{}, { paths: ['a'], contents: [{ text: '{}' }] }]) {
      const r = await scan(client, args)
      expect(r.isError).toBe(true)
      expect(textOf(r)).toContain('Pass exactly one of `paths`')
    }
  })
})

describe('scan_dependencies with OSV.dev', () => {
  function withOsv(answer: (body: { queries: { package: { name: string } }[] }) => Response) {
    const feed = fakeFeed()
    const sent: { body: string; userAgent: string | null }[] = []
    const base = feed.fetch
    feed.fetch = (async (url: URL | string, init?: RequestInit) => {
      if (!String(url).startsWith('https://api.osv.dev/')) return base(url, init)
      const body = String(init?.body)
      sent.push({ body, userAgent: new Headers(init?.headers).get('user-agent') })
      return answer(JSON.parse(body))
    }) as typeof fetch
    return { feed, sent }
  }

  it('is off by default', async () => {
    const { feed, sent } = withOsv(() => Response.json({ results: [] }))
    const { client } = await connect({ cwd: repo, feed })
    await scan(client, { paths: ['package-lock.json'] })
    expect(sent).toHaveLength(0)
  })

  it("lists only what watchdog didn't flag, sending the User-Agent", async () => {
    const { feed, sent } = withOsv(({ queries }) =>
      Response.json({ results: queries.map(() => ({ vulns: [{ id: 'GHSA-aaaa-bbbb-cccc' }] })) }),
    )
    const { client } = await connect({ cwd: repo, feed })
    const s = dataOf<Scan>(await scan(client, { paths: ['package-lock.json'], checkOsv: true }))
    expect(s.osv).toEqual([
      {
        dep: { name: 'left-pad', version: '1.3.0', eco: 'npm' },
        file: 'package-lock.json',
        ids: ['GHSA-aaaa-bbbb-cccc'],
      },
    ])
    expect(sent[0]!.userAgent).toBe(USER_AGENT)
    expect(Object.keys(JSON.parse(sent[0]!.body).queries[0]).sort()).toEqual(['package', 'version'])
  })

  it('reports a failure as osvError, and the Scan still succeeds', async () => {
    const { feed } = withOsv(() => new Response('', { status: 503 }))
    const { client } = await connect({ cwd: repo, feed })
    const r = await scan(client, { paths: ['package-lock.json'], checkOsv: true })
    expect(r.isError).toBeFalsy()
    expect(dataOf<Scan>(r)).toMatchObject({ osvError: 'OSV.dev answered 503', osv: [] })
    expect(dataOf<Scan>(r).findings).toHaveLength(2)
    expect(textOf(r)).toContain('⚠ The OSV.dev check failed (OSV.dev answered 503)')
  })
})

describe('scan_dependencies limits', () => {
  it('keeps the top 100 of 150 findings and stays under the size limits', async () => {
    const base = seedThreats.items.find((t: Threat) => t.pkg === 'follow-redirects')!
    const threats: Threat[] = Array.from({ length: 150 }, (_, i) => ({
      ...base,
      id: `CVE-2026-${20000 + i}`,
      title: `Request smuggling in pkg-${i}, through a long and descriptive advisory title`,
      pkg: `pkg-${i}`,
      product: `npm · pkg-${i}`,
      cvss: 7 + (i % 30) / 10,
      exploited: i % 7 === 0,
    }))
    const dependencies = Object.fromEntries(threats.map(t => [t.pkg, '1.0.0']))
    const { client } = await connect({ feed: fakeFeed(sweptFiles(undefined, threats)) })
    const r = await scan(client, {
      contents: [{ fileName: 'package.json', text: JSON.stringify({ dependencies }) }],
    })
    const s = dataOf<Scan>(r)
    expect(s.findings).toHaveLength(100)
    expect(s.truncated).toBe(true)
    const exploited = s.findings.findIndex(
      f => !threats.find(t => t.id === f.threats[0]!.id)!.exploited,
    )
    expect(exploited).toBe(22) // all 22 Exploited ones come first
    expect(textOf(r)).toContain('50 more findings left out')
    expect(textOf(r).length).toBeLessThan(40_000)
    expect(JSON.stringify(r).length).toBeLessThan(150_000)
  })
})

describe('check_repo', () => {
  it('tells the agent how to check the repo', async () => {
    const { client } = await connect()
    const p = await client.getPrompt({ name: 'check_repo', arguments: { path: 'services' } })
    const text = (p.messages[0]!.content as { text: string }).text
    expect(text).toContain('under `services`')
    expect(text).toContain('`gradle.lockfile`')
    expect(text).toContain('Skip `node_modules`, `vendor` and `.git`')
    expect(text).toContain('Call `scan_dependencies` once')
    expect(text).not.toContain('checkOsv: true')
    expect(text).toContain('Call `get_threat` only for the Exploited findings')
    expect(text).toContain('Do not edit any file unless I ask you to.')
    const osv = await client.getPrompt({ name: 'check_repo', arguments: { checkOsv: 'true' } })
    expect((osv.messages[0]!.content as { text: string }).text).toContain('`checkOsv: true`')
  })
})

describe('scan_dependencies on a Python repo', () => {
  it('reads poetry.lock, uv.lock and Pipfile.lock by name', async () => {
    const py = mkdtempSync(join(tmpdir(), 'watchdog-scan-py-'))
    const pkg = (name: string, version: string) =>
      `[[package]]\nname = "${name}"\nversion = "${version}"\n`
    writeFileSync(
      join(py, 'poetry.lock'),
      `${pkg('django', '4.2.7')}\n[metadata]\nlock-version = "2.0"\n`,
    )
    writeFileSync(
      join(py, 'uv.lock'),
      `version = 1\nrequires-python = ">=3.11"\n\n${pkg('django', '4.2.7')}`,
    )
    writeFileSync(
      join(py, 'Pipfile.lock'),
      JSON.stringify({ _meta: {}, default: { django: { version: '==4.2.7' } }, develop: {} }),
    )
    const { client } = await connect({ cwd: py })
    const s = dataOf<Scan>(
      await scan(client, { paths: ['poetry.lock', 'uv.lock', 'Pipfile.lock'] }),
    )
    expect(s.files).toEqual([
      { path: 'poetry.lock', format: 'poetry.lock', deps: 1 },
      { path: 'uv.lock', format: 'uv.lock', deps: 1 },
      { path: 'Pipfile.lock', format: 'Pipfile.lock', deps: 1 },
    ])
    expect(s.unparsed).toEqual([])
  })
})

describe('scan_dependencies on a repo with SBOMs', () => {
  it('reads files with SBOM names, and skips one that is not an SBOM', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'watchdog-scan-sbom-'))
    const bom = (purl: string) =>
      JSON.stringify({ bomFormat: 'CycloneDX', specVersion: '1.5', components: [{ purl }] })
    writeFileSync(join(dir, 'bom.json'), bom('pkg:npm/next@14.1.0'))
    writeFileSync(join(dir, 'app.cdx.json'), bom('pkg:deb/debian/libc6@2.36'))
    writeFileSync(join(dir, 'image.sbom.json'), bom('pkg:cargo/tokio@1.37.0'))
    mkdirSync(join(dir, 'fake'))
    writeFileSync(join(dir, 'fake', 'bom.json'), `{ "dependencies": { "x": "${SECRET}" } }`)
    const { client } = await connect({ cwd: dir })
    const s = dataOf<Scan & { notChecked: unknown[] }>(
      await scan(client, {
        paths: ['bom.json', 'app.cdx.json', 'image.sbom.json', 'fake/bom.json'],
      }),
    )
    expect(s.files).toEqual([
      { path: 'bom.json', format: 'CycloneDX', deps: 1 },
      { path: 'app.cdx.json', format: 'CycloneDX', deps: 0 },
      { path: 'image.sbom.json', format: 'CycloneDX', deps: 1 },
    ])
    expect(s.findings.map(f => [f.dep.name, f.file, f.cmd])).toContainEqual([
      'next',
      'bom.json',
      expect.stringContaining('npm install next@'),
    ])
    expect(s.notChecked).toEqual([{ file: 'app.cdx.json', count: 1, reasons: { deb: 1 } }])
    expect(s.unparsed).toEqual(['fake/bom.json'])
  })
})
