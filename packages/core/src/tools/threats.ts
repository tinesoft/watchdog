import * as z from 'zod/v4'
import { fixCommands, versionMajor } from '../fixcmd.ts'
import { isMine, matchStack } from '../match.ts'
import { byRiskOrder } from '../risk.ts'
import { splitStackEntry } from '../stack.ts'
import type { ExploitLikelihood, FieldReport, Threat } from '../types.ts'
import { threatUrl } from './site.ts'
import { TRIAGE_LABEL, type UserFields, userFieldsShape } from './user.ts'

const SEVERITIES = ['medium', 'high', 'critical'] as const
const CATEGORIES = ['packages', 'languages', 'os', 'ai', 'tools', 'supply'] as const
export const severitySchema = z.enum(SEVERITIES)

/**
 * Finds Threats by id as an agent types it: trimmed, any case. One lookup for every tool that takes
 * an id, so they agree on what matches.
 */
export function threatFinder(threats: readonly Threat[]): (id: string) => Threat | undefined {
  const byId = new Map(threats.map(t => [t.id.toUpperCase(), t]))
  return id => byId.get(id.trim().toUpperCase())
}
export const categorySchema = z.enum(CATEGORIES)
export const severityRank = (s: string) => SEVERITIES.indexOf(s as (typeof SEVERITIES)[number])

// anyOf rather than a type array, which single-type schema dialects reject.
const nullableString = () => z.union([z.string(), z.null()])

export const stackInput = z
  .array(z.string().min(1))
  .max(200)
  .optional()
  .describe(
    'The user\'s Stack: their Stack entries, one per product or package they run ("next", "log4j", "windows server"), each optionally with the one exact version they run as name@version ("next@15.1.0"). When given, each Threat gets `mine`, `unconfirmed` and `stackVersions`, and Mine counts in the Risk order. A version clears a Threat of its exact package when it is outside the affected versions. A version must be exact (not 7.x, ^1.2 or latest); a call with an invalid entry fails. Nothing is stored.',
  )

/** How one Stack entry with a version reads a Threat. */
export const stackVersionSchema = z.object({
  entry: z.string().describe('The Stack entry, e.g. next@15.1.0'),
  verdict: z
    .enum(['affected', 'not affected', 'unconfirmed'])
    .describe(
      "Whether the version is among the Threat's affected versions, or can't be checked against them",
    ),
  fixTarget: nullableString()
    .optional()
    .describe(
      "When affected: the lowest fixed version on the entry's major version, or null when none is listed",
    ),
  reason: z
    .enum(['range', 'name'])
    .optional()
    .describe(
      "When unconfirmed: `range`, the affected versions are unknown or can't be read; `name`, the entry's name matched but isn't the Threat's exact package",
    ),
})
export type StackVersion = z.infer<typeof stackVersionSchema>

const exploitLikelihoodSchema = z.object({
  score: z.number().describe('The probability of exploitation in the next 30 days, 0–1'),
  percentile: z.number().describe('The share of scored CVEs with a lower Exploit likelihood, 0–1'),
}) satisfies z.ZodType<ExploitLikelihood>

export const compactThreatSchema = z.object({
  id: z.string().describe('The CVE, or the advisory id when there is no CVE'),
  title: z.string(),
  product: z.string(),
  eco: nullableString().describe('Package ecosystem (npm, PyPI, Maven, …), or null'),
  pkg: z.string().describe('Package or product name'),
  cvss: z.number(),
  severity: severitySchema,
  exploited: z.boolean().describe("Listed in CISA's Known Exploited Vulnerabilities catalog"),
  epss: exploitLikelihoodSchema
    .optional()
    .describe(
      "Exploit likelihood: FIRST's EPSS forecast that this Threat is exploited in the next 30 days, a forecast rather than an observation. Absent when FIRST has no estimate, as for a Threat with no CVE",
    ),
  mine: z
    .boolean()
    .optional()
    .describe(
      'Mine: a `stack` entry names it, and no version given clears it; present only when `stack` is given',
    ),
  unconfirmed: z
    .boolean()
    .optional()
    .describe(
      "Mine, but only through versions that can't be checked against its affected versions; present only when `stack` is given",
    ),
  stackVersions: z
    .array(stackVersionSchema)
    .optional()
    .describe(
      'One item per `stack` entry with a version that names this Threat, in Stack order; present only when `stack` is given',
    ),
  published: z.string(),
  fixed: nullableString().describe('Fixed versions, as the Sources give them'),
  url: z.string().describe("The Threat on watchdog's site"),
  discussions: z
    .array(
      z.object({
        site: z.literal('hn'),
        title: z.string(),
        url: z.string().describe('The thread itself'),
        points: z.number(),
        comments: z.number(),
        date: z.string(),
      }),
    )
    .describe(
      'Community threads about this Threat, most points first. A sign of attention, not of exploitation',
    ),
})

export const fullThreatSchema = compactThreatSchema.extend({
  summary: z.string(),
  affected: nullableString().describe('Affected versions, as the Sources give them'),
  kevAction: nullableString().describe("CISA's required action, when Exploited"),
  category: categorySchema,
  advisories: z
    .array(z.object({ source: z.string(), title: z.string(), url: z.string() }))
    .describe("Other Sources' records about this Threat"),
  fixCommands: z
    .array(z.object({ label: z.string(), cmd: z.string() }))
    .describe('One command for each release line with a fix, at its highest fixed version'),
  reports: z
    .array(z.object({ lab: z.string(), title: z.string(), date: z.string(), url: z.string() }))
    .describe('Field reports that name this Threat'),
})

