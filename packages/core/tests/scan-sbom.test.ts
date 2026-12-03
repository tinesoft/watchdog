import { describe, expect, it } from 'vitest'
import { seedReports } from '../src/testing/index.ts'
import { askOsvAbout, dispatch, type SweepData } from '../src/tools/index.ts'
import type { Threat } from '../src/types.ts'

const COLLECTED_AT = '2026-11-26T07:05:00Z'

function sweep(threats: Threat[]): SweepData {
  return {
    threats,
    reports: seedReports.items,
    status: { collectedAt: COLLECTED_AT, sources: [] },
    collectedAt: COLLECTED_AT,
    sample: false,
    stale: false,
    feedUrl: 'https://tinesoft.github.io/watchdog/data/',
    now: new Date('2026-11-26T10:05:00Z'),
  }
}

const threat = (
  id: string,
  eco: Threat['eco'],
  pkg: string,
  affected: string,
  fixed: string,
): Threat => ({
  id,
  title: `${pkg} flaw`,
  summary: '',
  cvss: 8.1,
  severity: 'high',
  published: '2026-11-01',
  product: pkg,
  exploited: false,
  category: 'packages',
  threat: 'bug',
  eco,
  pkg,
  affected,
  fixed,
  kevAction: null,
})

const threats = [
  threat('CVE-2026-1001', 'npm', '@angular/core', '< 17.3.1', '17.3.1'),
  threat('CVE-2026-1002', 'PyPI', 'typing-extensions', '< 4.9.0', '4.9.0'),
  threat('CVE-2026-1003', 'Maven', 'org.apache.logging.log4j:log4j-core', '< 2.17.1', '2.17.1'),
  threat('CVE-2026-1004', 'Go', 'golang.org/x/net', '< 0.23.0', '0.23.0'),
  threat('CVE-2026-1005', 'crates.io', 'tokio', '< 1.38.0', '1.38.0'),
  threat('CVE-2026-1006', 'RubyGems', 'rack', '< 3.0.9', '3.0.9'),
  threat('CVE-2026-1007', 'Packagist', 'guzzlehttp/guzzle', '< 7.8.2', '7.8.2'),
  threat('CVE-2026-1008', 'NuGet', 'Newtonsoft.Json', '< 13.0.1', '13.0.1'),
  threat('CVE-2026-1009', 'npm', 'my-image', '< 9.0.0', '9.0.0'),
]

const scan = (contents: { fileName?: string; text: string }[], over = threats) => {
  const r = dispatch('scan_dependencies', { contents }, sweep(over))
  if ('error' in r) throw new Error(r.error)
  return r
}
const found = (r: ReturnType<typeof scan>) =>
  r.structured.findings.map(f => [f.dep.eco, f.dep.name, f.dep.version, f.cmd])

const cdx = (components: unknown[], extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    bomFormat: 'CycloneDX',
    specVersion: '1.5',
    version: 1,
    metadata: {
      component: {
        type: 'application',
        name: 'my-image',
        version: '1.0.0',
        purl: 'pkg:npm/my-image@1.0.0',
      },
    },
    components,
    ...extra,
  })

