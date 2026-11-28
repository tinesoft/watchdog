import { describe, expect, it } from 'vitest'
import { fixCommand, fixCommands, fixTarget, fixVersions } from '../src/fixcmd.ts'
import { matchDeps } from '../src/scan.ts'
import type { Threat } from '../src/types.ts'

describe('fixVersions', () => {
  it('takes the first version-shaped token of each part', () => {
    expect(fixVersions('12.3.5 · 13.5.9 · 14.2.25 · 15.2.3')).toEqual([
      '12.3.5',
      '13.5.9',
      '14.2.25',
      '15.2.3',
    ])
    expect(fixVersions('Revert to 5.4.6, or 5.6.2+')).toEqual(['5.4.6', '5.6.2'])
    expect(fixVersions('2.17.1 (Java 8+)')).toEqual(['2.17.1'])
  })
  it('keeps a Go pseudo-version whole', () =>
    expect(fixVersions('v0.0.0-20260812200004-1a2b3c4d5e6f')).toEqual([
      '0.0.0-20260812200004-1a2b3c4d5e6f',
    ]))
  it('gives nothing for prose', () => {
    expect(fixVersions('Fixed server-side by Microsoft')).toEqual([])
    expect(fixVersions(null)).toEqual([])
  })
})

describe('fixTarget', () => {
  const t = (fixed: string | null) => ({ fixed })
  it('stays on the installed major', () =>
    expect(fixTarget('14.2.10', [t('12.3.5 · 13.5.9 · 14.2.25 · 15.2.3')])).toBe('14.2.25'))
  it('takes the lowest fix above the installed version when none is on its major', () => {
    expect(fixTarget('5.6.1', [t('Revert to 5.4.6, or 5.6.2+')])).toBe('5.6.2')
    expect(fixTarget('1.9.0', [t('2.4.0 · 3.0.0')])).toBe('2.4.0')
  })
  it('reads a version followed by prose', () =>
    expect(fixTarget('2.14.1', [t('2.17.1 (Java 8+)')])).toBe('2.17.1'))
  it('keeps a Go pseudo-version whole', () =>
    expect(
      fixTarget('0.0.0-20240101000000-aaaaaaaaaaaa', [t('0.0.0-20260812200004-1a2b3c4d5e6f')]),
    ).toBe('0.0.0-20260812200004-1a2b3c4d5e6f'))
  it('gives the higher target of two Threats on one dependency', () =>
    expect(fixTarget('4.17.15', [t('4.17.19'), t('4.17.21')])).toBe('4.17.21'))
  it('gives no target for prose or when nothing is above the installed version', () => {
    expect(fixTarget('1.0.0', [t('See the advisory')])).toBe('')
    expect(fixTarget('3.0.0', [t('2.0.0')])).toBe('')
  })
})

describe('fixCommand', () => {
  it('gives one command per ecosystem', () => {
    expect(fixCommand({ eco: 'npm', pkg: 'lodash' }, '4.17.21')).toBe('npm install lodash@4.17.21')
    expect(fixCommand({ eco: 'PyPI', pkg: 'django' }, '5.0.2')).toBe('pip install django==5.0.2')
    expect(fixCommand({ eco: 'Go', pkg: 'golang.org/x/net' }, '0.33.0')).toBe(
      'go get golang.org/x/net@v0.33.0',
    )
    expect(fixCommand({ eco: 'Go', pkg: 'stdlib' }, '1.22.4')).toBe(
      'go mod edit -toolchain=go1.22.4',
    )
    expect(fixCommand({ eco: 'Maven', pkg: 'g:a' }, '2.17.1', 'pom.xml')).toBe(
      'mvn versions:use-dep-version -Dincludes=g:a -DdepVersion=2.17.1 -DforceVersion=true',
    )
    expect(fixCommand({ eco: 'Maven', pkg: 'g:a' }, '2.17.1', 'gradle.lockfile')).toBe(
      'implementation("g:a:2.17.1")',
    )
    expect(fixCommand({ eco: 'NuGet', pkg: 'Newtonsoft.Json' }, '13.0.1')).toBe(
      'dotnet add package Newtonsoft.Json --version 13.0.1',
    )
    expect(fixCommand({ eco: 'crates.io', pkg: 'tokio' }, '1.38.2')).toBe(
      'cargo update -p tokio --precise 1.38.2',
    )
    expect(fixCommand({ eco: 'Packagist', pkg: 'laravel/framework' }, '10.48.29')).toBe(
      'composer require "laravel/framework:^10.48.29"',
    )
    expect(fixCommand({ eco: 'RubyGems', pkg: 'rails' }, '7.1.3.1')).toBe(
      'bundle update --conservative rails',
    )
  })
  it('defaults Maven to the mvn command when no file is known', () =>
    expect(fixCommand({ eco: 'Maven', pkg: 'g:a' }, '1.0.0')).toContain('mvn versions'))
  it('is empty without an ecosystem, a version or a package manager', () => {
    expect(fixCommand({ eco: null, pkg: 'x' }, '1.0.0')).toBe('')
    expect(fixCommand({ eco: 'npm', pkg: 'x' }, '')).toBe('')
    expect(fixCommand({ eco: 'Microsoft', pkg: 'x' }, '1.0.0')).toBe('')
  })
})

