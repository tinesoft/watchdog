# Contributing

This repository is one Nx workspace with one app, `web`: an Astro static site written in vanilla TypeScript. A scheduled GitHub Action collects public vulnerability data and publishes the site to GitHub Pages.

## Set up

Requires Node 24 and pnpm.

```sh
pnpm install
```

`pnpm install` also installs the Git hooks (Husky) and sets `merge.ff` and `pull.ff` to `only`.

In a new Git worktree, run `pnpm install --prefer-offline` in the worktree before you build or test. It links `@watchdog-sec/core` to the worktree's own `packages/core`. A `node_modules` symlinked from another checkout builds against that checkout's `core`, without any error.

The repository includes a dev container (`.devcontainer/`) with Node, pnpm, the GitHub CLI and Claude Code installed. Open the folder in VS Code and choose **Reopen in Container**; its setup script installs Chromium and its system libraries for the browser tests. Outside the dev container, install them yourself:

```sh
pnpm exec playwright install --with-deps chromium
```

## Repository layout

| Path                             | What it holds                                                                 |
| -------------------------------- | ----------------------------------------------------------------------------- |
| `apps/web/src/scripts`           | State, rendering (template modules) and event handling                        |
| `apps/web/src/lib`               | Web-only helpers: export, favicon, icons, debounce                            |
| `apps/mcp`                       | `@watchdog-sec/mcp`, the stdio MCP server, and its tests                      |
| `packages/core`                  | `@watchdog-sec/core`: types, ranking, matching, versions, Scan, fix commands  |
| `packages/core/tokens.css`       | The colour tokens, shared by the web app and the MCP views                    |
| `packages/core/src/testing`      | Seed fixtures (`seed/`) and the 2,534-Threat generator, for tests only        |
| `apps/web/src/data`              | Static data bundled into the app: the catalogue and the Sources list          |
| `apps/web/scripts/collect`       | The Sweep: one module per source, the merge, the RSS writer and the size gate |
| `apps/web/scripts/build-sw.ts`   | Writes `dist/sw.js` from `sw.template.js` with this build's file list         |
| `apps/web/data`                  | The curated overrides (`overrides.json`)                                      |
| `apps/web/public`                | Manifest, icons, and `data/` and `feed.xml`, which a Sweep or the seed writes |
| `apps/web/tests`, `apps/web/e2e` | Vitest unit tests and Playwright browser tests                                |
| `tools/`                         | Repository scripts, such as the linear-history check                          |
| `docs/design/plan.md`            | The original plan and what changed since                                      |
| `docs/adr/`                      | Decisions that were hard to reverse                                           |
| `GLOSSARY.md`                    | The project's vocabulary                                                      |

## Development

```sh
pnpm dev                       # http://localhost:4321/watchdog/, on seed data
pnpm check                     # nx affected -t lint typecheck test build
pnpm format                    # prettier --write .
pnpm nx collect web            # run a real Sweep into apps/web/public
pnpm nx e2e web                # browser tests
E2E_PORT=4322 pnpm nx e2e web  # the same, on a pinned port (default: a free one)
```

Targets for `mcp`: `lint`, `typecheck`, `test`, `build`, `e2e` (the Inspector CLI on the built bin, then Playwright on the App views in a test host) and `inspect` (the Inspector web UI on the built bin). Targets for `core`: `lint`, `typecheck`, `test`.

Targets for `web`: `dev`, `build`, `preview`, `lint`, `typecheck`, `test`, `e2e`, `seed` and `collect`. `dev`, `build` and `e2e` run `seed` first, which copies the fixtures into `apps/web/public/data` unless a Sweep wrote what is there: a copy of older fixtures is refreshed. A real Sweep overwrites them, and neither is committed.

Use the target-first form, for example `pnpm nx test web`.

