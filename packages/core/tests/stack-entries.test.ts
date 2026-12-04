import { describe, expect, it } from 'vitest'
import {
  addStackEntry,
  cleanStack,
  removeStackEntry,
  splitStackEntry,
  stackEntryError,
  withStack,
} from '../src/stack.ts'

const NAME = 'Type a name before the @, like next@15.1.0.'
const EXACT =
  'A version must be exact, like 15.1.0. Ranges and words such as 7.x, ^1.2 or latest can’t be checked.'

describe('a Stack entry', () => {
  it('splits at the last @ after the first character', () => {
    expect(splitStackEntry('next@15.1.0')).toEqual({ name: 'next', version: '15.1.0' })
    expect(splitStackEntry('@theia/core@1.73.0')).toEqual({
      name: '@theia/core',
      version: '1.73.0',
    })
    expect(splitStackEntry('@theia/core')).toEqual({ name: '@theia/core', version: '' })
    expect(splitStackEntry('windows server')).toEqual({ name: 'windows server', version: '' })
  })

  it('accepts plain names and exact versions', () => {
    for (const ok of [
      'next',
      'windows server',
      'c++',
      '@theia/core',
      '@theia/core@1.73.0',
      'next@15.1.0',
      'next@v15.1.0',
      'log4j-core@2.0-beta9',
      'openssh@9.6p1',
      'x@v0.0.0-20230203172020-98cc991a3e6e',
    ])
      expect(stackEntryError(ok), ok).toBe('')
  })

  it('refuses loose versions, a missing version and a missing name, with the add box messages', () => {
    expect(stackEntryError('tar@7.x')).toBe(EXACT)
    expect(stackEntryError('tar@^1.2')).toBe(EXACT)
    expect(stackEntryError('tar@latest')).toBe(EXACT)
    expect(stackEntryError('tar@')).toBe('Add the version you run after the @, like tar@15.1.0.')
    expect(stackEntryError('@1.2.3')).toBe(NAME)
    expect(stackEntryError('tar@@1.2.3')).toBe(NAME)
  })
})

describe('adding a Stack entry', () => {
  it('replaces the plain name with a version, in its place', () => {
    expect(addStackEntry(['redis', 'next', 'xz'], 'next@15.1.0')).toEqual({
      stack: ['redis', 'next@15.1.0', 'xz'],
      replaced: ['next'],
    })
  })
  it('replaces every version with the plain name, in the place of the first', () => {
    expect(addStackEntry(['next@14.2.1', 'redis', 'next@15.1.0'], 'next')).toEqual({
      stack: ['next', 'redis'],
      replaced: ['next@14.2.1', 'next@15.1.0'],
    })
  })
  it('keeps several versions of one name together, and replaces nothing', () => {
    expect(addStackEntry(['next@14.2.1', 'redis'], 'Next@15.1.0 ')).toEqual({
      stack: ['next@14.2.1', 'next@15.1.0', 'redis'],
      replaced: [],
    })
  })
  it('appends a new name, and changes nothing for an entry already there', () => {
    expect(addStackEntry(['redis'], 'next@15.1.0')).toEqual({
      stack: ['redis', 'next@15.1.0'],
      replaced: [],
    })
    expect(addStackEntry(['next@15.1.0'], 'next@15.1.0')).toEqual({
      stack: ['next@15.1.0'],
      replaced: [],
    })
  })
  it('refuses an invalid entry', () => {
    expect(addStackEntry(['tar'], 'tar@7.x')).toEqual({ error: EXACT })
    expect(addStackEntry(['tar'], 'tar@@1.2.3')).toEqual({ error: NAME })
  })
  it('accepts a scoped package with a version', () => {
    expect(addStackEntry(['@theia/core'], '@theia/core@1.73.0')).toEqual({
      stack: ['@theia/core@1.73.0'],
      replaced: ['@theia/core'],
    })
  })
})

describe('removing a Stack entry', () => {
  it('removes a name and all its versions', () => {
    expect(removeStackEntry(['next@14.2.1', 'redis', 'next@15.1.0'], 'next')).toEqual(['redis'])
  })
  it('removes one version, and the last version leaves the plain name in its place', () => {
    expect(removeStackEntry(['next@14.2.1', 'next@15.1.0', 'redis'], 'next@14.2.1')).toEqual([
      'next@15.1.0',
      'redis',
    ])
    expect(removeStackEntry(['xz', 'next@15.1.0', 'redis'], 'next@15.1.0')).toEqual([
      'xz',
      'next',
      'redis',
    ])
  })
})

describe('withStack and cleanStack', () => {
  it('applies the rules to every entry added and removed, and skips invalid ones', () => {
    expect(withStack(['next', 'xz'], ['next@15.1.0', 'tar@latest', 'redis'], ['xz'])).toEqual([
      'next@15.1.0',
      'redis',
    ])
  })
  it('keeps an old Stack as it is', () => {
    const old = ['log4j', 'windows server', 'next', '@modelcontextprotocol/inspector']
    expect(cleanStack(old)).toEqual(old)
  })
  it('drops invalid entries from a hand-edited Stack and keeps a name either plain or versioned', () => {
    expect(cleanStack([' Next@15.1.0', 'tar@7.x', '@1.2.3', 'redis', 'next', 'redis'])).toEqual([
      'next@15.1.0',
      'redis',
    ])
  })
  it('keeps a valid Stack in its order, versions of one name apart included', () => {
    expect(cleanStack(['a@1', 'b', 'a@2'])).toEqual(['a@1', 'b', 'a@2'])
    expect(cleanStack(['next', 'xz', 'next@15.1.0', 'tar@7.x'])).toEqual(['xz', 'next@15.1.0'])
  })
})
