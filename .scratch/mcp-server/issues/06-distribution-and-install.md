# How the MCP server is published and installed

Type: grilling
Status: resolved
Blocked by: 03

## Question

How do users get the server? Decide the npm package name and bin name, the versioning and release path (does `.github/workflows/release.yml` and the commitlint/changelog flow extend to a second package?), npm provenance, and the install snippets for Claude Code (`claude mcp add …`) and Codex (`~/.codex/config.toml`). Is a Claude Code plugin or another one-line install worth offering?

## Answer

Decided with the maintainer on 2026-11-28.

### Findings that shaped it

- `nx release` covers only `web`: versions from conventional commits on `main`, `v{version}` tags (only `v1.0.0` exists), GitHub Releases, `--skip-publish`.
- On npm, `watchdog` is taken, and so is `watchdog-mcp`, by an unrelated Solana/EVM security MCP server, and the `@watchdog` scope is taken too. The `@watchdog-sec` scope is free, as is `@watchdog-sec/mcp`.
- The SDK needs Node ≥ 20, and Node 20 has been end-of-life since April 2026.
- Claude Desktop renders App views for local stdio servers, but starts them in an unspecified working directory.

### Decisions

- **Name**: npm package `@watchdog-sec/mcp`, under the project's own npm org `@watchdog-sec`, which also names the workspace package `@watchdog-sec/core`. Both stay off the maintainer's personal scope. The package's command is `watchdog-mcp`, registered in host configs as `watchdog`.
- **Node**: `engines.node: ">=22"`, esbuild `target: node22`. The repo's own toolchain stays on Node 24.
- **Versioning**: `nx.json` `release` gets two release groups:
  - `web` keeps its `v{version}` tags.
  - `mcp` gets tags `mcp-v{version}` and `apps/mcp/CHANGELOG.md`, with GitHub Releases. Conventional commits scoped `mcp` or `core` bump it.
  - The **first release is `1.0.0`**, run by hand through the Release workflow's `specifier` input, as for web. From then on, a breaking change to the tool contract (a renamed tool, or an input or output field removed or changed) means a major bump.
- **Publishing**: `release.yml` gains an npm publish step for the `mcp` group only, run when its version was bumped.
  - It uses **npm trusted publishing (OIDC)** with provenance: the job gets `id-token: write`, and no `NPM_TOKEN` secret is stored.
  - `web` stays unpublished.
  - **One-off human step**: configure the trusted publisher for `@watchdog-sec/mcp` on npmjs.com, pointing at `tinesoft/watchdog`, `release.yml`.
- **Install docs**: a "Use from your coding agent" section in the root README, and `apps/mcp/README.md`, which is also the npm page. Each entry launches `npx -y @watchdog-sec/mcp`:
  - **Claude Code**: `claude mcp add --scope user watchdog -- npx -y @watchdog-sec/mcp`.
  - **Codex**: `[mcp_servers.watchdog]` in `~/.codex/config.toml`, with `command = "npx"` and `args = ["-y", "@watchdog-sec/mcp"]`.
  - **Copilot CLI**: a `watchdog` entry in `~/.copilot/mcp-config.json` (or through `/mcp add`).
  - **OpenCode**: an `mcp.watchdog` entry in `opencode.json`, with `type: "local"` and `command: ["npx", "-y", "@watchdog-sec/mcp"]`.
  - **Claude Desktop**: a `claude_desktop_config.json` block, marked as the host that shows the App views.
  - **VS Code and Cursor**: a JSON block, plus their one-click install links.
  - **Other agents**: a generic line: "any MCP host that runs local stdio servers: command `npx`, args `-y @watchdog-sec/mcp`".
  - Check each snippet's exact config keys against that host's current docs when writing it.
- **Scan paths in Claude Desktop**: its install section says to ask for a Scan with absolute paths, or to paste the file, which uses `contents`. There is no new server option.
- **One-click extras**: an MCPB bundle and a Claude Code plugin are out of scope (see the map).
- No new glossary terms and no ADR.
