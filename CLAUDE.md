## Agent skills

### Issue tracker

Issues and specs are markdown files under `.scratch/<feature-slug>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### Worktrees

In a new Git worktree, run `pnpm install --prefer-offline` first. Why: `CONTRIBUTING.md`, "Set up".

History is linear: rebase onto the integration branch, then fast-forward it.

### Design source

The UI follows the design in `docs/design/`. Code mapping, syncing from the design artifact, and screenshotting a UI change: `docs/agents/design.md`.