describe('fixCommands', () => {
  it('gives a Maven Threat both its Maven and Gradle lines', () =>
    expect(fixCommands({ eco: 'Maven', pkg: 'g:a', fixed: '2.17.1 (Java 8+)' })).toEqual([
      {
        label: 'Maven',
        cmd: 'mvn versions:use-dep-version -Dincludes=g:a -DdepVersion=2.17.1 -DforceVersion=true',
      },
      { label: 'Gradle: update the version in build.gradle', cmd: 'implementation("g:a:2.17.1")' },
    ]))
  it('gives one command for each fixed release line, labelled by major when majors differ', () =>
    expect(
      fixCommands({ eco: 'npm', pkg: 'next', fixed: '14.2.25 · 12.3.5 · 13.5.9 · 15.2.3' }),
    ).toEqual([
      { label: 'npm 12.x', cmd: 'npm install next@12.3.5' },
      { label: 'npm 13.x', cmd: 'npm install next@13.5.9' },
      { label: 'npm 14.x', cmd: 'npm install next@14.2.25' },
      { label: 'npm 15.x', cmd: 'npm install next@15.2.3' },
    ]))
  it('labels by minor when the lines share a major, sorted numerically', () => {
    expect(fixCommands({ eco: 'npm', pkg: 'x', fixed: '1.10.0 · 1.9.0' })).toEqual([
      { label: 'npm 1.9.x', cmd: 'npm install x@1.9.0' },
      { label: 'npm 1.10.x', cmd: 'npm install x@1.10.0' },
    ])
    expect(fixCommands({ eco: 'Go', pkg: 'stdlib', fixed: '1.21.11 · 1.22.4' })).toEqual([
      { label: 'Go 1.21.x', cmd: 'go mod edit -toolchain=go1.21.11' },
      { label: 'Go 1.22.x', cmd: 'go mod edit -toolchain=go1.22.4' },
    ])
  })
  it('gives a Maven Threat a Maven and a Gradle line for each release line', () =>
    expect(
      fixCommands({ eco: 'Maven', pkg: 'g:a', fixed: '2.12.2 (Java 7), 2.17.1 (Java 8+)' }),
    ).toEqual([
      {
        label: 'Maven 2.12.x',
        cmd: 'mvn versions:use-dep-version -Dincludes=g:a -DdepVersion=2.12.2 -DforceVersion=true',
      },
      {
        label: 'Gradle 2.12.x: update the version in build.gradle',
        cmd: 'implementation("g:a:2.12.2")',
      },
      {
        label: 'Maven 2.17.x',
        cmd: 'mvn versions:use-dep-version -Dincludes=g:a -DdepVersion=2.17.1 -DforceVersion=true',
      },
      {
        label: 'Gradle 2.17.x: update the version in build.gradle',
        cmd: 'implementation("g:a:2.17.1")',
      },
    ]))
  it('keeps one plain line for one fixed version, even when named twice', () =>
    expect(fixCommands({ eco: 'npm', pkg: 'x', fixed: '1.2.3 · v1.2.3' })).toEqual([
      { label: 'npm', cmd: 'npm install x@1.2.3' },
    ]))
  it('names the target with the Bundler command', () =>
    expect(fixCommands({ eco: 'RubyGems', pkg: 'rails', fixed: '7.1.3.1' })).toEqual([
      {
        label: 'Bundler: moves rails to 7.1.3.1 or later',
        cmd: 'bundle update --conservative rails',
      },
    ]))
  it('is empty without a version or a package manager', () => {
    expect(fixCommands({ eco: 'npm', pkg: 'x', fixed: 'See advisory' })).toEqual([])
    expect(fixCommands({ eco: null, pkg: 'x', fixed: '1.0.0' })).toEqual([])
  })
})

describe('matchDeps order and targets', () => {
  const threat = (over: Partial<Threat>): Threat => ({
    id: 'CVE-X',
    title: 't',
    summary: '',
    cvss: 9,
    severity: 'critical',
    published: '2026-01',
    product: 'p',
    exploited: false,
    category: 'packages',
    threat: 'bug',
    eco: 'npm',
    pkg: 'a',
    affected: '< 2.0.0',
    fixed: '2.0.0',
    kevAction: null,
    ...over,
  })
  it('puts an Exploited finding above a higher-CVSS one that is not Exploited', () => {
    const found = matchDeps(
      [
        { name: 'a', version: '1.0.0', eco: 'npm' },
        { name: 'b', version: '1.0.0', eco: 'npm' },
      ],
      [
        threat({ id: 'CVE-A', pkg: 'a', cvss: 10 }),
        threat({ id: 'CVE-B', pkg: 'b', cvss: 7.5, exploited: true }),
      ],
    )
    expect(found.map(f => f.dep.name)).toEqual(['b', 'a'])
  })
  it('orders each finding’s Threats by Risk', () => {
    const [f] = matchDeps(
      [{ name: 'a', version: '1.0.0', eco: 'npm' }],
      [threat({ id: 'CVE-1', cvss: 10 }), threat({ id: 'CVE-2', cvss: 8, exploited: true })],
    )
    expect(f!.threats.map(t => t.id)).toEqual(['CVE-2', 'CVE-1'])
  })
  it('leaves target and cmd empty when no version can be picked', () => {
    const [f] = matchDeps(
      [{ name: 'a', version: '1.0.0', eco: 'npm' }],
      [threat({ fixed: 'See the advisory' })],
    )
    expect(f).toMatchObject({ target: '', cmd: '' })
  })
})
