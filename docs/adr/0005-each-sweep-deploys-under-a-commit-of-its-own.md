# Each Sweep deploys to Pages under a commit of its own

The Sweep is baked into the build ([ADR 0001](0001-static-site-with-browser-held-state.md)), so new data reaches the site only through a new Pages deployment, and most Sweeps run with no new commit. Pages ties a deployment to a commit SHA, its `pages_build_version`: a SHA it has already published is ignored while the deployment still reports success, and a value that is no commit is refused with a 404. `actions/deploy-pages` sends `github.sha` and offers no way to change it, so from 2026-12-05 to 2026-12-10 every scheduled Sweep built fresh data, reported success and left the site as it was.

So the deploy job in `.github/workflows/deploy.yml` creates a commit with the built commit's tree and that commit as its parent, on no branch, and deploys under its SHA through the Pages API. Its last step waits for the live `data/status.json` to carry the run's `collectedAt`, and fails the job if it never does.

Considered:

- `actions/deploy-pages` as is. Rejected: it is the cause.
- Overriding `GITHUB_SHA` on the step. Tried: the action still sent the real SHA.
- A made-up build version such as `sha-run_id-attempt`. Tried: Pages answered 404.
- A commit on a branch, or an empty commit to `main`, per Sweep. Rejected: three commits a day in the history `nx release` reads.
- Serving the data from somewhere other than Pages. Rejected: an operated service, against ADR 0001.

Consequences: the deploy job holds `contents: write`, used only to create that commit. The repository gains three commits a day that no branch reaches. Going back to `actions/deploy-pages` brings the stale site back; the live-site check fails the first run that does.
