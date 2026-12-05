import { describe, expect, it } from 'vitest'
import { type Dep, matchDeps, readScan, unconfirmedDeps } from '../src/scan.ts'
import { addOfferToStack, offerOfFiles, stackOffer } from '../src/stack-offer.ts'
import { seedThreats } from '../src/testing/index.ts'
import type { Threat } from '../src/types.ts'

const base = seedThreats.items[0]!
const threat = (o: Partial<Threat> & Pick<Threat, 'pkg'>): Threat => ({
  ...base,
  id: `T-${o.pkg}`,
  eco: 'npm',
  exploited: false,
  cvss: 5,
  affected: null,
  fixed: null,
  ...o,
})

/** A Scan of one read file against the Threats, and the offer it makes to the Stack. */
function offer(read: { deps: Dep[]; tellsDirect: boolean }, threats: Threat[], stack: string[]) {
  return stackOffer({
    ...read,
    findings: matchDeps(read.deps, threats),
    unconfirmed: unconfirmedDeps(read.deps, threats),
    stack,
  })
}
const rows = (o: ReturnType<typeof stackOffer>) =>
  o.map(r => `${r.ticked ? '[x]' : '[ ]'} ${r.group} ${r.entry} ${r.state}`)

describe("the offer when the file can't tell which packages are direct", () => {
  const lock = readScan(
    [
      '[[package]]\nname = "zlib"\nversion = "1.0.0"',
      '[[package]]\nname = "alpha"\nversion = "2.0.0"',
      '[[package]]\nname = "hyper"\nversion = "0.14.0"',
      '[[package]]\nname = "tokio"\nversion = "1.37.0"',
    ].join('\n'),
    'Cargo.lock',
  )!

  it('lists the vulnerable and Unconfirmed packages first in Risk order, ticked, then the rest by name', () => {
    const threats = [
      threat({ pkg: 'tokio', eco: 'crates.io', cvss: 6, affected: '1.0.0 < 1.38.0' }),
      threat({ pkg: 'hyper', eco: 'crates.io', cvss: 9, affected: null }),
    ]
    expect(rows(offer(lock, threats, []))).toEqual([
      '[x] all hyper@0.14.0 new',
      '[x] all tokio@1.37.0 new',
      '[ ] all alpha@2.0.0 new',
      '[ ] all zlib@1.0.0 new',
    ])
  })
})

const npm = (name: string, version: string, direct?: boolean): Dep => ({
  name,
  version,
  eco: 'npm',
  ...(direct === undefined ? {} : { direct }),
})

describe('the offer when the file says which packages are direct', () => {
  const read = {
    tellsDirect: true,
    deps: [
      npm('ms', '2.1.3', false),
      npm('next', '15.1.0', true),
      npm('debug', '4.3.4', false),
      npm('express', '4.18.2', true),
    ],
  }

  it('lists the Direct dependencies first, ticked, then those pulled in, unticked, each by name', () =>
    expect(rows(offer(read, [], []))).toEqual([
      '[x] direct express@4.18.2 new',
      '[x] direct next@15.1.0 new',
      '[ ] pulled in debug@4.3.4 new',
      '[ ] pulled in ms@2.1.3 new',
    ]))

  it('leaves a vulnerable package pulled in unticked', () =>
    expect(rows(offer(read, [threat({ pkg: 'ms', cvss: 10 })], []))[3]).toBe(
      '[ ] pulled in ms@2.1.3 new',
    ))
})

describe('rows against the Stack', () => {
  const read = {
    tellsDirect: true,
    deps: [npm('next', '15.1.0', true), npm('react', '19.0.0', true), npm('vite', '6.0.0', true)],
  }

  it('says the exact entry is in your stack, unticked', () =>
    expect(offer(read, [], ['next@15.1.0'])[0]).toMatchObject({
      entry: 'next@15.1.0',
      state: 'in your stack',
      ticked: false,
      replaces: [],
    }))

  it('replaces other versions of the name, or the plain name, unticked', () => {
    const o = offer(read, [], ['next@14.2.0', 'next@13.0.0', 'react', 'vite@6.0.0'])
    expect(o.map(r => [r.entry, r.state, r.ticked, r.replaces])).toEqual([
      ['next@15.1.0', 'replaces', false, ['next@14.2.0', 'next@13.0.0']],
      ['react@19.0.0', 'replaces', false, ['react']],
      ['vite@6.0.0', 'in your stack', false, []],
    ])
  })

  it("offers another version of a Stack entry as new when the Scan has that entry's version too", () => {
    const twoNexts = {
      tellsDirect: true,
      deps: [npm('next', '15.1.0', true), npm('next', '14.0.0', true)],
    }
    expect(rows(offer(twoNexts, [], ['next@15.1.0']))).toEqual([
      '[x] direct next@14.0.0 new',
      '[ ] direct next@15.1.0 in your stack',
    ])
  })
})

