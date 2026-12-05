import { describe, expect, it } from 'vitest'
import { isMine } from '../src/match.ts'
import { byRiskOrder, EPSS_BAND, exploitLikelihoodText, riskOrderText } from '../src/risk.ts'
import type { Threat } from '../src/types.ts'

type Ranked = Pick<Threat, 'id' | 'exploited' | 'cvss' | 'epss' | 'published'> & { mine?: boolean }
const threat = (id: string, over: Partial<Ranked> = {}): Ranked => ({
  id,
  exploited: false,
  cvss: 9.8,
  published: '2026-11-01',
  ...over,
})
const ranked = (list: Ranked[], mine?: (t: Ranked) => boolean) =>
  [...list].sort(byRiskOrder(mine ?? (t => !!t.mine))).map(t => t.id)

describe('Risk order', () => {
  it('ranks Exploited above Mine above a higher CVSS', () => {
    expect(
      ranked([
        threat('plain', { cvss: 10 }),
        threat('mine', { mine: true }),
        threat('exploited', { exploited: true, cvss: 7.5 }),
      ]),
    ).toEqual(['exploited', 'mine', 'plain'])
  })

  it('ranks a Mine Threat at CVSS 7 above a band Threat at CVSS 10', () => {
    expect(
      ranked([
        threat('band', { cvss: 10, epss: { score: 0.9, percentile: 0.99 } }),
        threat('mine', { cvss: 7, mine: true }),
      ]),
    ).toEqual(['mine', 'band'])
  })

  it('ranks a band Threat at CVSS 7 above a non-band Threat at CVSS 10', () => {
    expect(
      ranked([
        threat('below', { cvss: 10, epss: { score: 0.05, percentile: 0.9 } }),
        threat('band', { cvss: 7, epss: { score: EPSS_BAND, percentile: 0.95 } }),
      ]),
    ).toEqual(['band', 'below'])
  })

  it('ranks a higher CVSS above a lower one outside the band', () => {
    expect(
      ranked([
        threat('low', { cvss: 7.5, epss: { score: 0.09, percentile: 0.9 } }),
        threat('high', { cvss: 9.1 }),
      ]),
    ).toEqual(['high', 'low'])
  })

  it('within a CVSS tie, ranks a higher Exploit likelihood first and none last', () => {
    expect(
      ranked([
        threat('none', { published: '2026-12-01' }),
        threat('lower', { epss: { score: 0.002, percentile: 0.4 } }),
        threat('higher', { epss: { score: 0.03, percentile: 0.8 } }),
      ]),
    ).toEqual(['higher', 'lower', 'none'])
  })

  it('breaks remaining ties by latest published, then id', () => {
    expect(
      ranked([
        threat('CVE-2026-2', { published: '2026-10-01' }),
        threat('CVE-2026-3'),
        threat('CVE-2026-1'),
      ]),
    ).toEqual(['CVE-2026-1', 'CVE-2026-3', 'CVE-2026-2'])
  })

  it('counts nothing as Mine without a Mine test, as in Scan', () => {
    expect(
      [threat('mine', { cvss: 7, mine: true }), threat('plain', { cvss: 9 })]
        .sort(byRiskOrder())
        .map(t => t.id),
    ).toEqual(['plain', 'mine'])
  })
})

describe('riskOrderText', () => {
  it('states the Risk order in words, for tool descriptions', () =>
    expect(riskOrderText()).toBe(
      'Exploited, then Mine, then an Exploit likelihood of at least 10%, then CVSS, then Exploit likelihood',
    ))

  it('leaves out Mine where there is no Stack, as in Scan', () =>
    expect(riskOrderText({ mine: false })).toBe(
      'Exploited, then an Exploit likelihood of at least 10%, then CVSS, then Exploit likelihood',
    ))
})

describe('exploitLikelihoodText', () => {
  it('gives the score, then the share of scored CVEs at or above it', () => {
    expect(exploitLikelihoodText({ score: 0.2716, percentile: 0.9655 })).toBe('27% · top 3%')
  })

  it('says <1% for either figure when it rounds below 1%', () => {
    expect(exploitLikelihoodText({ score: 0.9204, percentile: 0.9969 })).toBe('92% · top <1%')
    expect(exploitLikelihoodText({ score: 0.0021, percentile: 0.5911 })).toBe('<1% · top 41%')
    expect(exploitLikelihoodText({ score: 0.5, percentile: 1 })).toBe('50% · top <1%')
  })

  it('says there is no estimate when FIRST gives none', () => {
    expect(exploitLikelihoodText(undefined)).toBe('no estimate')
  })
})

