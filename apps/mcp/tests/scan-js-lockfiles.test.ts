import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { connect, dataOf } from './harness.ts'

type Scan = { files: { path: string; format: string; deps: number }[]; unparsed: string[] }

describe('scan_dependencies paths, JavaScript lockfiles', () => {
  it('reads yarn.lock, pnpm-lock.yaml and bun.lock, and never bun.lockb', async () => {
    const repo = mkdtempSync(join(tmpdir(), 'watchdog-scan-js-'))
    const put = (path: string, body: string) => {
      mkdirSync(join(repo, path, '..'), { recursive: true })
      writeFileSync(join(repo, path), body)
    }
    put('yarn.lock', '# yarn lockfile v1\n\nlodash@^4.17.15:\n  version "4.17.20"\n')
    put(
      'web/pnpm-lock.yaml',
      "lockfileVersion: '9.0'\n\npackages:\n\n  lodash@4.17.20:\n    resolution: {integrity: x}\n",
    )
    put(
      'tools/bun.lock',
      '{\n  "lockfileVersion": 1,\n  "workspaces": { "": {} },\n  "packages": {\n    "lodash": ["lodash@4.17.20", "", {}, "x"],\n  },\n}\n',
    )
    put('tools/bun.lockb', '\u0000bun-lockfile-format-v0\u0000')
    const reads: string[] = []
    const { client } = await connect({
      cwd: repo,
      readFile: (p: string) => (reads.push(p), readFile(p, 'utf8')),
    })
    const r = await client.callTool({
      name: 'scan_dependencies',
      arguments: {
        paths: ['yarn.lock', 'web/pnpm-lock.yaml', 'tools/bun.lock', 'tools/bun.lockb'],
      },
    })
    const s = dataOf<Scan>(r)
    expect(s.files).toEqual([
      { path: 'yarn.lock', format: 'yarn.lock', deps: 1 },
      { path: 'web/pnpm-lock.yaml', format: 'pnpm-lock.yaml', deps: 1 },
      { path: 'tools/bun.lock', format: 'bun.lock', deps: 1 },
    ])
    expect(s.unparsed).toEqual(['tools/bun.lockb'])
    expect(reads.some(p => p.endsWith('bun.lockb'))).toBe(false)
  })
})
