import { describe, expect, it } from 'vitest'
import { readScan } from '../src/scan.ts'

/** The packages a file's read marks as Direct dependencies, and whether its format can tell. */
const direct = (text: string, fileName: string) => {
  const r = readScan(text, fileName)!
  return {
    tellsDirect: r.tellsDirect,
    direct: r.deps.filter(d => d.direct).map(d => `${d.name}@${d.version}`),
    pulledIn: r.deps.filter(d => d.direct === false).map(d => `${d.name}@${d.version}`),
  }
}

describe('manifests count every package as a Direct dependency', () => {
  it('package.json', () =>
    expect(
      direct(
        JSON.stringify({ dependencies: { next: '^15.1.0' }, devDependencies: { vitest: '4.0.0' } }),
        'package.json',
      ),
    ).toEqual({ tellsDirect: true, direct: ['next@15.1.0', 'vitest@4.0.0'], pulledIn: [] }))

  it('requirements.txt', () =>
    expect(direct('Django==5.0.2\nrequests==2.31.0\n', 'requirements.txt')).toEqual({
      tellsDirect: true,
      direct: ['django@5.0.2', 'requests@2.31.0'],
      pulledIn: [],
    }))

  it('pom.xml', () =>
    expect(
      direct(
        '<project><dependencies><dependency><groupId>org.apache.logging.log4j</groupId><artifactId>log4j-core</artifactId><version>2.14.1</version></dependency></dependencies></project>',
        'pom.xml',
      ),
    ).toEqual({
      tellsDirect: true,
      direct: ['org.apache.logging.log4j:log4j-core@2.14.1'],
      pulledIn: [],
    }))

  it('a .csproj', () =>
    expect(
      direct(
        '<Project Sdk="Microsoft.NET.Sdk"><ItemGroup><PackageReference Include="Serilog" Version="2.10.0" /></ItemGroup></Project>',
        'Api.csproj',
      ),
    ).toEqual({ tellsDirect: true, direct: ['Serilog@2.10.0'], pulledIn: [] }))
})

describe("a format that can't tell marks no package", () => {
  it.each([
    ['Cargo.lock', '[[package]]\nname = "tokio"\nversion = "1.37.0"\n'],
    ['gradle.lockfile', 'org.apache.logging.log4j:log4j-core:2.14.1=runtimeClasspath\n'],
    [
      'composer.lock',
      '{"packages":[{"name":"laravel/framework","version":"v10.1.0"}],"packages-dev":[]}',
    ],
    [
      'package-lock.json',
      JSON.stringify({ lockfileVersion: 1, dependencies: { a: { version: '1.0.0' } } }),
    ],
  ])('%s', (fileName, text) => {
    const r = readScan(text, fileName)!
    expect(r.tellsDirect).toBe(false)
    expect(r.deps.length).toBeGreaterThan(0)
    expect(r.deps.every(d => !('direct' in d))).toBe(true)
  })
})