describe('isMine', () => {
  const next = {
    title: 'Next.js middleware authorization bypass',
    product: 'npm · next',
    pkg: 'next',
  }
  it('matches a whole word', () => expect(isMine(next, ['next'])).toBe(true))
  it('does not match inside another word', () => expect(isMine(next, ['nex'])).toBe(false))
  it('is case-insensitive and tolerates regex characters', () => {
    expect(
      isMine({ title: 'Go net/netip', product: 'Go standard library', pkg: 'stdlib' }, [
        'GO STANDARD LIBRARY',
      ]),
    ).toBe(true)
    expect(() => isMine(next, ['c++', '(', '[x'])).not.toThrow()
  })
  it('is false for an empty Stack', () => expect(isMine(next, [])).toBe(false))
})

import { ago, nextSweep, until } from '../src/sweep.ts'

describe('sweep schedule', () => {
  it('finds the next Sweep today or tomorrow', () => {
    expect(nextSweep(new Date('2026-11-25T00:00:00Z')).toISOString()).toBe(
      '2026-11-25T01:23:00.000Z',
    )
    expect(nextSweep(new Date('2026-11-25T01:23:00Z')).toISOString()).toBe(
      '2026-11-25T09:23:00.000Z',
    )
    expect(nextSweep(new Date('2026-11-25T12:00:00Z')).toISOString()).toBe(
      '2026-11-25T17:23:00.000Z',
    )
    expect(nextSweep(new Date('2026-11-25T18:00:00Z')).toISOString()).toBe(
      '2026-11-26T01:23:00.000Z',
    )
  })
  it('formats elapsed and remaining time', () => {
    expect(ago(new Date('2026-11-25T05:00:00Z'), new Date('2026-11-25T07:00:00Z'))).toBe('2 h')
    expect(until(new Date('2026-11-26T07:00:00Z'), new Date('2026-11-25T09:00:00Z'))).toBe('22h00')
  })
})
import { compareVersions, isAffected } from '../src/version.ts'
import { detectFormat, matchDeps, parseDeps, pendingAlerts } from '../src/scan.ts'
import { seedThreats as seed } from '../src/testing/index.ts'

