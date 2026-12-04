import { describe, expect, it } from 'vitest'
import { seedThreats } from '@watchdog-sec/core/testing'
import type { Threat } from '@watchdog-sec/core'
import { acMatches } from '../src/scripts/templates'

const pkg = (eco: string | null, name: string, product = name): Threat => ({
  ...seedThreats.items[0]!,
  eco,
  pkg: name,
  product,
})

const suggest = (acQuery: string, items: Threat[], stack: string[] = []) =>
  acMatches({
    p: { stack },
    e: { acQuery },
    data: { threats: { sample: true, collectedAt: null, items } },
  })

describe('add box suggestions after name@', () => {
  it('are exact package names in their short form, labelled with the ecosystem, to fill', () =>
    expect(
      suggest('log4j@', [
        pkg('Maven', 'org.apache.logging.log4j:log4j-core'),
        pkg('Maven', 'org.apache.logging.log4j:log4j-api'),
        pkg(null, 'log4j', 'Apache log4j'),
      ]),
    ).toEqual([
      { label: 'log4j-api@', kind: 'Maven package', fill: true },
      { label: 'log4j-core@', kind: 'Maven package', fill: true },
    ]))

  it('use a Go module’s last segment without /vN', () =>
    expect(suggest('jwt@', [pkg('Go', 'github.com/golang-jwt/jwt/v5')])).toEqual([
      { label: 'jwt@', kind: 'Go package', fill: true },
    ]))

  it('are ordered by where the name appears, then by length, at most 6', () =>
    expect(
      suggest(
        'ab@',
        ['xab', 'abcdef', 'ab', 'abc', 'zzab', 'abcd', 'abcde', 'yab'].map(n => pkg('npm', n)),
      ).map(x => x.label),
    ).toEqual(['ab@', 'abc@', 'abcd@', 'abcde@', 'abcdef@', 'xab@']))

  it('offer only "Add as typed" once a valid version follows', () => {
    expect(suggest('next@15.1.0', [pkg('npm', 'next')])).toEqual([
      { label: 'next@15.1.0', kind: 'Add as typed' },
    ])
    expect(suggest('next@7.x', [pkg('npm', 'next')])).toEqual([])
    expect(suggest('next@15.1.0', [pkg('npm', 'next')], ['next@15.1.0'])).toEqual([])
  })
})

describe('add box suggestions without @', () => {
  it('hide names already in the Stack, versioned or not', () => {
    const labels = suggest('redi', [], ['redis@7.2.4']).map(x => x.label)
    expect(labels).not.toContain('redis')
    expect(labels).toContain('redi')
  })
})
