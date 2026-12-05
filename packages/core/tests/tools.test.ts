import { describe, expect, it } from 'vitest'
import { seedReports, seedThreats } from '../src/testing/index.ts'
import { dispatch, type SweepData } from '../src/tools/index.ts'
import type { Threat } from '../src/types.ts'

const COLLECTED_AT = '2026-11-26T07:05:00Z'
const FEED_URL = 'https://tinesoft.github.io/watchdog/data/'

function sweep(over: Partial<SweepData> = {}): SweepData {
  return {
    threats: seedThreats.items,
    reports: seedReports.items,
    status: {
      collectedAt: COLLECTED_AT,
      sources: [
        { id: 'nvd', ok: true, count: 812 },
        { id: 'cisa-kev', ok: false, count: 0, error: 'HTTP 503' },
      ],
    },
    collectedAt: COLLECTED_AT,
    sample: false,
    stale: false,
    feedUrl: FEED_URL,
    now: new Date('2026-11-26T10:05:00Z'),
    ...over,
  }
}

describe('sweep_status', () => {
  it('gives the envelope, the next Sweep and each Source', () => {
    const r = dispatch('sweep_status', {}, sweep())
    expect(r).toEqual({
      structured: {
        collectedAt: COLLECTED_AT,
        stale: false,
        overdue: false,
        sample: false,
        feedUrl: FEED_URL,
        nextSweep: '2026-11-26T17:23:00.000Z',
        sources: [
          { id: 'nvd', ok: true, count: 812 },
          { id: 'cisa-kev', ok: false, count: 0, error: 'HTTP 503' },
        ],
      },
      text: 'Last Sweep 3 h ago (2026-11-26T07:05:00Z). Next in 7h18.\n1/2 Sources ok; failed: cisa-kev (HTTP 503)',
    })
  })
})

describe('get_threat', () => {
  it('returns the full Threat, matched case-insensitively, with its Field reports', () => {
    const r = dispatch('get_threat', { id: 'cve-2024-3094' }, sweep())
    if ('error' in r) throw new Error(r.error)
    expect(r.structured.threat).toMatchObject({
      id: 'CVE-2024-3094',
      url: 'https://tinesoft.github.io/watchdog/#CVE-2024-3094',
      reports: [
        {
          lab: 'Kaspersky Securelist',
          title: 'The xz backdoor story',
          date: '2024-04',
          url: 'https://securelist.com/',
        },
      ],
    })
    expect(r.structured.threat).not.toHaveProperty('mine')
    expect(r.text).toContain('Field reports (1):')
  })

  it('says when the feed does not list the id, and hints at the CVE', () => {
    const r = dispatch('get_threat', { id: 'GHSA-xxxx' }, sweep())
    expect(r).toMatchObject({
      structured: { threat: null },
      text: "watchdog's feed doesn't list GHSA-xxxx.\nwatchdog keys Threats by CVE where one exists; try the CVE.",
    })
  })

  it('sets mine from a given stack, and names a foreign feed in the footer', () => {
    const r = dispatch(
      'get_threat',
      { id: 'CVE-2024-3094', stack: ['xz'] },
      sweep({ feedUrl: 'https://example.org/data/' }),
    )
    expect(r).toMatchObject({
      structured: { threat: { mine: true, url: 'https://example.org/#CVE-2024-3094' } },
    })
    expect('text' in r && r.text.endsWith('\nFeed: example.org')).toBe(true)
  })
})