describe("CycloneDX: the main component's graph entry lists the Direct dependencies", () => {
  const lib = (name: string, version: string) => ({
    type: 'library',
    name,
    version,
    purl: `pkg:npm/${name}@${version}`,
    'bom-ref': `pkg:npm/${name}@${version}`,
  })
  const bom = (
    main: Record<string, unknown> | null,
    components: unknown[],
    dependencies?: unknown,
  ) =>
    JSON.stringify({
      bomFormat: 'CycloneDX',
      specVersion: '1.5',
      version: 1,
      metadata: main ? { component: { type: 'application', name: 'app', ...main } } : {},
      components,
      ...(dependencies ? { dependencies } : {}),
    })
  const components = [
    lib('express', '4.18.2'),
    lib('body-parser', '1.20.1'),
    lib('lodash', '4.17.21'),
    {
      type: 'library',
      name: 'zlib',
      version: '1.2.13',
      purl: 'pkg:deb/debian/zlib@1.2.13',
      'bom-ref': 'zlib',
    },
  ]
  const graph = [
    { ref: 'app', dependsOn: ['pkg:npm/express@4.18.2', 'pkg:npm/lodash@4.17.21', 'zlib'] },
    { ref: 'pkg:npm/express@4.18.2', dependsOn: ['pkg:npm/body-parser@1.20.1'] },
  ]

  it('marks the components the main component depends on as direct, the rest as pulled in', () =>
    expect(direct(bom({ 'bom-ref': 'app' }, components, graph), 'bom.json')).toEqual({
      tellsDirect: true,
      direct: ['express@4.18.2', 'lodash@4.17.21'],
      pulledIn: ['body-parser@1.20.1'],
    }))

  it('finds Direct dependencies among nested components too', () =>
    expect(
      direct(
        bom(
          { 'bom-ref': 'app' },
          [{ ...lib('express', '4.18.2'), components: [lib('qs', '6.11.0')] }],
          [{ ref: 'app', dependsOn: ['pkg:npm/qs@6.11.0'] }],
        ),
        'bom.json',
      ),
    ).toEqual({ tellsDirect: true, direct: ['qs@6.11.0'], pulledIn: ['express@4.18.2'] }))

  it('leaves not-checked components out, even a direct one', () => {
    const r = readScan(bom({ 'bom-ref': 'app' }, components, graph), 'bom.json')!
    expect(r.deps.map(d => d.name)).toEqual(['express', 'body-parser', 'lodash'])
    expect(r.notChecked).toEqual({ deb: 1 })
  })

  it.each([
    ['no graph', bom({ 'bom-ref': 'app' }, components)],
    ['no main component', bom(null, components, graph)],
    ['a main component without a bom-ref', bom({}, components, graph)],
    ['no graph entry for the main component', bom({ 'bom-ref': 'other' }, components, graph)],
  ])("can't tell with %s", (_, text) => {
    const r = readScan(text, 'bom.json')!
    expect(r.tellsDirect).toBe(false)
    expect(r.deps).toHaveLength(3)
    expect(r.deps.every(d => !('direct' in d))).toBe(true)
  })
})

describe("SPDX can't tell", () => {
  it('marks no package, even with DEPENDS_ON relationships', () => {
    const r = readScan(
      JSON.stringify({
        spdxVersion: 'SPDX-2.3',
        SPDXID: 'SPDXRef-DOCUMENT',
        packages: [
          {
            SPDXID: 'SPDXRef-lodash',
            versionInfo: '4.17.21',
            externalRefs: [{ referenceType: 'purl', referenceLocator: 'pkg:npm/lodash@4.17.21' }],
          },
        ],
        relationships: [
          {
            spdxElementId: 'SPDXRef-DOCUMENT',
            relationshipType: 'DEPENDS_ON',
            relatedSpdxElement: 'SPDXRef-lodash',
          },
        ],
      }),
      'sbom.spdx.json',
    )!
    expect(r.tellsDirect).toBe(false)
    expect(r.deps).toHaveLength(1)
    expect(r.deps.every(d => !('direct' in d))).toBe(true)
  })
})

describe('go.mod', () => {
  it('counts a requirement without `// indirect` as direct, and the Go version too', () =>
    expect(
      direct(
        `module example.com/app

go 1.22

require github.com/gin-gonic/gin v1.9.1

require (
\tgolang.org/x/net v0.24.0
\tgithub.com/bytedance/sonic v1.11.6 // indirect
\tgolang.org/x/sys v0.19.0 //indirect
)
`,
        'go.mod',
      ),
    ).toEqual({
      tellsDirect: true,
      direct: ['stdlib@1.22.0', 'github.com/gin-gonic/gin@1.9.1', 'golang.org/x/net@0.24.0'],
      pulledIn: ['github.com/bytedance/sonic@1.11.6', 'golang.org/x/sys@0.19.0'],
    }))
})

describe('packages.lock.json', () => {
  it('counts `"type": "Direct"` as direct in any target framework', () =>
    expect(
      direct(
        JSON.stringify({
          version: 2,
          dependencies: {
            'net8.0': {
              Serilog: { type: 'Direct', requested: '[2.10.0, )', resolved: '2.10.0' },
              'System.Memory': { type: 'Transitive', resolved: '4.5.5' },
              'Polly.Core': {
                type: 'CentralTransitive',
                requested: '[8.0.0, )',
                resolved: '8.0.0',
              },
              'My.Library': { type: 'Project' },
            },
            'net6.0': {
              Serilog: { type: 'Transitive', resolved: '2.10.0' },
              'Newtonsoft.Json': { type: 'Direct', requested: '[13.0.3, )', resolved: '13.0.3' },
            },
          },
        }),
        'packages.lock.json',
      ),
    ).toEqual({
      tellsDirect: true,
      direct: ['Serilog@2.10.0', 'Newtonsoft.Json@13.0.3'],
      pulledIn: ['System.Memory@4.5.5', 'Polly.Core@8.0.0'],
    }))
})