describe('versions', () => {
  it('compares numerically with pre-releases below releases', () => {
    expect(compareVersions('1.10.0', '1.9.0')).toBe(1)
    expect(compareVersions('2.0-beta9', '2.0')).toBe(-1)
    expect(compareVersions('v1.2', '1.2.0')).toBe(0)
  })
  it('evaluates the affected grammar used by the seed data', () => {
    expect(isAffected('0.13.0', '< 0.14.1')).toBe(true)
    expect(isAffected('0.14.1', '< 0.14.1')).toBe(false)
    expect(isAffected('14.1.0', '11.1.4 – 15.2.2')).toBe(true)
    expect(isAffected('15.2.3', '11.1.4 – 15.2.2')).toBe(false)
    expect(isAffected('1.22.3', '< 1.21.11, 1.22.0 – 1.22.3')).toBe(true)
    expect(isAffected('8.2.19', '8.1 < 8.1.29 · 8.2 < 8.2.20 · 8.3 < 8.3.8')).toBe(true)
    expect(isAffected('8.2.20', '8.1 < 8.1.29 · 8.2 < 8.2.20 · 8.3 < 8.3.8')).toBe(false)
    expect(isAffected('5.6.0', '5.6.0, 5.6.1')).toBe(true)
    expect(isAffected('1.0.0', 'Cloud service')).toBe(false)
    expect(isAffected('1.0.0', null)).toBe(false)
  })
  it('orders PEP 440 post-releases after their release', () => {
    expect(compareVersions('2.31.0.post1', '2.31.0')).toBe(1)
    expect(compareVersions('1.0.post1', '1.0.0')).toBe(1)
    expect(compareVersions('1.0.post1', '1.0.1')).toBe(-1)
    expect(isAffected('2.31.0.post1', '<= 2.31.0')).toBe(false)
  })
  it('orders PEP 440 dev releases before the alpha, and spellings alike', () => {
    expect(compareVersions('2.0.0.dev1', '2.0.0a1')).toBe(-1)
    expect(compareVersions('2.0.0a1.dev2', '2.0.0a1')).toBe(-1)
    expect(compareVersions('1.0.post1.dev1', '1.0.post1')).toBe(-1)
    expect(compareVersions('2.0.0rc1', '2.0.0-rc1')).toBe(0)
    expect(compareVersions('2.0.0rc2', '2.0.0b3')).toBe(1)
    expect(isAffected('2.0.0.dev1', '>= 2.0.0a1')).toBe(false)
  })
  it('orders Maven qualifiers as Maven does', () => {
    expect(compareVersions('5.4.24.Final', '5.4.24')).toBe(0)
    expect(compareVersions('5.3.0.RELEASE', '5.3.0')).toBe(0)
    expect(compareVersions('1.2.3.GA', '1.2.3')).toBe(0)
    expect(compareVersions('6.0.0.RC1', '6.0.0.Final')).toBe(-1)
    expect(compareVersions('5.3.0.M2', '5.3.0.RC1')).toBe(-1)
    expect(compareVersions('5.3.0-SNAPSHOT', '5.3.0.RC1')).toBe(1)
    expect(compareVersions('5.3.0-SNAPSHOT', '5.3.0')).toBe(-1)
    expect(compareVersions('3.2.1-SP1', '3.2.1')).toBe(1)
    expect(compareVersions('3.2.1-SP1', '3.2.2')).toBe(-1)
    expect(compareVersions('32.0.0-jre', '32.0.0-android')).toBe(1)
    expect(isAffected('5.4.24.Final', '< 5.4.24')).toBe(false)
    expect(isAffected('3.2.1-SP1', '<= 3.2.1')).toBe(false)
    expect(isAffected('6.0.0.Final', '< 6.0.0.RC2')).toBe(false)
    expect(isAffected('31.1-jre', '< 32.0.0-android')).toBe(true)
  })
  it('orders Go pseudo-versions before the release they lead to', () => {
    expect(
      compareVersions('v0.0.0-20200622213623-75b288015ac9', 'v0.0.0-20201216223049-8b5274cf687f'),
    ).toBe(-1)
    expect(compareVersions('v0.0.0-20200622213623-75b288015ac9', 'v0.1.0')).toBe(-1)
    expect(compareVersions('v1.8.1-0.20230203172020-98cc991a3e6e', 'v1.8.1')).toBe(-1)
    expect(compareVersions('v1.8.1-0.20230203172020-98cc991a3e6e', 'v1.8.0')).toBe(1)
    expect(compareVersions('v1.8.1-0.20230203172020-98cc991a3e6e', 'v1.8.1-rc.1')).toBe(-1)
    expect(compareVersions('v1.8.1-rc.1.0.20230203172020-98cc991a3e6e', 'v1.8.1-rc.1')).toBe(1)
    expect(compareVersions('v1.8.1-rc.1.0.20230203172020-98cc991a3e6e', 'v1.8.1-rc.2')).toBe(-1)
    expect(isAffected('v1.8.1-0.20230203172020-98cc991a3e6e', '>= 1.8.1')).toBe(false)
    expect(
      isAffected('v0.0.0-20200622213623-75b288015ac9', '< 0.0.0-20201216223049-8b5274cf687f'),
    ).toBe(true)
  })
  it('ignores Go build metadata such as +incompatible', () => {
    expect(compareVersions('v20.10.0+incompatible', 'v20.10.0')).toBe(0)
    expect(isAffected('v20.10.0+incompatible', '< 20.10.0')).toBe(false)
  })
  it('orders Ruby .pre and .rc releases as RubyGems does', () => {
    expect(compareVersions('7.1.0.rc1', '7.1.0')).toBe(-1)
    expect(compareVersions('7.1.0.rc1', '7.1.0.beta1')).toBe(1)
    expect(compareVersions('2.4.0.pre.1', '2.4.0.rc.1')).toBe(-1)
    expect(compareVersions('2.4.0.pre.2', '2.4.0.pre.1')).toBe(1)
    expect(compareVersions('2.4.0.pre', '2.3.9')).toBe(1)
    expect(compareVersions('4.0.0.beta10', '4.0.0.beta9')).toBe(1)
    expect(compareVersions('1.11.0.rc10', '1.11.0.rc9')).toBe(1)
    expect(isAffected('7.1.0.rc1', '>= 7.1.0')).toBe(false)
    expect(isAffected('4.0.0.beta10', '< 4.0.0.beta9')).toBe(false)
  })
})