describe('Threat outputs with an Exploit likelihood', () => {
  const threat = (id: string) => {
    const r = dispatch('get_threat', { id }, sweep())
    if ('error' in r) throw new Error(r.error)
    return { threat: r.structured.threat!, text: r.text }
  }

  it('gives a scored Threat its estimate, and says it after the CVSS', () => {
    const r = threat('CVE-2023-4863')
    expect(r.threat.epss).toEqual({ score: 0.2716, percentile: 0.9655 })
    expect(r.text).toMatch(/^CVE-2023-4863 · 8\.8 high · exploit likelihood 27% · Exploited · /)
  })

  it('says under 1% rather than 0% for a tiny estimate', () => {
    expect(threat('CVE-2024-28849').text).toContain(' · exploit likelihood <1% · ')
  })

  it('gives an unscored Threat neither the field nor the phrase', () => {
    const r = threat('CVE-2025-32711')
    expect(r.threat).not.toHaveProperty('epss')
    expect(r.text).not.toContain('exploit likelihood')
  })
})

describe('Threat outputs with a versioned Stack', () => {
  const threat = (id: string, stack?: string[]) => {
    const r = dispatch('get_threat', { id, ...(stack ? { stack } : {}) }, sweep())
    if ('error' in r) throw new Error(r.error)
    return { threat: r.structured.threat!, text: r.text }
  }

  it('gives an affected version and its upgrade target on its major', () => {
    const r = threat('CVE-2025-29927', ['next@15.1.0'])
    expect(r.threat).toMatchObject({
      mine: true,
      unconfirmed: false,
      stackVersions: [{ entry: 'next@15.1.0', verdict: 'affected', fixTarget: '15.2.3' }],
    })
    expect(r.text).toContain(' · Mine · next@15.1.0 affected, upgrade to 15.2.3 · ')
  })

  it('says when no fix is listed on an affected version’s major', () => {
    const r = threat('CVE-2025-29927', ['next@11.1.4'])
    expect(r.threat.stackVersions).toEqual([
      { entry: 'next@11.1.4', verdict: 'affected', fixTarget: null },
    ])
    expect(r.text).toContain('next@11.1.4 affected, no fix on 11.x yet')
  })

  it('clears a Threat a version is outside of', () => {
    const r = threat('CVE-2025-29927', ['next@10.0.0'])
    expect(r.threat).toMatchObject({
      mine: false,
      unconfirmed: false,
      stackVersions: [{ entry: 'next@10.0.0', verdict: 'not affected' }],
    })
    expect(r.threat.stackVersions![0]).not.toHaveProperty('fixTarget')
    expect(r.text).toContain('next@10.0.0 not affected')
    expect(r.text).not.toContain('Mine')
  })

  it('keeps a Threat Mine and Unconfirmed when its range can’t be read, or the name isn’t its package', () => {
    const ssh = threat('CVE-2024-6387', ['openssh@9.6p1'])
    expect(ssh.threat).toMatchObject({
      mine: true,
      unconfirmed: true,
      stackVersions: [{ entry: 'openssh@9.6p1', verdict: 'unconfirmed', reason: 'range' }],
    })
    expect(ssh.text).toContain(
      ' · Mine · Unconfirmed · openssh@9.6p1 unconfirmed, its affected versions can’t be compared with it · ',
    )

    const log4j = threat('CVE-2021-44228', ['log4j@2.14.1'])
    expect(log4j.threat).toMatchObject({
      mine: true,
      unconfirmed: true,
      stackVersions: [{ entry: 'log4j@2.14.1', verdict: 'unconfirmed', reason: 'name' }],
    })
    expect(log4j.text).toContain(
      'log4j@2.14.1 unconfirmed, matched by name but the package is org.apache.logging.log4j:log4j-core',
    )
  })

  it('lists plain entries as Mine with no version items, and gives none of it without a Stack', () => {
    expect(threat('CVE-2025-29927', ['next', 'xz@5.6.1']).threat).toMatchObject({
      mine: true,
      unconfirmed: false,
      stackVersions: [],
    })
    const none = threat('CVE-2025-29927').threat
    for (const k of ['mine', 'unconfirmed', 'stackVersions']) expect(none).not.toHaveProperty(k)
  })

  it('refuses a `stack` with an invalid entry, naming it, as the add box does', () => {
    const cases: [string, string][] = [
      ['next@7.x', 'A version must be exact'],
      ['next@latest', 'A version must be exact'],
      ['next@^15.1', 'A version must be exact'],
      ['next@', 'Add the version you run after the @, like next@15.1.0.'],
    ]
    for (const [entry, why] of cases) {
      for (const r of [
        dispatch('get_threat', { id: 'CVE-2025-29927', stack: ['xz', entry] }, sweep()),
        dispatch('search_threats', { stack: [entry] }, sweep()),
      ]) {
        expect(r).toEqual({ error: expect.stringContaining(`Can't use ${entry} in \`stack\`: `) })
        expect('error' in r && r.error).toContain(why)
      }
    }
  })

  it('carries the verdicts in search_threats, and `mine` filters by them', () => {
    const r = dispatch(
      'search_threats',
      { stack: ['next@10.0.0', 'openssh@9.6p1'], mine: true },
      sweep(),
    )
    if ('error' in r) throw new Error(r.error)
    expect(r.structured.threats).toEqual([
      expect.objectContaining({
        id: 'CVE-2024-6387',
        mine: true,
        unconfirmed: true,
        stackVersions: [{ entry: 'openssh@9.6p1', verdict: 'unconfirmed', reason: 'range' }],
      }),
    ])
    const all = dispatch('search_threats', { package: 'next', stack: ['next@10.0.0'] }, sweep())
    if ('error' in all) throw new Error(all.error)
    expect(all.structured.threats[0]).toMatchObject({
      mine: false,
      unconfirmed: false,
      stackVersions: [{ entry: 'next@10.0.0', verdict: 'not affected' }],
    })
    const plain = dispatch('search_threats', { package: 'next' }, sweep())
    if ('error' in plain) throw new Error(plain.error)
    expect(plain.structured.threats[0]).not.toHaveProperty('stackVersions')
  })
})

