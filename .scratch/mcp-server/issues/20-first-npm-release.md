# Set up npm trusted publishing and cut mcp 1.0.0

Status: ready-for-human
Blocked by: 19

## Why

These steps need the maintainer's npm and GitHub access. See spec §8.

## What to do (human)

1. Add the npm publish token as the repository secret `NPM_TOKEN` (`gh secret set NPM_TOKEN`, which prompts for it). `release.yml` publishes with it while it is set.
2. Merge to `main`, then run the Release workflow on `main` with `group` `mcp` and `specifier` `1.0.0`.
3. On npmjs.com, add a trusted publisher for `@watchdog-sec/mcp`: GitHub Actions, repository `tinesoft/watchdog`, workflow `release.yml`. Then delete the `NPM_TOKEN` secret and revoke the token, so later releases go through OIDC.
4. Check that the npm page shows the provenance badge, and that `claude mcp add --scope user watchdog -- npx -y @watchdog-sec/mcp` works in a clean shell.

## Acceptance criteria

- [x] `@watchdog-sec/mcp@1.0.0` is on npm with provenance, and the tag `mcp-v1.0.0` and its GitHub Release exist.

## Comments

- 2026-12-04: The acceptance criterion is met: 1.0.0 is on npm with SLSA provenance and the GitHub Release `mcp-v1.0.0` exists (1.0.1 and 1.0.2 followed). Step 3 is still open: the `NPM_TOKEN` repository secret is still set (created 2026-12-01). Mark this done once the trusted publisher is added on npmjs.com and the secret is deleted and the token revoked.
