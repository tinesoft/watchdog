#!/usr/bin/env node
/**
 * Claude Code PreToolUse hook (Bash): lints the --title of `gh pr create` and `gh pr edit` with
 * commitlint, the same rule CI's "Lint PR title" job applies, so a bad title never reaches CI.
 * Exit 2 blocks the command and hands commitlint's report back to the agent.
 */
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const { tool_input: input } = JSON.parse(readFileSync(0, 'utf8') || '{}')
const cmd = String(input?.command ?? '')

// Only a real invocation: `gh pr create|edit` at the start of the command or after `;`, `&&`, `||`
// or `|`. A commit message or echo that merely mentions it is left alone.
const call = cmd.match(/(?:^|[;&|]\s*)gh\s+pr\s+(?:create|edit)\b[^\n;&|]*/)
if (!call) process.exit(0)

// --title "…", --title '…', --title=…, -t "…"; a title held in a shell variable cannot be read here.
const m = call[0].match(/\s(?:--title|-t)(?:\s+|=)(?:"((?:\\.|[^"\\])*)"|'([^']*)'|([^\s"'$]+))/)
if (!m) process.exit(0)
const title = (m[1] ?? m[2] ?? m[3]).replace(/\\(.)/g, '$1')

const r = spawnSync('pnpm', ['exec', 'commitlint'], { input: `${title}\n`, encoding: 'utf8' })
if (r.status === 0) process.exit(0)
process.stderr.write(
  `PR title fails commitlint, as CI's "Lint PR title" would:\n${r.stdout}${r.stderr}` +
    'Use "type(scope): lower-case subject", with a scope from commitlint.config.mjs.\n',
)
process.exit(2)
