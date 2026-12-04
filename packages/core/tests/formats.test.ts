import { describe, expect, it } from 'vitest'
import { detectFormat, matchDeps, parseDeps, readDeps, scanFormatOf } from '../src/scan.ts'
import type { Threat } from '../src/types.ts'

const GRADLE_LOCK = `# This is a Gradle generated file for dependency locking.
# Manual edits can break the build and are not advised.
# This file is expected to be part of source control.
com.fasterxml.jackson.core:jackson-databind:2.13.0=compileClasspath,runtimeClasspath
org.apache.logging.log4j:log4j-api:2.14.1=runtimeClasspath
org.apache.logging.log4j:log4j-core:2.14.1=compileClasspath,runtimeClasspath
org.apache.logging.log4j:log4j-core:2.14.1=testRuntimeClasspath
empty=annotationProcessor
`

const NUGET_LOCK = JSON.stringify({
  version: 1,
  dependencies: {
    'net8.0': {
      'Newtonsoft.Json': {
        type: 'Direct',
        requested: '[12.0.3, )',
        resolved: '12.0.3',
        contentHash: 'abc',
      },
      'System.Text.Encodings.Web': { type: 'Transitive', resolved: '4.7.1', contentHash: 'def' },
      'My.Library': { type: 'Project' },
    },
    'net6.0': {
      'Newtonsoft.Json': { type: 'Direct', requested: '[12.0.3, )', resolved: '12.0.3' },
    },
  },
})

const CSPROJ = `<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <TargetFramework>net8.0</TargetFramework>
  </PropertyGroup>
  <ItemGroup>
    <PackageReference Include="Newtonsoft.Json" Version="12.0.3" />
    <PackageReference Include="Serilog">
      <Version>2.10.0</Version>
    </PackageReference>
    <PackageReference Include="Central.Managed" />
    <PackageReference Include="Newtonsoft.Json" Version="12.0.3" />
  </ItemGroup>
</Project>
`

describe('Gradle and .NET files', () => {
  it('reads the resolved versions in gradle.lockfile, once each', () =>
    expect(parseDeps(GRADLE_LOCK, 'gradle.lockfile')).toEqual([
      {
        name: 'com.fasterxml.jackson.core:jackson-databind',
        version: '2.13.0',
        eco: 'Maven',
        format: 'gradle.lockfile',
      },
      {
        name: 'org.apache.logging.log4j:log4j-api',
        version: '2.14.1',
        eco: 'Maven',
        format: 'gradle.lockfile',
      },
      {
        name: 'org.apache.logging.log4j:log4j-core',
        version: '2.14.1',
        eco: 'Maven',
        format: 'gradle.lockfile',
      },
    ]))
  it('reads direct and transitive entries in packages.lock.json, once each', () =>
    expect(parseDeps(NUGET_LOCK, 'packages.lock.json')).toEqual([
      {
        name: 'Newtonsoft.Json',
        version: '12.0.3',
        eco: 'NuGet',
        format: 'packages.lock.json',
        direct: true,
      },
      {
        name: 'System.Text.Encodings.Web',
        version: '4.7.1',
        eco: 'NuGet',
        format: 'packages.lock.json',
        direct: false,
      },
    ]))
  it('reads PackageReference in a .csproj and skips one with no Version', () =>
    expect(parseDeps(CSPROJ, 'src/Api/Api.csproj')).toEqual([
      {
        name: 'Newtonsoft.Json',
        version: '12.0.3',
        eco: 'NuGet',
        format: '*.csproj',
        direct: true,
      },
      { name: 'Serilog', version: '2.10.0', eco: 'NuGet', format: '*.csproj', direct: true },
    ]))
  it('sniffs the three formats from pasted text', () => {
    expect(detectFormat(GRADLE_LOCK)).toBe('gradle.lockfile')
    expect(detectFormat(NUGET_LOCK)).toBe('packages.lock.json')
    expect(detectFormat(CSPROJ)).toBe('*.csproj')
  })
  it('matches *.csproj by extension and the others by name', () => {
    expect(scanFormatOf('Api.csproj')).toBe('*.csproj')
    expect(scanFormatOf('/repo/services/api/pom.xml')).toBe('pom.xml')
    expect(scanFormatOf('gradle.lockfile')).toBe('gradle.lockfile')
    expect(scanFormatOf('build.gradle')).toBeNull()
    expect(scanFormatOf('Dockerfile')).toBeNull()
  })
})

describe('the Maven command follows the file', () => {
  const log4j: Threat = {
    id: 'CVE-2021-44228',
    title: 'Log4Shell',
    summary: '',
    cvss: 10,
    severity: 'critical',
    published: '2021-12',
    product: 'log4j',
    exploited: true,
    category: 'packages',
    threat: 'bug',
    eco: 'Maven',
    pkg: 'org.apache.logging.log4j:log4j-core',
    affected: '2.0-beta9 – 2.14.1',
    fixed: '2.17.1 (Java 8+)',
    kevAction: null,
  }
  it('gives a gradle.lockfile finding the Gradle line', () =>
    expect(matchDeps(parseDeps(GRADLE_LOCK, 'gradle.lockfile'), [log4j])[0]!.cmd).toBe(
      'implementation("org.apache.logging.log4j:log4j-core:2.17.1")',
    ))
  it('gives a pom.xml finding the mvn command', () => {
    const pom =
      '<project><dependencies><dependency><groupId>org.apache.logging.log4j</groupId><artifactId>log4j-core</artifactId><version>2.14.1</version></dependency></dependencies></project>'
    expect(matchDeps(parseDeps(pom, 'pom.xml'), [log4j])[0]!.cmd).toMatch(
      /^mvn versions:use-dep-version /,
    )
  })
})

describe('readDeps', () => {
  it('tells a file it cannot parse from one with no dependencies', () => {
    expect(readDeps('{ not json', 'package.json')).toBeNull()
    expect(readDeps('{}', 'package.json')).toEqual([])
    expect(readDeps('hello', 'notes.txt')).toBeNull()
  })
})
