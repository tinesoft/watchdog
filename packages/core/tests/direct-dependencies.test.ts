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