describe('Gemfile.lock', () => {
  it('counts the gems in the DEPENDENCIES section as direct, from any source', () =>
    expect(
      direct(
        `GIT
  remote: https://github.com/rails/rails.git
  revision: abc123
  specs:
    rails (7.1.3)
      actionpack (= 7.1.3)

PATH
  remote: engines/billing
  specs:
    billing (0.1.0)
      money (~> 6.16)

GEM
  remote: https://rubygems.org/
  specs:
    actionpack (7.1.3)
      rack (>= 2.2.4)
    money (6.16.0)
    nokogiri (1.16.2-x86_64-linux)
      racc (~> 1.4)
    racc (1.7.3)
    rack (3.0.9)

PLATFORMS
  x86_64-linux

DEPENDENCIES
  billing!
  nokogiri (~> 1.16)
  rails!

BUNDLED WITH
   2.5.6
`,
        'Gemfile.lock',
      ),
    ).toEqual({
      tellsDirect: true,
      direct: ['rails@7.1.3', 'billing@0.1.0', 'nokogiri@1.16.2-x86_64-linux'],
      pulledIn: ['actionpack@7.1.3', 'money@6.16.0', 'racc@1.7.3', 'rack@3.0.9'],
    }))
})

describe('uv.lock', () => {
  it("counts the root package's dependencies as direct, dev and optional ones too", () =>
    expect(
      direct(
        `version = 1
requires-python = ">=3.11"

[[package]]
name = "asgiref"
version = "3.7.2"
source = { registry = "https://pypi.org/simple" }

[[package]]
name = "Django"
version = "4.2.7"
source = { registry = "https://pypi.org/simple" }
dependencies = [
    { name = "asgiref" },
    { name = "sqlparse" },
]

[[package]]
name = "my-app"
version = "0.1.0"
source = { editable = "." }
dependencies = [
    { name = "django" },
    { name = "passlib", extra = ["bcrypt"], marker = "sys_platform != 'win32'" },
]

[package.optional-dependencies]
postgres = [
    { name = "psycopg" },
]

[package.dev-dependencies]
dev = [{ name = "pytest" }]

[package.metadata]
requires-dist = [
    { name = "django", specifier = ">=4.2" },
    { name = "sqlparse", specifier = ">=0.4" },
]

[[package]]
name = "passlib"
version = "1.7.4"
source = { registry = "https://pypi.org/simple" }

[[package]]
name = "psycopg"
version = "3.1.18"
source = { registry = "https://pypi.org/simple" }

[[package]]
name = "pytest"
version = "8.0.0"
source = { registry = "https://pypi.org/simple" }

[[package]]
name = "sqlparse"
version = "0.4.4"
source = { registry = "https://pypi.org/simple" }
`,
        'uv.lock',
      ),
    ).toEqual({
      tellsDirect: true,
      direct: ['django@4.2.7', 'passlib@1.7.4', 'psycopg@3.1.18', 'pytest@8.0.0'],
      pulledIn: ['asgiref@3.7.2', 'sqlparse@0.4.4'],
    }))

  it("counts a workspace member's dependencies as direct", () =>
    expect(
      direct(
        `version = 1
requires-python = ">=3.12"

[manifest]
members = ["api", "core-lib"]

[[package]]
name = "api"
version = "0.1.0"
source = { virtual = "." }
dependencies = [
    { name = "core-lib" },
    { name = "fastapi" },
]

[[package]]
name = "core-lib"
version = "0.1.0"
source = { editable = "packages/core-lib" }
dependencies = [{ name = "pydantic" }]

[[package]]
name = "fastapi"
version = "0.110.0"
source = { registry = "https://pypi.org/simple" }
dependencies = [
    { name = "pydantic" },
    { name = "starlette" },
]

[[package]]
name = "pydantic"
version = "2.6.4"
source = { registry = "https://pypi.org/simple" }

[[package]]
name = "starlette"
version = "0.36.3"
source = { registry = "https://pypi.org/simple" }
`,
        'uv.lock',
      ),
    ).toEqual({
      tellsDirect: true,
      direct: ['fastapi@0.110.0', 'pydantic@2.6.4'],
      pulledIn: ['starlette@0.36.3'],
    }))
})
