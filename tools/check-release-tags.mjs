// Fails when a release group's current version has no tag under its releaseTag.pattern in nx.json.
// nx release finds a group's last release by that pattern and, finding none, falls back to the version on
// disk silently: the next changelog then spans the whole history. Needs the tags (fetch-depth: 0).
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const read = path => JSON.parse(readFileSync(path, 'utf8'))
const groups = read('nx.json').release.groups
const tags = new Set(
  execFileSync('git', ['tag', '--list'], { encoding: 'utf8' }).split('\n').filter(Boolean),
)

const missing = []
for (const [group, { projects, releaseTag }] of Object.entries(groups)) {
  for (const project of projects) {
    const { version } = read(`apps/${project}/package.json`)
    // 0.0.0 is a group that has never had its first release.
    if (version === '0.0.0') continue
    const tag = releaseTag.pattern
      .replaceAll('{version}', version)
      .replaceAll('{projectName}', project)
    if (!tags.has(tag)) missing.push(`${group}: ${project}@${version} has no tag ${tag}`)
  }
}
if (missing.length) {
  console.error(
    `Release tags missing for releaseTag.pattern in nx.json:\n${missing.join('\n')}\n` +
      'Change the pattern back, or retag the existing releases under the new one.',
  )
  process.exit(1)
}