/** As Page tools give them: with the user's Triage status, note and Inbox membership. */
export const pageCompactThreatSchema = compactThreatSchema.extend({
  mine: z.boolean().describe("Mine by the user's Stack, or by `stack` when the call passes one"),
  unconfirmed: z
    .boolean()
    .describe(
      "Mine, but only through versions that can't be checked against its affected versions",
    ),
  stackVersions: z
    .array(stackVersionSchema)
    .describe('One item per Stack entry with a version that names this Threat, in Stack order'),
  ...userFieldsShape,
})
export const pageFullThreatSchema = fullThreatSchema.extend(pageCompactThreatSchema.shape)

export type CompactThreat = z.infer<typeof compactThreatSchema> & Partial<UserFields>
export type FullThreat = z.infer<typeof fullThreatSchema> & Partial<UserFields>

/** `mine`, `unconfirmed` and `stackVersions`: how a Stack reads a Threat. */
function stackFields(t: Threat, stack: readonly string[]) {
  const m = matchStack(t, stack)
  const stackVersions = m.entries.flatMap((e): StackVersion[] => {
    if (e.verdict === 'plain') return []
    if (e.verdict === 'affected')
      return [{ entry: e.entry, verdict: e.verdict, fixTarget: e.fixTarget || null }]
    if (e.verdict === 'unconfirmed')
      return [{ entry: e.entry, verdict: e.verdict, reason: e.reason }]
    return [{ entry: e.entry, verdict: e.verdict }]
  })
  return { mine: m.mine, unconfirmed: m.unconfirmed, stackVersions }
}

/** "next@15.1.0 affected, upgrade to 15.2.3": one version's verdict, as `threatLine` gives it. */
function versionNote(v: StackVersion, pkg: string): string {
  if (v.verdict === 'affected') {
    const major = versionMajor(splitStackEntry(v.entry).version)
    return `${v.entry} affected, ${v.fixTarget ? `upgrade to ${v.fixTarget}` : `no fix on ${major}.x yet`}`
  }
  if (v.verdict === 'not affected') return `${v.entry} not affected`
  return v.reason === 'name'
    ? `${v.entry} unconfirmed, matched by name but the package is ${pkg}`
    : `${v.entry} unconfirmed, its affected versions can’t be compared with it`
}

export function toCompact(
  t: Threat,
  feedUrl: string,
  stack?: readonly string[],
  fields?: ((t: Threat) => UserFields) | null,
): CompactThreat {
  return {
    id: t.id,
    title: t.title,
    product: t.product,
    eco: t.eco,
    pkg: t.pkg,
    cvss: t.cvss,
    severity: t.severity,
    exploited: t.exploited,
    ...(t.epss ? { epss: { ...t.epss } } : {}),
    ...(stack ? stackFields(t, stack) : {}),
    published: t.published,
    fixed: t.fixed,
    url: threatUrl(feedUrl, t.id),
    discussions: t.discussions ?? [],
    ...fields?.(t),
  }
}

export function toFull(
  t: Threat,
  reports: FieldReport[],
  feedUrl: string,
  stack?: readonly string[],
  fields?: ((t: Threat) => UserFields) | null,
): FullThreat {
  const id = t.id.toUpperCase()
  return {
    ...toCompact(t, feedUrl, stack, fields),
    summary: t.summary,
    affected: t.affected,
    kevAction: t.kevAction,
    category: t.category,
    advisories: (t.advisories ?? []).map(a => ({ source: a.source, title: a.title, url: a.url })),
    fixCommands: fixCommands(t),
    reports: reports
      .filter(r => r.cves.some(c => c.toUpperCase() === id))
      .map(r => ({ lab: r.lab, title: r.title, date: r.date, url: r.url })),
  }
}

/** Risk order (see `byRiskOrder`), Mine counting only when a Stack is given. */
export function byRisk(stack?: readonly string[]) {
  return byRiskOrder<Threat>(stack ? t => isMine(t, stack) : undefined)
}

/** "12%", or "<1%" for an estimate that would round to nothing. */
function likelihood(score: number): string {
  const pct = Math.round(score * 100)
  return pct === 0 && score > 0 ? '<1%' : `${pct}%`
}

/** "CVE-… · 9.8 critical · exploit likelihood 12% · Exploited · npm lodash · fixed 4.17.21 · <title>" */
export function threatLine(t: CompactThreat): string {
  return [
    t.id,
    `${t.cvss.toFixed(1)} ${t.severity}`,
    ...(t.epss ? [`exploit likelihood ${likelihood(t.epss.score)}`] : []),
    ...(t.exploited ? ['Exploited'] : []),
    ...(t.mine ? ['Mine'] : []),
    ...(t.unconfirmed ? ['Unconfirmed'] : []),
    ...(t.stackVersions ?? []).map(v => versionNote(v, t.pkg)),
    ...(t.status ? [TRIAGE_LABEL[t.status]] : []),
    ...(t.inInbox ? ['In Inbox'] : []),
    t.eco ? `${t.eco} ${t.pkg}` : t.product,
    t.fixed ? `fixed ${t.fixed}` : 'no fix listed',
    ...(t.discussions[0] ? [`discussed on HN, top thread ${t.discussions[0].points} points`] : []),
    t.title,
  ].join(' · ')
}
