import { describe, expect, it } from 'vitest'
import { DEFAULT_FEED_URL, parseFeedUrl } from '../src/config.ts'

describe('WATCHDOG_FEED_URL', () => {
  it('defaults to watchdog’s own feed', () => {
    expect(parseFeedUrl(undefined)).toBe(DEFAULT_FEED_URL)
    expect(parseFeedUrl('  ')).toBe(DEFAULT_FEED_URL)
  })
  it('adds the trailing slash', () =>
    expect(parseFeedUrl('https://example.org/fork/data')).toBe('https://example.org/fork/data/'))
  it('rejects a relative or non-http(s) URL', () => {
    expect(() => parseFeedUrl('data/')).toThrow('absolute http(s) URL')
    expect(() => parseFeedUrl('file:///etc/')).toThrow('http or https')
  })
})