describe('scan_dependencies: CycloneDX SBOMs', () => {
  const ANGULAR = cdx([
    {
      type: 'library',
      name: 'core',
      group: '@angular',
      version: '17.0.0',
      purl: 'pkg:npm/%40angular/core@17.0.0',
    },
  ])

  it('reads a CycloneDX SBOM by its names and by its content, with the default fix command', () => {
    for (const fileName of [
      'bom.json',
      'sbom.json',
      'dist/app.cdx.json',
      'app.spdx.json',
      'image.sbom.json',
      'whatever.json',
      undefined,
    ]) {
      const r = scan([{ fileName, text: ANGULAR }])
      expect(r.structured.files).toEqual([
        { path: fileName ?? 'contents[0]', format: 'CycloneDX', deps: 1 },
      ])
      expect(found(r)).toEqual([
        ['npm', '@angular/core', '17.0.0', 'npm install @angular/core@17.3.1'],
      ])
    }
  })

  it('maps package URLs to all eight ecosystems, decoding them, with the default fix commands', () => {
    const r = scan([
      {
        fileName: 'bom.json',
        text: cdx([
          { name: 'typing_extensions', purl: 'pkg:pypi/Typing_Extensions@4.8.0' },
          {
            name: 'log4j-core',
            purl: 'pkg:maven/org.apache.logging.log4j/log4j-core@2.14.1?type=jar',
          },
          { name: 'net', purl: 'pkg:golang/golang.org/x/net@v0.17.0' },
          { name: 'tokio', purl: 'pkg:cargo/tokio@1.37.0' },
          // No version in the package URL: the component's own version stands.
          { name: 'rack', version: '3.0.8', purl: 'pkg:gem/rack' },
          { name: 'guzzle', purl: 'pkg:composer/guzzlehttp/guzzle@7.8.1' },
          { name: 'Newtonsoft.Json', purl: 'pkg:nuget/Newtonsoft.Json@12.0.3#lib/net45' },
        ]),
      },
    ])
    expect(new Set(found(r))).toEqual(
      new Set([
        ['PyPI', 'typing-extensions', '4.8.0', 'pip install typing-extensions==4.9.0'],
        [
          'Maven',
          'org.apache.logging.log4j:log4j-core',
          '2.14.1',
          'mvn versions:use-dep-version -Dincludes=org.apache.logging.log4j:log4j-core -DdepVersion=2.17.1 -DforceVersion=true',
        ],
        ['Go', 'golang.org/x/net', '0.17.0', 'go get golang.org/x/net@v0.23.0'],
        ['crates.io', 'tokio', '1.37.0', 'cargo update -p tokio --precise 1.38.0'],
        ['RubyGems', 'rack', '3.0.8', 'bundle update --conservative rack'],
        ['Packagist', 'guzzlehttp/guzzle', '7.8.1', 'composer require "guzzlehttp/guzzle:^7.8.2"'],
        [
          'NuGet',
          'Newtonsoft.Json',
          '12.0.3',
          'dotnet add package Newtonsoft.Json --version 13.0.1',
        ],
      ]),
    )
  })

  const IMAGE = cdx([
    {
      name: 'app',
      purl: 'pkg:npm/app@2.0.0',
      // Bundled inside app: scanned too.
      components: [{ name: 'tokio', purl: 'pkg:cargo/tokio@1.37.0' }],
    },
    { name: 'libc6', purl: 'pkg:deb/debian/libc6@2.36-9?arch=amd64' },
    { name: 'openssl', purl: 'pkg:deb/debian/openssl@3.0.11' },
    { name: 'zlib', purl: 'pkg:rpm/redhat/zlib@1.2.11' },
    { name: 'left-pad', purl: 'pkg:npm/left-pad' },
    { name: 'mystery.so' },
  ])

  it('scans nested components and counts the ones it could not check, by reason', () => {
    const r = scan([
      { fileName: 'image.cdx.json', text: IMAGE },
      { fileName: 'package-lock.json', text: '{"lockfileVersion":3,"packages":{"":{}}}' },
    ])
    expect(found(r)).toEqual([
      ['crates.io', 'tokio', '1.37.0', 'cargo update -p tokio --precise 1.38.0'],
    ])
    expect(r.structured.files).toEqual([
      { path: 'image.cdx.json', format: 'CycloneDX', deps: 2 },
      { path: 'package-lock.json', format: 'package-lock.json', deps: 0 },
    ])
    expect(r.structured.notChecked).toEqual([
      {
        file: 'image.cdx.json',
        count: 5,
        reasons: { deb: 2, rpm: 1, 'no version': 1, 'no package URL': 1 },
      },
    ])
    const lines = r.text.split('\n')
    const at = lines.findIndex(l => l.includes('not checked'))
    expect(lines[at]).toBe(
      '5 components not checked: 2 deb · 1 rpm · 1 no version · 1 no package URL.',
    )
    expect(at).toBeGreaterThan(lines.findIndex(l => l.startsWith('1. tokio')))
  })

  it('has nothing not checked for lockfiles and manifests', () => {
    const r = scan([{ fileName: 'package.json', text: '{"dependencies":{"left-pad":"1.3.0"}}' }])
    expect(r.structured.notChecked).toEqual([])
    expect(r.text).not.toContain('not checked')
  })

  it('sends OSV.dev only the components it could check', async () => {
    const bodies: string[] = []
    const fetchFn = (async (_url: string, init: RequestInit) => {
      bodies.push(String(init.body))
      return new Response(JSON.stringify({ results: [] }))
    }) as unknown as typeof fetch
    await askOsvAbout([{ fileName: 'bom.json', text: IMAGE }], [], fetchFn)
    expect(bodies.map(b => JSON.parse(b))).toEqual([
      {
        queries: [
          { package: { name: 'app', ecosystem: 'npm' }, version: '2.0.0' },
          { package: { name: 'tokio', ecosystem: 'crates.io' }, version: '1.37.0' },
        ],
      },
    ])
  })

  it('skips a file with an SBOM name whose content is not a supported SBOM', () => {
    const r = scan([
      { fileName: 'bom.json', text: '{"dependencies":{"left-pad":"1.3.0"}}' },
      { fileName: 'app.cdx.json', text: '<bom xmlns="http://cyclonedx.org/schema/bom/1.5"/>' },
    ])
    expect(r.structured.files).toEqual([])
    expect(r.structured.unparsed).toEqual(['bom.json', 'app.cdx.json'])
  })
})