describe('search_threats', () => {
  const ids = (r: ReturnType<typeof dispatch<'search_threats'>>) =>
    'structured' in r ? r.structured.threats.map(t => t.id) : r.error

  it('ranks by Risk, pages, and says how to get the rest', () => {
    const r = dispatch('search_threats', { limit: 3 }, sweep())
    expect(ids(r)).toEqual(['CVE-2021-44228', 'CVE-2024-4577', 'CVE-2023-4863'])
    expect(r).toMatchObject({ structured: { total: 13, offset: 0, truncated: true } })
    expect('text' in r && r.text.split('\n')).toEqual([
      '13 Threats match; 1–3 in Risk order:',
      'CVE-2021-44228 · 10.0 critical · exploit likelihood 94% · Exploited · Maven org.apache.logging.log4j:log4j-core · fixed 2.17.1 (Java 8+) · Log4Shell: JNDI lookup remote code execution',
      expect.stringMatching(/^CVE-2024-4577 · /),
      expect.stringMatching(/^CVE-2023-4863 · /),
      '10 more: call again with offset=3.',
    ])
  })

  it('combines filters, and lets Mine count in the Risk order when a Stack is given', () => {
    expect(ids(dispatch('search_threats', { ecosystem: 'NPM', package: 'Next' }, sweep()))).toEqual(
      ['CVE-2025-29927'],
    )
    expect(ids(dispatch('search_threats', { publishedSince: '2025-06-02' }, sweep()))).toEqual([])
    const mine = dispatch('search_threats', { stack: ['next'], exploited: false }, sweep())
    expect(ids(mine)[0]).toBe('CVE-2025-29927')
  })

  it('asks for `stack` when `mine` comes without one', () => {
    expect(dispatch('search_threats', { mine: true }, sweep())).toEqual({
      error:
        "`mine` needs the user's Stack: pass `stack` with their Stack entries, or drop `mine`.",
    })
  })

  it('rejects input its schema refuses', () => {
    expect(dispatch('search_threats', { limit: 101 }, sweep())).toMatchObject({
      error: expect.stringContaining('limit'),
    })
  })
})

