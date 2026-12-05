import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import astro from 'eslint-plugin-astro'

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/.astro/**',
      '**/.nx/**',
      '**/node_modules/**',
      '**/test-results/**',
      '**/playwright-report/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...astro.configs.recommended,
  { languageOptions: { globals: { ...globals.browser, ...globals.node } } },
  {
    // A `create*` factory returns an object of closures: one of its methods reaching a sibling
    // through `this` breaks once it is passed as a callback (`onClick: scan.run`). Classes keep `this`.
    files: ['**/*.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'ObjectExpression > Property > FunctionExpression ThisExpression',
          message:
            "Call the inner function directly: an object literal's methods reach their siblings as closures, not through `this`.",
        },
        // Markup names its click action through `act()`, so a mistyped or orphaned `ActionName` fails
        // typecheck instead of rendering a button that silently does nothing.
        {
          selector:
            'TemplateElement[value.raw=/(^|\\s)data-act=/], Literal[value=/(^|\\s)data-act=/]',
          message:
            "Write `${act('…')}` from templates.ts: a raw `data-act` string escapes the `ActionName` check.",
        },
      ],
    },
  },
  {
    // Reading `localStorage` itself throws when the browser blocks storage, and a throw at load
    // stops the app before it draws. state.ts guards it once, in `browserStorage()`.
    files: ['apps/web/src/**/*.{ts,astro}'],
    ignores: ['apps/web/src/scripts/state.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...['localStorage', 'sessionStorage'].map(name => ({
          name,
          message:
            'Use `browserStorage()` from state.ts: reading it throws when the browser blocks storage.',
        })),
      ],
    },
  },
)
