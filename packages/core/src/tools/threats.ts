import * as z from 'zod/v4'
import { fixCommands } from '../fixcmd.ts'
import { isMine } from '../match.ts'
import { risk } from '../risk.ts'
import type { FieldReport, Threat } from '../types.ts'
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
    'The user\'s Stack: terms for what they run ("next", "log4j", "windows server"). When given, each Threat gets `mine` and Mine counts in the Risk order. Nothing is stored.',
  )

export const compactThreatSchema = z.object({
  id: z.string().describe('The CVE, or the advisory id when there is no CVE'),
  title: z.string(),
  product: z.string(),
  eco: nullableString().describe('Package ecosystem (npm, PyPI, Maven, …), or null'),
  pkg: z.string().describe('Package or product name'),
  cvss: z.number(),
  severity: severitySchema,
  exploited: z.boolean().describe("Listed in CISA's Known Exploited Vulnerabilities catalog"),
  mine: z
    .boolean()
    .optional()
    .describe('Matches a `stack` term; present only when `stack` is given'),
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
  mine: z.boolean().describe("Matches the user's Stack, or `stack` when the call passes one"),
  ...userFieldsShape,
})
export const pageFullThreatSchema = fullThreatSchema.extend(pageCompactThreatSchema.shape)

export type CompactThreat = z.infer<typeof compactThreatSchema> & Partial<UserFields>
export type FullThreat = z.infer<typeof fullThreatSchema> & Partial<UserFields>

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
    ...(stack ? { mine: isMine(t, stack) } : {}),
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

/** Risk order, Mine counting only when a Stack is given; ties go to the latest published. */
export function byRisk(stack?: readonly string[]) {
  const score = (t: Threat) => risk(t, stack ? isMine(t, stack) : false)
  return (a: Threat, b: Threat) =>
    score(b) - score(a) || b.published.localeCompare(a.published) || a.id.localeCompare(b.id)
}

/** "CVE-… · 9.8 critical · Exploited · npm lodash · fixed 4.17.21 · <title>" */
export function threatLine(t: CompactThreat): string {
  return [
    t.id,
    `${t.cvss.toFixed(1)} ${t.severity}`,
    ...(t.exploited ? ['Exploited'] : []),
    ...(t.mine ? ['Mine'] : []),
    ...(t.status ? [TRIAGE_LABEL[t.status]] : []),
    ...(t.inInbox ? ['In Inbox'] : []),
    t.eco ? `${t.eco} ${t.pkg}` : t.product,
    t.fixed ? `fixed ${t.fixed}` : 'no fix listed',
    ...(t.discussions[0] ? [`discussed on HN, top thread ${t.discussions[0].points} points`] : []),
    t.title,
  ].join(' · ')
}
