#!/usr/bin/env node
// Fails when UI copy uses a term GLOSSARY.md lists under _Avoid_ with "(in UI copy)".
// The note qualifies the term right before it: "EPSS (in UI copy), exploitability" bans EPSS in UI copy only.
// Terms match case-sensitively as whole words, so identifiers like `kevAction` or `EPSS_BAND` pass.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const root = new URL('..', import.meta.url).pathname
const UI_COPY = ['apps/web/src', 'docs/design/Main.dc.html']
const EXT = /\.(ts|astro|json|html)$/

const terms = []
for (const line of readFileSync(join(root, 'GLOSSARY.md'), 'utf8').split('\n')) {
  const m = line.match(/^_Avoid_:\s*(.*)$/)
  if (!m) continue
  for (const item of m[1].split(',')) {
    const t = item.match(/^\s*(.+?)\s*\(in UI copy\)\s*$/)
    if (t) terms.push(t[1])
  }
}

const files = p => {
  const abs = join(root, p)
  if (!statSync(abs).isDirectory()) return [abs]
  return readdirSync(abs, { recursive: true })
    .map(f => join(abs, f))
    .filter(f => EXT.test(f) && statSync(f).isFile())
}

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const hits = []
for (const file of UI_COPY.flatMap(files)) {
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      for (const term of terms)
        if (new RegExp(`(?<![\\w-])${esc(term)}(?![\\w-])`).test(line))
          hits.push(
            `${relative(root, file)}:${i + 1}: "${term}" is a GLOSSARY _Avoid_ term in UI copy`,
          )
    })
}

if (hits.length) {
  console.error(hits.join('\n'))
  console.error(`\n${hits.length} hit(s). Use the glossary term instead; see GLOSSARY.md.`)
  process.exit(1)
}
console.log(`UI copy clear of ${terms.length} glossary _Avoid_ term(s): ${terms.join(', ')}`)