describe('dependency files', () => {
  it('parses package.json and ignores non-version ranges', () => {
    const deps = parseDeps(
      '{"dependencies":{"next":"^14.1.0","x":"workspace:*"},"devDependencies":{"a":"~1.2.3"}}',
      'package.json',
    )
    expect(deps).toEqual([
      { name: 'next', version: '14.1.0', eco: 'npm', format: 'package.json', direct: true },
      { name: 'a', version: '1.2.3', eco: 'npm', format: 'package.json', direct: true },
    ])
  })
  it('parses package-lock.json v3 including scoped and nested packages', () => {
    const lock = JSON.stringify({
      lockfileVersion: 3,
      packages: {
        '': {},
        'node_modules/@s/p': { version: '1.0.0' },
        'node_modules/a/node_modules/b': { version: '2.0.0' },
      },
    })
    expect(parseDeps(lock).map(d => d.name)).toEqual(['@s/p', 'b'])
  })
  it('parses requirements.txt, go.mod, Cargo.lock, Gemfile.lock, composer.lock and pom.xml', () => {
    expect(
      parseDeps(
        'Django==5.0.2\nrequests[socks]==2.31.0 ; python_version>"3"\n# c\n',
        'requirements.txt',
      ),
    ).toHaveLength(2)
    const go = parseDeps(
      'module x\n\ngo 1.22\n\nrequire (\n\tgithub.com/gin-gonic/gin v1.9.1\n)\n',
      'go.mod',
    )
    expect(go).toContainEqual({
      name: 'stdlib',
      version: '1.22.0',
      eco: 'Go',
      format: 'go.mod',
      direct: true,
    })
    expect(go).toContainEqual({
      name: 'github.com/gin-gonic/gin',
      version: '1.9.1',
      eco: 'Go',
      format: 'go.mod',
      direct: true,
    })
    expect(parseDeps('[[package]]\nname = "tokio"\nversion = "1.37.0"\n', 'Cargo.lock')).toEqual([
      { name: 'tokio', version: '1.37.0', eco: 'crates.io', format: 'Cargo.lock' },
    ])
    expect(
      parseDeps('GEM\n  specs:\n    rails (7.1.3)\n      actionpack (= 7.1.3)\n', 'Gemfile.lock'),
    ).toEqual([{ name: 'rails', version: '7.1.3', eco: 'RubyGems', format: 'Gemfile.lock' }])
    expect(
      parseDeps(
        '{"packages":[{"name":"laravel/framework","version":"v10.1.0"}],"packages-dev":[]}',
        'composer.lock',
      )[0],
    ).toMatchObject({ version: '10.1.0' })
    const pom =
      '<project><properties><log4j.v>2.14.1</log4j.v></properties><dependencies><dependency><groupId>org.apache.logging.log4j</groupId><artifactId>log4j-core</artifactId><version>${log4j.v}</version></dependency></dependencies></project>'
    expect(parseDeps(pom, 'pom.xml')).toEqual([
      {
        name: 'org.apache.logging.log4j:log4j-core',
        version: '2.14.1',
        eco: 'Maven',
        format: 'pom.xml',
        direct: true,
      },
    ])
  })
  it('sniffs the format from content and rejects garbage', () => {
    expect(detectFormat('{"lockfileVersion":3}')).toBe('package-lock.json')
    expect(detectFormat('hello')).toBeNull()
    expect(parseDeps('{ not json', 'package.json')).toEqual([])
  })
})

describe('scan matching', () => {
  const threats = seed.items as never[]
  it('reproduces the design example: three vulnerable dependencies, worst first', () => {
    const deps = parseDeps(
      '{"dependencies":{"next":"14.1.0","follow-redirects":"1.15.5","@modelcontextprotocol/inspector":"0.13.0","left-pad":"1.3.0"}}',
      'package.json',
    )
    const found = matchDeps(deps, threats)
    // next's Exploit likelihood is in the band, so it ranks above the inspector's higher CVSS.
    expect(found.map(f => f.dep.name)).toEqual([
      'next',
      '@modelcontextprotocol/inspector',
      'follow-redirects',
    ])
    // 14.1.0 stays on its major: 14.2.25, not 15.2.3.
    expect(found[0]!.cmd).toBe('npm install next@14.2.25')
    expect(found[1]!.cmd).toBe('npm install @modelcontextprotocol/inspector@0.14.1')
  })
  it('does not flag a fixed version', () =>
    expect(
      matchDeps(parseDeps('{"dependencies":{"next":"15.2.3"}}', 'package.json'), threats),
    ).toEqual([]))
})

describe('alerts', () => {
  it('never notifies twice for the same threat', () =>
    expect(pendingAlerts([{ id: 'a' }, { id: 'b' }], ['a'])).toEqual([{ id: 'b' }]))
})

import { queryOsv } from '../src/osv.ts'

describe('queryOsv', () => {
  it('sends only name, ecosystem and version, and maps results back to dependencies', async () => {
    let sent = ''
    const fake = (async (_u: string, init: RequestInit) => {
      sent = String(init.body)
      return new Response(JSON.stringify({ results: [{}, { vulns: [{ id: 'GHSA-1' }] }] }))
    }) as unknown as typeof fetch
    const deps = [
      { name: 'a', version: '1.0.0', eco: 'npm' as const },
      { name: 'b', version: '2.0.0', eco: 'PyPI' as const },
    ]
    const hits = await queryOsv(deps, fake)
    expect(hits).toEqual([{ dep: deps[1], ids: ['GHSA-1'] }])
    expect(Object.keys(JSON.parse(sent).queries[0]).sort()).toEqual(['package', 'version'])
  })
  it('throws on an HTTP error so the UI can fall back to the local result', async () => {
    const fake = (async () => new Response('', { status: 503 })) as unknown as typeof fetch
    await expect(queryOsv([{ name: 'a', version: '1', eco: 'npm' }], fake)).rejects.toThrow('503')
  })
})