describe('scan_dependencies', () => {
  const lock = JSON.stringify({
    lockfileVersion: 3,
    packages: {
      '': {},
      'node_modules/next': { version: '14.1.0' },
      'node_modules/left-pad': { version: '1.3.0' },
    },
  })
  const pom =
    '<project><dependencies><dependency><groupId>org.apache.logging.log4j</groupId><artifactId>log4j-core</artifactId><version>2.14.1</version></dependency></dependencies></project>'

  it('Scans files passed inline, with no network, and gives a fix plan in Risk order', () => {
    const r = dispatch(
      'scan_dependencies',
      {
        contents: [
          { fileName: 'package-lock.json', text: lock },
          { fileName: 'pom.xml', text: pom },
          { text: '{ broken' },
        ],
      },
      sweep(),
    )
    if ('error' in r) throw new Error(r.error)
    expect(r.structured.files).toEqual([
      { path: 'package-lock.json', format: 'package-lock.json', deps: 2 },
      { path: 'pom.xml', format: 'pom.xml', deps: 1 },
    ])
    expect(r.structured.findings.map(f => [f.dep.name, f.file, f.cmd])).toEqual([
      [
        'org.apache.logging.log4j:log4j-core',
        'pom.xml',
        'mvn versions:use-dep-version -Dincludes=org.apache.logging.log4j:log4j-core -DdepVersion=2.17.1 -DforceVersion=true',
      ],
      ['next', 'package-lock.json', 'npm install next@14.2.25'],
    ])
    expect(r.structured).toMatchObject({ osv: [], unparsed: ['contents[2]'], truncated: false })
    expect(r.text).toContain('Scanned 2 files, 3 dependencies.')
    expect(r.text).toContain('Skipped: contents[2] (not parseable).')
  })

  it('asks for exactly one of paths or contents', () => {
    expect(dispatch('scan_dependencies', {}, sweep())).toEqual({
      error:
        'Pass exactly one of `paths` (files the server reads, preferred) or `contents` (files inline).',
    })
  })

  it('reads no paths and asks no OSV.dev: those need I/O the caller does', () => {
    expect(dispatch('scan_dependencies', { paths: ['package-lock.json'] }, sweep())).toMatchObject({
      error: expect.stringContaining('`contents`'),
    })
    expect(
      dispatch('scan_dependencies', { contents: [{ text: lock }], checkOsv: true }, sweep()),
    ).toMatchObject({ error: expect.stringContaining('OSV.dev') })
  })
})

