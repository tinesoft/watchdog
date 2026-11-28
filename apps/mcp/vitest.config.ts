import { defineConfig, type Plugin } from 'vitest/config'
import { viewsModule } from './scripts/views.ts'

/** `virtual:views`, built the same way as in scripts/build.ts. */
const views: Plugin = {
  name: 'views',
  resolveId: id => (id === 'virtual:views' ? '\0virtual:views' : undefined),
  load: id => (id === '\0virtual:views' ? viewsModule() : undefined),
}

export default defineConfig({ plugins: [views], test: { include: ['tests/**/*.test.ts'] } })