To measure a Sweep without touching `apps/web/public`, send it elsewhere. `SWEEP_OUT` is a `file://` URL ending in `/`. GitHub advisories need `GITHUB_TOKEN`; NVD works without `NVD_API_KEY`, only slower. A run takes a few minutes.

```sh
SWEEP_OUT=file:///tmp/sweep/ GITHUB_TOKEN=$(gh auth token) pnpm nx collect web
node -e "const t=require('/tmp/sweep/data/threats.json').items; console.log(t.length, 'threats,', t.filter(x => x.product === 'Unidentified product').length, 'with no product')"
```

## Writing code

- Use the words in `GLOSSARY.md`: a **Threat** is one vulnerability merged from every source, an **Advisory** is one source's record of it, a **Sweep** is one collection run. Do not drift to "vulnerability", "finding" or "sync".
- Everything that comes from a feed or from the user goes through `esc()` before it reaches `innerHTML`, and only `http` and `https` links become links (`safeUrl()`). Both live in `src/scripts/dom.ts`.
- Pure logic shared with the MCP server goes in `packages/core` and takes plain data, so a unit test needs no DOM. Web-only helpers stay in `apps/web/src/lib`.
- User state is one `Persisted` object in `localStorage`. Anything that reads stored or imported JSON goes through `sanitize()`.
- The page makes no request to another origin, except the opt-in OSV.dev check in `packages/core/src/osv.ts`. Do not add another without an ADR. See `docs/adr/0001-static-site-with-browser-held-state.md`.
- Affected versions are strings in one grammar, defined in `packages/core/src/version.ts` (`< X`, `≤ X`, `≥ X`, `A – B`, `A < B`, `X`, joined by `,`). Collectors write it and the Scan reads it. Extend both together.
- Do not import `.ts` files without the extension in `scripts/` or `packages/core`: Node runs them directly.
- Keep TypeScript on 6.x until `typescript-eslint` and `astro check` support 7.

## Adding a source

1. Add the source to `apps/web/src/data/sources.json` with a stable `id`, and `mode: "collected"` or `"link-only"`. The Sources count and page follow from that file.
2. A source that creates Threats gets a module in `scripts/collect` that returns `Candidate`s (`candidate.ts`). A source that only adds records to Threats others found goes in `ADVISORY_FEEDS` (`feeds.ts`). A lab or news feed goes in `REPORT_FEEDS`.
3. Wire it in `scripts/collect/index.ts` through `run()`, so a failure is recorded and the previous result is kept.
4. Add a test against an inline fixture: collectors are tested without the network.
5. Check the real endpoint first (`curl -sL`). Many feeds redirect, and some block bots.

## Testing

Unit tests live in `apps/web/tests` and run with Vitest. Browser tests live in `apps/web/e2e` and run with Playwright against a production build, so the service worker is exercised.

- Collectors, parsers and ranking are tested with inline fixtures, never the network.
- A browser test that needs another origin mocks it with `page.route`.
- The suite runs in a dark colour scheme (`playwright.config.ts`), so theme labels do not depend on the machine.
- `perf.spec.ts` holds a render to 50 ms. When other builds or test runs share the machine (parallel agents), run the suite with `PERF_BUDGET_MS=250`, the CI budget.

Nx caches `lint`, `typecheck`, `test` and `build`. Add `--skip-nx-cache` to rerun them.

## Branches and commits

