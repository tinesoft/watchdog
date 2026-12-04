import { describe, expect, it } from 'vitest'
import { isMine, matchStack, versionName } from '../src/match.ts'
import { seedThreats as seed } from '../src/testing/index.ts'
import type { Threat } from '../src/types.ts'

const byId = (id: string) => seed.items.find(t => t.id === id)!
const next = byId('CVE-2025-29927') // npm next, 11.1.4 – 15.2.2, fixed 12.3.5 · 13.5.9 · 14.2.25 · 15.2.3

describe('matchStack: a versioned Stack entry on its exact package', () => {
  it('is affected when the version is inside the range, with the upgrade target on its major', () => {
    const m = matchStack(next, ['next@15.1.0'])
    expect(m.entries).toEqual([
      {
        entry: 'next@15.1.0',
        name: 'next',
        version: '15.1.0',
        verdict: 'affected',
        fixTarget: '15.2.3',
      },
    ])
    expect(m).toMatchObject({ mine: true, unconfirmed: false, cleared: false })
    expect(isMine(next, ['next@15.1.0'])).toBe(true)
  })
})

const threat = (o: Partial<Threat> & Pick<Threat, 'pkg'>): Threat => ({
  ...next,
  title: `Flaw in ${o.pkg}`,
  product: o.pkg,
  eco: 'npm',
  affected: null,
  fixed: null,
  ...o,
})
const verdicts = (t: Threat, stack: string[]) =>
  matchStack(t, stack).entries.map(e => `${e.entry} ${e.verdict}`)

describe('matchStack: versions', () => {
  it('clears a Threat when the version is outside the range, but it still names it', () => {
    const m = matchStack(next, ['next@15.2.3'])
    expect(m.entries).toEqual([
      { entry: 'next@15.2.3', name: 'next', version: '15.2.3', verdict: 'not affected' },
    ])
    expect(m).toEqual({ entries: m.entries, mine: false, unconfirmed: false, cleared: true })
    expect(isMine(next, ['next@15.2.3'])).toBe(false)
  })

  it('makes a Threat Mine when any of several versions of one name is affected', () => {
    expect(verdicts(next, ['next@15.2.3', 'next@14.2.1'])).toEqual([
      'next@15.2.3 not affected',
      'next@14.2.1 affected',
    ])
    expect(isMine(next, ['next@15.2.3', 'next@14.2.1'])).toBe(true)
    expect(isMine(next, ['next@15.2.3', 'next@10.0.0'])).toBe(false)
  })

  it('reads pre-release, p and v versions', () => {
    const log4j = byId('CVE-2021-44228') // 2.0-beta9 – 2.14.1
    expect(verdicts(log4j, ['log4j-core@2.0-beta9', 'log4j-core@2.0-alpha1'])).toEqual([
      'log4j-core@2.0-beta9 affected',
      'log4j-core@2.0-alpha1 not affected',
    ])
    const ssh = threat({ pkg: 'openssh', eco: null, affected: '8.5p1 – 9.7p1', fixed: '9.8p1' })
    expect(verdicts(ssh, ['openssh@9.6p1'])).toEqual(['openssh@9.6p1 affected'])
    expect(verdicts(ssh, ['openssh@9.8p1'])).toEqual(['openssh@9.8p1 not affected'])
    expect(verdicts(ssh, ['openssh@9.7'])).toEqual(['openssh@9.7 affected'])
    expect(verdicts(ssh, ['openssh@8.5'])).toEqual(['openssh@8.5 not affected'])
    expect(matchStack(ssh, ['openssh@9.6p1']).entries[0]).toMatchObject({ fixTarget: '9.8p1' })
    expect(verdicts(next, ['next@v15.1.0', 'next@v15.2.3'])).toEqual([
      'next@v15.1.0 affected',
      'next@v15.2.3 not affected',
    ])
  })
})