describe('scan_dependencies: Python lockfiles', () => {
  const pyThreat = (id: string, pkg: string, affected: string, fixed: string): Threat => ({
    id,
    title: `${pkg} flaw`,
    summary: '',
    cvss: 8.1,
    severity: 'high',
    published: '2026-11-01',
    product: pkg,
    exploited: false,
    category: 'packages',
    threat: 'bug',
    eco: 'PyPI',
    pkg,
    affected,
    fixed,
    kevAction: null,
  })
  const threats = [
    pyThreat('CVE-2026-0001', 'django', '< 4.2.10', '4.2.10'),
    pyThreat('CVE-2026-0002', 'typing-extensions', '< 4.9.0', '4.9.0'),
    pyThreat('CVE-2026-0003', 'my-app', '< 9.0.0', '9.0.0'),
  ]
  const scan = (contents: { fileName?: string; text: string }[]) => {
    const r = dispatch('scan_dependencies', { contents }, sweep({ threats }))
    if ('error' in r) throw new Error(r.error)
    return r.structured
  }
  const found = (s: ReturnType<typeof scan>) =>
    s.findings.map(f => [f.dep.name, f.dep.version, f.cmd])

  const POETRY = `# This file is automatically @generated by Poetry 1.8.2 and should not be changed by hand.

[[package]]
name = "Django"
version = "4.2.7"
description = "A high-level Python web framework"
optional = false
python-versions = ">=3.8"
files = [
    {file = "Django-4.2.7-py3-none-any.whl", hash = "sha256:abc"},
]

[package.dependencies]
asgiref = ">=3.6.0,<4"

[[package]]
name = "typing_extensions"
version = "4.8.0"
description = "Backported type hints"
optional = false
python-versions = ">=3.8"

[metadata]
lock-version = "2.0"
python-versions = "^3.11"
content-hash = "deadbeef"
`
  const UV = `version = 1
revision = 2
requires-python = ">=3.11"

[[package]]
name = "django"
version = "4.2.7"
source = { registry = "https://pypi.org/simple" }
dependencies = [
    { name = "asgiref" },
]
sdist = { url = "https://files.pythonhosted.org/django-4.2.7.tar.gz", hash = "sha256:abc", size = 1 }

[[package]]
name = "my-app"
version = "0.1.0"
source = { editable = "." }
dependencies = [
    { name = "django" },
]

[[package]]
name = "typing-extensions"
version = "4.8.0"
source = { registry = "https://pypi.org/simple" }
`
  const PIPFILE_LOCK = JSON.stringify({
    _meta: { hash: { sha256: 'abc' }, 'pipfile-spec': 6, requires: { python_version: '3.11' } },
    default: { django: { hashes: ['sha256:abc'], index: 'pypi', version: '==4.2.7' } },
    develop: { typing_extensions: { hashes: [], version: '==4.8.0' } },
  })

  it('Scans poetry.lock, by name and by content, and suggests poetry add', () => {
    for (const fileName of ['poetry.lock', undefined]) {
      const s = scan([{ fileName, text: POETRY }])
      expect(s.files).toEqual([{ path: fileName ?? 'contents[0]', format: 'poetry.lock', deps: 2 }])
      expect(found(s)).toEqual([
        ['django', '4.2.7', 'poetry add django@4.2.10'],
        ['typing-extensions', '4.8.0', 'poetry add typing-extensions@4.9.0'],
      ])
    }
  })

  it('Scans uv.lock, by name and by content, leaving the project itself out, and suggests uv add', () => {
    for (const fileName of ['uv.lock', undefined]) {
      const s = scan([{ fileName, text: UV }])
      expect(s.files).toEqual([{ path: fileName ?? 'contents[0]', format: 'uv.lock', deps: 2 }])
      expect(found(s)).toEqual([
        ['django', '4.2.7', 'uv add django==4.2.10'],
        ['typing-extensions', '4.8.0', 'uv add typing-extensions==4.9.0'],
      ])
    }
  })

  it('Scans Pipfile.lock default and develop packages, by name and by content, and suggests pipenv install', () => {
    for (const fileName of ['Pipfile.lock', undefined]) {
      const s = scan([{ fileName, text: PIPFILE_LOCK }])
      expect(s.files).toEqual([
        { path: fileName ?? 'contents[0]', format: 'Pipfile.lock', deps: 2 },
      ])
      expect(found(s)).toEqual([
        ['django', '4.2.7', 'pipenv install django==4.2.10'],
        ['typing-extensions', '4.8.0', 'pipenv install typing-extensions==4.9.0'],
      ])
    }
  })

  it('still reads Cargo.lock as Rust, and reports a broken Python lockfile as not parseable', () => {
    const s = scan([
      {
        text: 'version = 3\n\n[[package]]\nname = "tokio"\nversion = "1.37.0"\nsource = "registry+https://github.com/rust-lang/crates.io-index"\n',
      },
      { fileName: 'Pipfile.lock', text: '{ broken' },
    ])
    expect(s.files).toEqual([{ path: 'contents[0]', format: 'Cargo.lock', deps: 1 }])
    expect(s.unparsed).toEqual(['Pipfile.lock'])
  })
})