describe('the entry a row adds', () => {
  it('uses the full Maven and Go names, normalised like any Stack entry', () => {
    const maven = readScan(
      '<project><dependencies><dependency><groupId>org.apache.logging.log4j</groupId><artifactId>log4j-core</artifactId><version>2.14.1</version></dependency></dependencies></project>',
      'pom.xml',
    )!
    expect(offer(maven, [], []).map(r => r.entry)).toEqual([
      'org.apache.logging.log4j:log4j-core@2.14.1',
    ])
    const go = {
      tellsDirect: false,
      deps: [{ name: 'github.com/Masterminds/semver', version: '1.5.0', eco: 'Go' as const }],
    }
    expect(offer(go, [], []).map(r => r.entry)).toEqual(['github.com/masterminds/semver@1.5.0'])
  })

  it('leaves out a package whose entry the Stack would refuse', () => {
    const read = {
      tellsDirect: false,
      deps: [
        { name: 'laravel/framework', version: 'dev-main', eco: 'Packagist' as const },
        npm('next', '15.1.0'),
      ],
    }
    expect(offer(read, [], []).map(r => r.entry)).toEqual(['next@15.1.0'])
  })
})

describe('adding the ticked rows', () => {
  it('takes out the entries the ticked "replaces" rows replace, then adds every ticked entry', () => {
    const stack = ['openssl', 'next@14.2.0', 'react', 'vite@6.0.0']
    const read = {
      tellsDirect: true,
      deps: [
        npm('next', '15.1.0', true),
        npm('react', '19.0.0', true),
        npm('vite', '6.0.0', true),
        npm('zod', '4.0.0', true),
        npm('ms', '2.1.3', false),
      ],
    }
    const o = offer(read, [], stack)
    // The user ticks the "replaces" row for next, and leaves react's alone.
    const ticked = o.filter(r => r.ticked || r.entry === 'next@15.1.0')
    expect(addOfferToStack(stack, ticked).stack).toEqual([
      'openssl',
      'next@15.1.0',
      'react',
      'vite@6.0.0',
      'zod@4.0.0',
    ])
  })
})

describe('the offer of a Scan of several files', () => {
  const pkgJson = readScan('{"dependencies":{"next":"15.1.0"}}', 'package.json')!
  const goMod = readScan(
    'module example.com/app\n\nrequire (\n\tgithub.com/spf13/cobra v1.8.0\n\tgolang.org/x/sys v0.20.0 // indirect\n)\n',
    'go.mod',
  )!
  const cargo = readScan('[[package]]\nname = "tokio"\nversion = "1.37.0"', 'Cargo.lock')!
  const toRows = (files: { deps: Dep[]; tellsDirect: boolean }[], threats: Threat[] = []) =>
    rows(stackOffer({ ...offerOfFiles(files, threats), stack: [] }))

  it('tells which packages are direct when every file tells', () =>
    expect(toRows([pkgJson, goMod])).toEqual([
      '[x] direct github.com/spf13/cobra@1.8.0 new',
      '[x] direct next@15.1.0 new',
      '[ ] pulled in golang.org/x/sys@0.20.0 new',
    ]))

  it("ticks the vulnerable and Unconfirmed packages of every file when one file can't tell", () =>
    expect(
      toRows(
        [pkgJson, goMod, cargo],
        [threat({ pkg: 'tokio', eco: 'crates.io', cvss: 6, affected: '1.0.0 < 1.38.0' })],
      ),
    ).toEqual([
      '[x] all tokio@1.37.0 new',
      '[ ] all github.com/spf13/cobra@1.8.0 new',
      '[ ] all golang.org/x/sys@0.20.0 new',
      '[ ] all next@15.1.0 new',
    ]))

  it('counts a package direct in one file and pulled in by another as direct', () => {
    const pulledIn = { tellsDirect: true, deps: [npm('ms', '2.1.3', false)] }
    const direct = { tellsDirect: true, deps: [npm('ms', '2.1.3', true)] }
    expect(toRows([pulledIn, direct])).toEqual(['[x] direct ms@2.1.3 new'])
  })

  it('offers nothing for no files', () => expect(toRows([])).toEqual([]))
})
