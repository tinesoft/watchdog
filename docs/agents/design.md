# Design source

`docs/design/` is a local copy of the design artifact: https://claude.ai/code/artifact/61134e4a-8032-4e54-9aa8-0467ea3b762b

- `Main.dc.html`: the app artboard, desktop and mobile. Mobile is its `@media (max-width: 760px)` block.
- `Mobile.dc.html`: a 390px frame that imports `Main`; it holds no markup of its own.

## Mapping to the codebase (`apps/web/src`)

| Design                  | Code                                                             |
| ----------------------- | ---------------------------------------------------------------- |
| `<helmet>` CSS          | `styles/design.css`; colour tokens in `packages/core/tokens.css` |
| Markup with `{{holes}}` | `scripts/templates.ts` (strings with `data-act` / `data-in`)     |
| `setState` handlers     | `actions` in `scripts/main.ts`; state in `scripts/state.ts`      |

Grep the local copy when it is current. When the design changed in the artifact, sync it first.

## Syncing from the artifact

1. Read only the project files: Artifact `read` with `paths: ["project/Main.dc.html", "project/Mobile.dc.html", "project/canvas.json"]` and `out_dir` in the scratchpad.
2. `diff` each against `docs/design/`. The diff of `Main.dc.html` is the spec for the code change.
3. Copy the new `Main.dc.html` over, keeping the local copy's three `./_runtime/{react,react-dom,support}.js` script tags in place of the artifact's single `./support.js`. Leave `canvas.json` and `Mobile.dc.html` as they are when they differ only in that export format.

## Changing the design first

A UI change the design doesn't show yet goes into the artifact before the code, and the maintainer confirms it there before anything is synced. When a spec splits into tickets, that change gets two tickets:

- A **design ticket**: steps 1–3 below. It ends at the publish, with `Status: ready-for-human`, so the maintainer can adjust the design in the artifact. Parallel implementers can't each publish to the one artifact, so there is only ever one.
- A **sync ticket**, blocked by the design ticket: step 4, started only once the maintainer confirms the design. It reads the artifact back, with their adjustments.

The sync ticket blocks the UI tickets that build the change.

1. Artifact `read` with only the `url`: a publish is refused until the entry page has been read. Its header names the same artifact as `https://claude.ai/artifact/CzGEKvMkouA1B3s8uoC4q8`; publish to that link.
2. Artifact `read` with `paths: ["project/Main.dc.html"]` and `out_dir: <root>`, a scratchpad folder. The copy lands at `<root>/project/Main.dc.html`; edit it there.
3. Artifact `publish` with that `url`, `root: <root>` and `file_path` the copy's absolute path. Send `project/canvas.json` too only when artboards move or change.
4. Once the maintainer confirms the design in the artifact, sync it to `docs/design/` (all of the section above, reading the artifact afresh), then code it. Never sync a design the maintainer hasn't confirmed.

## Verifying a UI change

Screenshot the changed state at the target viewport (390px for mobile) and look at it before reporting done. `e2e/mobile.spec.ts` guards sideways overflow only.

Run the browser tests with `pnpm nx e2e web`; the preview server takes a free port unless `E2E_PORT` pins one.

From `apps/web`, `node scripts/shot.ts --width 390 --click "All threats" out.png` builds, serves, shoots and stops the server; its header lists the options (`--type`, `--wheel`, `--wait`, `--no-build`, ...). Write shots to the scratchpad.

At 390px the views sit behind the drawer: click `Open navigation` first. `--type` reaches states a click can't, such as open suggestions:

```sh
node scripts/shot.ts --width 390 --click "Open navigation" --click "Edit my stack" --type "Not in the list"=log4j@ out.png
```

For a before/after, shoot the old commit from a worktree; the working tree stays untouched:

```sh
git worktree add --detach "$W" HEAD
ln -s "$PWD/node_modules" "$W/node_modules"
ln -s "$PWD/apps/web/node_modules" "$W/apps/web/node_modules"
(cd apps/web && node scripts/shot.ts --root "$W/apps/web" --width 390 before.png)
git worktree remove --force "$W"
```