describe('matchStack: exact names', () => {
  it('checks a scoped npm package by its full name', () => {
    const theia = threat({ pkg: '@theia/core', affected: '< 1.70.0' })
    expect(verdicts(theia, ['@theia/core@1.73.0'])).toEqual(['@theia/core@1.73.0 not affected'])
    expect(verdicts(theia, ['core@1.73.0'])).toEqual(['core@1.73.0 unconfirmed'])
  })
  it('checks a Maven artifact id', () => {
    const log4j = byId('CVE-2021-44228')
    expect(verdicts(log4j, ['log4j-core@2.17.1'])).toEqual(['log4j-core@2.17.1 not affected'])
  })
  it('checks a Go module by its last segment without /vN', () => {
    const go = threat({ pkg: 'github.com/docker/docker/v24', eco: 'Go', affected: '< 24.0.9' })
    expect(verdicts(go, ['docker@24.0.9'])).toEqual(['docker@24.0.9 not affected'])
    expect(verdicts(go, ['docker@24.0.1'])).toEqual(['docker@24.0.1 affected'])
  })
  it('checks a product with no registry ecosystem by its name and last word', () => {
    const webp = byId('CVE-2023-4863') // libwebp, no ecosystem, < 1.3.2
    expect(verdicts(webp, ['libwebp@1.3.2'])).toEqual(['libwebp@1.3.2 not affected'])
    const php = byId('CVE-2024-4577') // PHP, 8.1 < 8.1.29 · 8.2 < 8.2.20 · 8.3 < 8.3.8
    expect(verdicts(php, ['php@8.3.8'])).toEqual(['php@8.3.8 not affected'])
    expect(verdicts(php, ['php@8.3.7'])).toEqual(['php@8.3.7 affected'])
    const win = threat({
      pkg: 'tcpip',
      product: 'Microsoft Windows',
      eco: 'Microsoft',
      affected: '< 10',
    })
    expect(verdicts(win, ['windows@10.1'])).toEqual(['windows@10.1 not affected'])
  })
  it('leaves a versioned entry that matches only by a word Unconfirmed (name)', () => {
    const tarFs = threat({ pkg: 'tar-fs', affected: '< 3.0.9' })
    const m = matchStack(tarFs, ['tar@7.5.30'])
    expect(m.entries).toEqual([
      {
        entry: 'tar@7.5.30',
        name: 'tar',
        version: '7.5.30',
        verdict: 'unconfirmed',
        reason: 'name',
      },
    ])
    expect(m).toMatchObject({ mine: true, unconfirmed: true, cleared: false })
  })
})

describe('matchStack: Unconfirmed and the roll-up', () => {
  it('leaves a missing or unreadable range Unconfirmed (range)', () => {
    for (const affected of [
      null,
      '',
      'Most HTTP/2 implementations',
      '8.5p1 – 9.7p1 (glibc Linux)',
    ]) {
      const m = matchStack(threat({ pkg: 'openssh', eco: null, affected }), ['openssh@9.6p1'])
      expect(m.entries[0]).toMatchObject({ verdict: 'unconfirmed', reason: 'range' })
      expect(m).toMatchObject({ mine: true, unconfirmed: true, cleared: false })
    }
  })
  it('is Mine and not Unconfirmed when a plain entry also names the Threat', () => {
    const tarFs = threat({ pkg: 'tar-fs', title: 'tar-fs path traversal' })
    const m = matchStack(tarFs, ['tar-fs', 'tar@7.5.30'])
    expect(m.entries.map(e => e.verdict)).toEqual(['plain', 'unconfirmed'])
    expect(m).toMatchObject({ mine: true, unconfirmed: false, cleared: false })
  })
  it('is Mine and not Unconfirmed when one version is affected and another Unconfirmed', () => {
    const m = matchStack(next, ['next@15.1.0', 'next.js@1.0.0'])
    expect(m.entries.map(e => e.verdict)).toEqual(['affected', 'unconfirmed'])
    expect(m).toMatchObject({ mine: true, unconfirmed: false })
  })
  it('names nothing for an entry that is not a whole word, so nothing is cleared', () => {
    expect(matchStack(next, ['nex@1.0.0'])).toEqual({
      entries: [],
      mine: false,
      unconfirmed: false,
      cleared: false,
    })
  })
})

describe('matchStack: the upgrade target', () => {
  it('is the lowest fix above the version on its major', () => {
    expect(matchStack(next, ['next@13.0.0']).entries[0]).toMatchObject({ fixTarget: '13.5.9' })
  })
  it('is empty when no fix is on the major', () => {
    const t = threat({ pkg: 'next', affected: '< 16.0.0', fixed: '12.3.5 · 15.2.3' })
    expect(matchStack(t, ['next@10.0.0']).entries[0]).toEqual({
      entry: 'next@10.0.0',
      name: 'next',
      version: '10.0.0',
      verdict: 'affected',
      fixTarget: '',
    })
  })
})

describe('versionName: the name to give a version so it is checked', () => {
  it('is the exact package, short where that counts, and never a name with spaces', () => {
    expect(versionName(byId('CVE-2021-44228'))).toBe('log4j-core') // Maven artifact id
    expect(versionName(next)).toBe('next')
    expect(versionName(byId('CVE-2024-6387'))).toBe('openssh') // no registry: the package, not "openssh · sshd"
    expect(versionName(byId('CVE-2024-24790'))).toBe('stdlib') // Go standard library
    expect(versionName(threat({ pkg: 'golang.org/x/net/v2', eco: 'Go' }))).toBe('net')
    expect(versionName(byId('CVE-2024-38063'))).toBe('') // "Windows TCP/IP" has a space
    expect(versionName(threat({ pkg: 'HTTP/2 servers', product: 'servers', eco: null }))).toBe('')
  })
})
