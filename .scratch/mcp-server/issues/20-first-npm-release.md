# Set up npm trusted publishing and cut mcp 1.0.0

Status: ready-for-human
Blocked by: 19

## Why

These steps need the maintainer's npm and GitHub access. See spec §8.

## What to do (human)

1. On npmjs.com, add a trusted publisher for `@watchdog-sec/mcp`: GitHub Actions, repository `tinesoft/watchdog`, workflow `release.yml`. If npm requires the package to exist first, publish 1.0.0 once by hand from the CI build and then add the publisher.
2. Run the Release workflow on `main` with `specifier` `1.0.0` for the `mcp` group.
3. Check that the npm page shows the provenance badge, and that `claude mcp add --scope user watchdog -- npx -y @watchdog-sec/mcp` works in a clean shell.

## Acceptance criteria

- [ ] `@watchdog-sec/mcp@1.0.0` is on npm with provenance, and the tag `mcp-v1.0.0` and its GitHub Release exist.