const spdxPkg = (id: string, name: string, purl?: string, versionInfo?: string) => ({
  SPDXID: `SPDXRef-Package-${id}`,
  name,
  ...(versionInfo ? { versionInfo } : {}),
  downloadLocation: 'NOASSERTION',
  externalRefs: [
    {
      referenceCategory: 'SECURITY',
      referenceType: 'cpe23Type',
      referenceLocator: `cpe:2.3:a:${name}:${name}:*:*:*:*:*:*:*:*`,
    },
    ...(purl
      ? [{ referenceCategory: 'PACKAGE-MANAGER', referenceType: 'purl', referenceLocator: purl }]
      : []),
  ],
})

const spdx = (packages: unknown[], extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    spdxVersion: 'SPDX-2.3',
    dataLicense: 'CC0-1.0',
    SPDXID: 'SPDXRef-DOCUMENT',
    name: 'my-image',
    documentNamespace: 'https://example.com/my-image',
    creationInfo: { created: '2026-11-26T07:05:00Z', creators: ['Tool: syft'] },
    documentDescribes: ['SPDXRef-Package-image'],
    packages: [spdxPkg('image', 'my-image', 'pkg:npm/my-image@1.0.0'), ...packages],
    relationships: [
      {
        spdxElementId: 'SPDXRef-DOCUMENT',
        relationshipType: 'DESCRIBES',
        relatedSpdxElement: 'SPDXRef-Package-image',
      },
    ],
    ...extra,
  })