- Branch from `develop` as `feat/...`, `fix/...` or `chore/...`, and open a PR to `develop`. `main` is release-only.
- Commits follow [Conventional Commits](https://www.conventionalcommits.org/). The scope is the project name (`web`, `mcp`, `core`) or one of `repo`, `ci`, `deps`, `release`, `docs`. CI also checks the PR title against the same rules.
- Do not edit versions or `CHANGELOG.md` by hand. `nx release` owns them.
- History is linear. Merge commits are refused locally and checked in CI. Fast-forward `main` to `develop` with `git push origin develop:main`, never a merge commit, so `main` keeps the same commits `nx release` reads.

The Git hooks run on every commit:

- `pre-commit` runs Prettier and `eslint --fix` on staged files, and refuses to conclude a conflicted merge.
- `commit-msg` runs commitlint.
- `pre-merge-commit` refuses merge commits.

## Before you push

```sh
pnpm check
pnpm nx e2e web
```

CI runs the same, plus the linear-history check, on Node 24.

## How it ships

| Workflow      | When                                                     | What                                                                                                                      |
| ------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `ci.yml`      | pull requests, pushes to `develop`                       | workflow lint, linear-history check, lint, typecheck, unit and browser tests, build, PR title lint                        |
| `deploy.yml`  | push to `main`, 01:23, 09:23 and 17:23 UTC daily, manual | runs the Sweep, builds, deploys to GitHub Pages                                                                           |
| `release.yml` | push to `main`, manual                                   | `nx release` per group: version from conventional commits, `CHANGELOG.md`, tag, GitHub Release, npm for `mcp`, back-merge |

GitHub cron has no time zone. `23 1,9,17 * * *` gives one Sweep in each region's workday (APAC 01:23, EMEA 09:23, the Americas 17:23 UTC), roughly every 8 hours, off the top of the hour when GitHub's scheduler is busiest. The schedule also lives in `SWEEP_HOURS_UTC` and `SWEEP_MINUTE_UTC` (`packages/core/src/sweep.ts`), which drive the "next in" pill and the `overdue` flag, so change both together.

A change to `deploy.yml` can only be tested live. The `github-pages` environment accepts deploys from `develop` and `main` alone, so a hand run of Deploy from any other branch stops at the deploy job, and scheduled Sweeps run the workflow as it is on `develop`. Push a deploy change to `develop` just after a Sweep, run Deploy by hand on `develop`, and revert before the next Sweep if it fails. A Deploy run ends by checking that the live `data/status.json` carries its own `collectedAt`, so a deploy that changes nothing fails the job.

One-time setup on GitHub: Settings → Pages → Source: **GitHub Actions**. Optionally add an `NVD_API_KEY` repository secret to speed the Sweep up. Without it a Sweep takes a few minutes longer, because NVD allows five requests per 30 seconds.

## Releases

Two release groups, each from conventional commits on the files it holds. Each group's tag comes from its `releaseTag.pattern` in `nx.json`, which `release.yml` reads too. CI fails when a group's current version has no tag under that pattern, so a renamed pattern ships with its existing tags renamed.

- `web`, from `apps/web/package.json`, tagged `web-v<version>`. Never published.
- `mcp`, from `apps/mcp/package.json`, tagged `mcp-v<version>`, with `apps/mcp/CHANGELOG.md`, and published to npm as `@watchdog-sec/mcp`. A change to `packages/core` is a patch for both. A breaking change to a tool's contract is a major; a tool, field or view added is a minor.

- Push to `main`: `release.yml` runs `nx release --skip-publish` for every group that has had its first release. A group with releasable commits gets a bump, its `CHANGELOG.md`, a commit, a tag and a GitHub Release. A `web` bump starts a deploy, because pushes made with `GITHUB_TOKEN` do not trigger workflows. An `mcp` bump builds the bin and publishes it to npm with provenance, through trusted publishing (OIDC). Then `main` is back-merged into `develop`.
- A group's first release is run by hand: run the `Release` workflow with its `group` and a `specifier` such as `1.0.0`. Until then the automatic run skips it, because `nx release` would bump even a first release.
- Later by hand: run the `Release` workflow with `patch`, `minor`, `major` or an exact version, and optionally a `group`.
- The first publish uses the `NPM_TOKEN` repository secret, because npm sets up trusted publishing only for a package that exists. Then add `release.yml` in this repository as the package's trusted publisher on npmjs.com, and delete the secret and the token.
- Preview locally: `pnpm nx release --dry-run`.