describe('scan_dependencies: Unconfirmed', () => {
  const npmThreat = (id: string, pkg: string, affected: string | null, cvss = 7.5): Threat => ({
    id,
    title: `${pkg} flaw`,
    summary: '',
    cvss,
    severity: 'high',
    published: '2026-11-01',
    product: pkg,
    exploited: false,
    category: 'packages',
    threat: 'bug',
    eco: 'npm',
    pkg,
    affected,
    fixed: `${id} fixed text`,
    kevAction: null,
  })
  const lockOf = (deps: Record<string, string>) =>
    JSON.stringify({
      lockfileVersion: 3,
      packages: {
        '': {},
        ...Object.fromEntries(
          Object.entries(deps).map(([n, v]) => [`node_modules/${n}`, { version: v }]),
        ),
      },
    })
  const scan = (threats: Threat[], deps: Record<string, string>) => {
    const r = dispatch(
      'scan_dependencies',
      { contents: [{ fileName: 'package-lock.json', text: lockOf(deps) }] },
      sweep({ threats }),
    )
    if ('error' in r) throw new Error(r.error)
    return r
  }

  it('confirms a finding when a recognised clause covers the version, even next to unreadable text', () => {
    const r = scan([npmThreat('CVE-2026-1001', 'acme', '< 2.0.0, Cloud service')], {
      acme: '1.0.0',
    })
    expect(r.structured.findings.map(f => [f.dep.name, f.threats.map(t => t.id)])).toEqual([
      ['acme', ['CVE-2026-1001']],
    ])
    expect(r.structured.unconfirmed).toEqual([])
  })

  it('makes a Threat Unconfirmed when its affected text is missing or partly unreadable and nothing readable covers the version', () => {
    const r = scan(
      [
        npmThreat('CVE-2026-1002', 'acme', null, 5.0),
        npmThreat('CVE-2026-1003', 'acme', '>= 3.0.0, Most HTTP/2 implementations', 9.0),
        npmThreat('CVE-2026-1004', 'other', 'Cloud service'),
      ],
      { acme: '1.0.0', other: '2.0.0' },
    )
    expect(r.structured.findings).toEqual([])
    expect(
      r.structured.unconfirmed.map(u => [u.dep.name, u.file, u.threats.map(t => [t.id, t.fixed])]),
    ).toEqual([
      [
        'acme',
        'package-lock.json',
        [
          ['CVE-2026-1003', 'CVE-2026-1003 fixed text'],
          ['CVE-2026-1002', 'CVE-2026-1002 fixed text'],
        ],
      ],
      ['other', 'package-lock.json', [['CVE-2026-1004', 'CVE-2026-1004 fixed text']]],
    ])
    expect(r.structured.unconfirmedTotal).toBe(2)
    expect(r.text).toContain('2 Unconfirmed: affected versions unknown')
    expect(r.text.indexOf('Clean')).toBeLessThan(r.text.indexOf('2 Unconfirmed'))
  })

  it('leaves a Threat out when every clause is readable and none covers the version', () => {
    const r = scan([npmThreat('CVE-2026-1005', 'acme', '< 0.5.0, 3.0.0 – 3.1.0, 4.0.0')], {
      acme: '1.0.0',
    })
    expect(r.structured.findings).toEqual([])
    expect(r.structured.unconfirmed).toEqual([])
    expect(r.text).not.toContain('Unconfirmed')
  })

  it('caps Unconfirmed at 50 dependencies, apart from findings, and gives the total', () => {
    const names = Array.from({ length: 60 }, (_, i) => `pkg-${i}`)
    const r = scan(
      [
        npmThreat('CVE-2026-2000', 'acme', '< 2.0.0'),
        ...names.map((n, i) => npmThreat(`CVE-2026-3${String(i).padStart(3, '0')}`, n, null)),
      ],
      { acme: '1.0.0', ...Object.fromEntries(names.map(n => [n, '1.0.0'])) },
    )
    expect(r.structured.findings).toHaveLength(1)
    expect(r.structured.truncated).toBe(false)
    expect(r.structured.unconfirmed).toHaveLength(50)
    expect(r.structured.unconfirmedTotal).toBe(60)
    expect(r.text).toContain('60 Unconfirmed: affected versions unknown')
  })
})
