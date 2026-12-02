import { experimental_AstroContainer as AstroContainer } from 'astro/container'
import { afterEach, expect, test, vi } from 'vitest'
import Base from '../src/layouts/Base.astro'

afterEach(() => vi.unstubAllEnvs())

async function originTrialTags(): Promise<string[]> {
  const container = await AstroContainer.create()
  const html = await container.renderToString(Base)
  return html.match(/<meta http-equiv="origin-trial"[^>]*>/g) ?? []
}

test('with no origin-trial tokens set, the page carries no origin-trial meta tag', async () => {
  vi.stubEnv('PUBLIC_ORIGIN_TRIAL_TOKENS', '')
  expect(await originTrialTags()).toEqual([])
})

test('each origin-trial token gets its own meta tag', async () => {
  vi.stubEnv('PUBLIC_ORIGIN_TRIAL_TOKENS', 'Chr0meT0ken==, Edg3T0ken==')
  expect(await originTrialTags()).toEqual([
    '<meta http-equiv="origin-trial" content="Chr0meT0ken==">',
    '<meta http-equiv="origin-trial" content="Edg3T0ken==">',
  ])
})