describe('scan_dependencies: SPDX SBOMs', () => {
  const ANGULAR = spdx([spdxPkg('angular', '@angular/core', 'pkg:npm/%40angular/core@17.0.0')])

  it('reads an SPDX 2.x JSON SBOM by its names and by its content, with the default fix command', () => {
    for (const fileName of [
      'bom.json',
      'sbom.json',
      'app.cdx.json',
      'dist/app.spdx.json',
      'image.sbom.json',
      'whatever.json',
      undefined,
    ]) {
      const r = scan([{ fileName, text: ANGULAR }])
      expect(r.structured.files).toEqual([
        { path: fileName ?? 'contents[0]', format: 'SPDX', deps: 1 },
      ])
      expect(found(r)).toEqual([
        ['npm', '@angular/core', '17.0.0', 'npm install @angular/core@17.3.1'],
      ])
    }
    const v22 = scan([{ text: ANGULAR.replace('SPDX-2.3', 'SPDX-2.2') }])
    expect(v22.structured.files).toEqual([{ path: 'contents[0]', format: 'SPDX', deps: 1 }])
  })

  it('maps purl external references to all eight ecosystems, like CycloneDX', () => {
    const r = scan([
      {
        fileName: 'app.spdx.json',
        text: spdx([
          spdxPkg('py', 'typing_extensions', 'pkg:pypi/Typing_Extensions@4.8.0'),
          spdxPkg(
            'log4j',
            'log4j-core',
            'pkg:maven/org.apache.logging.log4j/log4j-core@2.14.1?type=jar',
          ),
          spdxPkg('net', 'net', 'pkg:golang/golang.org/x/net@v0.17.0'),
          spdxPkg('tokio', 'tokio', 'pkg:cargo/tokio@1.37.0'),
          // No version in the package URL: the package's versionInfo stands.
          spdxPkg('rack', 'rack', 'pkg:gem/rack', '3.0.8'),
          spdxPkg('guzzle', 'guzzle', 'pkg:composer/guzzlehttp/guzzle@7.8.1'),
          spdxPkg('nj', 'Newtonsoft.Json', 'pkg:nuget/Newtonsoft.Json@12.0.3'),
        ]),
      },
    ])
    expect(new Set(found(r).map(([eco, name, version]) => `${eco} ${name} ${version}`))).toEqual(
      new Set([
        'PyPI typing-extensions 4.8.0',
        'Maven org.apache.logging.log4j:log4j-core 2.14.1',
        'Go golang.org/x/net 0.17.0',
        'crates.io tokio 1.37.0',
        'RubyGems rack 3.0.8',
        'Packagist guzzlehttp/guzzle 7.8.1',
        'NuGet Newtonsoft.Json 12.0.3',
      ]),
    )
  })

  it('counts the packages it could not check, by reason, and not the document subject', () => {
    const r = scan([
      {
        fileName: 'image.spdx.json',
        text: spdx([
          spdxPkg('tokio', 'tokio', 'pkg:cargo/tokio@1.37.0'),
          spdxPkg('libc6', 'libc6', 'pkg:deb/debian/libc6@2.36-9?arch=amd64'),
          spdxPkg('zlib', 'zlib', 'pkg:rpm/redhat/zlib@1.2.11'),
          spdxPkg('left-pad', 'left-pad', 'pkg:npm/left-pad'),
          spdxPkg('mystery', 'mystery.so', undefined, '1.0'),
          { SPDXID: 'SPDXRef-bare', name: 'bare' },
        ]),
      },
    ])
    expect(found(r)).toEqual([
      ['crates.io', 'tokio', '1.37.0', 'cargo update -p tokio --precise 1.38.0'],
    ])
    expect(r.structured.files).toEqual([{ path: 'image.spdx.json', format: 'SPDX', deps: 1 }])
    expect(r.structured.notChecked).toEqual([
      {
        file: 'image.spdx.json',
        count: 5,
        reasons: { deb: 1, rpm: 1, 'no version': 1, 'no package URL': 2 },
      },
    ])
    expect(r.text).toContain(
      '5 components not checked: 2 no package URL · 1 deb · 1 rpm · 1 no version.',
    )
  })

  it('does not recognise SPDX 3.0, tag-value or RDF as an SBOM', () => {
    const spdx3 = JSON.stringify({
      '@context': 'https://spdx.org/rdf/3.0.1/spdx-context.jsonld',
      '@graph': [
        {
          type: 'software_Package',
          name: 'left-pad',
          externalIdentifier: [
            { externalIdentifierType: 'packageUrl', identifier: 'pkg:npm/left-pad@1.3.0' },
          ],
        },
      ],
    })
    const spdx3Version = ANGULAR.replace('SPDX-2.3', 'SPDX-3.0')
    const tagValue =
      'SPDXVersion: SPDX-2.3\nDataLicense: CC0-1.0\nPackageName: left-pad\nExternalRef: PACKAGE-MANAGER purl pkg:npm/left-pad@1.3.0\n'
    const rdf = '<rdf:RDF xmlns:spdx="http://spdx.org/rdf/terms#"><spdx:SpdxDocument/></rdf:RDF>'
    const r = scan([
      { fileName: 'a.spdx.json', text: spdx3 },
      { fileName: 'b.spdx.json', text: spdx3Version },
      { fileName: 'c.spdx.json', text: tagValue },
      { fileName: 'd.spdx.json', text: rdf },
    ])
    expect(r.structured.files).toEqual([])
    expect(r.structured.unparsed).toEqual([
      'a.spdx.json',
      'b.spdx.json',
      'c.spdx.json',
      'd.spdx.json',
    ])
    for (const text of [tagValue, rdf, spdx3Version])
      expect(scan([{ text }]).structured.files).toEqual([])
  })

  it('still sniffs an unnamed composer.lock by its packages', () => {
    const r = scan([
      { text: '{"packages":[{"name":"laravel/framework","version":"v10.1.0"}],"packages-dev":[]}' },
    ])
    expect(r.structured.files).toEqual([{ path: 'contents[0]', format: 'composer.lock', deps: 1 }])
  })
})
