<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/tinesoft/watchdog/main/docs/images/watchdog.svg">
  <img alt="watchdog: which public vulnerabilities affect the software you run" src="https://raw.githubusercontent.com/tinesoft/watchdog/main/docs/images/watchdog.svg" width="128">
</picture>

# @watchdog-sec/mcp

[![npm](https://img.shields.io/npm/v/@watchdog-sec/mcp.svg?logo=npm)](https://www.npmjs.com/package/@watchdog-sec/mcp)
[![Node](https://img.shields.io/node/v/@watchdog-sec/mcp.svg)](https://www.npmjs.com/package/@watchdog-sec/mcp)
[![CI](https://github.com/tinesoft/watchdog/actions/workflows/ci.yml/badge.svg)](https://github.com/tinesoft/watchdog/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://github.com/tinesoft/watchdog/blob/main/LICENSE)
[![MCP](https://img.shields.io/badge/MCP-stdio%20%C2%B7%20Apps-1f6feb.svg)](https://modelcontextprotocol.io)

</div>

An MCP server for [watchdog](https://tinesoft.github.io/watchdog/), the free feed of critical, exploited vulnerabilities (Threats) merged from many Sources three times a day. A coding agent can look up a Threat, search the feed, and Scan a repo's dependency files for what to upgrade, Exploited first. In Claude Desktop, VS Code and Cursor, the Scan and the Threat detail also show as interactive views.

It runs on your machine over stdio, reads only watchdog's published JSON (from <https://tinesoft.github.io/watchdog/data/>), and stores nothing.

> You can point the server at your own deployment with `WATCHDOG_FEED_URL` env variable, the absolute URL of its `data/` folder.
>
> For example, `claude mcp add --scope user --env WATCHDOG_FEED_URL=https://<your.deployed.watchdog.URL>/data/ --transport stdio watchdog -- npx -y @watchdog-sec/mcp`.

---

## 📦 Installation

Every coding agent below launches the same local server with `npx -y @watchdog-sec/mcp` (Node 22 or later). Pass your Stack entries on each call (`stack`), because it can't see the web app's browser-held state.

<details>
<summary><strong>Claude Code</strong></summary>

```sh
claude mcp add --scope user watchdog -- npx -y @watchdog-sec/mcp
```

</details>

<details>
<summary><strong>Claude Desktop</strong> (for <a href="https://modelcontextprotocol.io/extensions/apps/overview">MCP Apps</a> support)</summary>

In `claude_desktop_config.json` (Settings → Developer → Edit Config; `~/Library/Application Support/Claude/` on macOS, `%APPDATA%\Claude\` on Windows), then restart it:

```json
{
  "mcpServers": {
    "watchdog": { "command": "npx", "args": ["-y", "@watchdog-sec/mcp"] }
  }
}
```

Claude Desktop doesn't start the server in your project folder, so ask it to Scan absolute paths, or paste the file's contents.

</details>

---

<details>
<summary><strong>Codex</strong></summary>

Run `codex mcp add watchdog -- npx -y @watchdog-sec/mcp`, or in `~/.codex/config.toml`:

```toml
[mcp_servers.watchdog]
command = "npx"
args = ["-y", "@watchdog-sec/mcp"]
```

</details>

---

<details>
<summary><strong>GitHub Copilot CLI</strong></summary>

Run `copilot mcp add watchdog -- npx -y @watchdog-sec/mcp`, or in `~/.copilot/mcp-config.json`:

```json
{
  "mcpServers": {
    "watchdog": {
      "type": "local",
      "command": "npx",
      "args": ["-y", "@watchdog-sec/mcp"],
      "tools": ["*"]
    }
  }
}
```

</details>

<details>
<summary><strong>GitHub Copilot for VS Code</strong> (for <a href="https://modelcontextprotocol.io/extensions/apps/overview">MCP Apps</a> support)</summary>

[Install in VS Code](https://vscode.dev/redirect?url=vscode%3Amcp%2Finstall%3F%257B%2522name%2522%253A%2522watchdog%2522%252C%2522type%2522%253A%2522stdio%2522%252C%2522command%2522%253A%2522npx%2522%252C%2522args%2522%253A%255B%2522-y%2522%252C%2522%2540watchdog-sec%252Fmcp%2522%255D%257D), or in `.vscode/mcp.json`:

```json
{
  "servers": {
    "watchdog": { "type": "stdio", "command": "npx", "args": ["-y", "@watchdog-sec/mcp"] }
  }
}
```

</details>

---

<details>
<summary><strong>OpenCode</strong></summary>

Run `opencode mcp add watchdog -- npx -y @watchdog-sec/mcp`, or in `opencode.jsonc`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "watchdog": { "type": "local", "command": ["npx", "-y", "@watchdog-sec/mcp"] },
    },
  },
}
```

</details>

---

<details>
<summary><strong>Cursor</strong> (with <a href="https://modelcontextprotocol.io/extensions/apps/overview">MCP Apps</a> support)</summary>

Open `cursor://anysphere.cursor-deeplink/mcp/install?name=watchdog&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIkB3YXRjaGRvZy1zZWMvbWNwIl19` in a browser, or add to `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "watchdog": { "type": "stdio", "command": "npx", "args": ["-y", "@watchdog-sec/mcp"] }
  }
}
```

</details>

---

**Any other agent** that runs stdio MCP servers: the command `npx` with the arguments `-y @watchdog-sec/mcp`.

## 🧰 Tools

All four are read-only. Each answer says how fresh it is: `collectedAt` (when the Sweep behind it ran), `stale` (the last refresh failed, so this is the last good copy), `overdue` (the last two scheduled Sweeps didn't run) and `sample` (seed data, before the first Sweep).

| Tool                | What it answers                                                                                                                                                | Inputs                                                                                                                     |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `get_threat`        | One Threat: severity, CVSS, Exploited and the KEV required action, what is affected, fix commands, Advisories and Field reports                                | `id` (a CVE or alias), `stack`                                                                                             |
| `search_threats`    | The feed, filtered and in Risk order: Exploited, then Mine, then an Exploit likelihood of at least 10%, then CVSS, then Exploit likelihood. Pages of up to 100 | `query`, `package`, `ecosystem`, `category`, `severity`, `exploited`, `mine`, `publishedSince`, `stack`, `limit`, `offset` |
| `scan_dependencies` | A fix plan: each vulnerable dependency, the version to upgrade to (the lowest fix on its major) and the command, in Risk order                                 | `paths` or inline `contents`, `checkOsv`                                                                                   |
| `sweep_status`      | When the last Sweep ran, when the next is due, and which Sources failed                                                                                        | none                                                                                                                       |

`scan_dependencies` reads `package.json`, `package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`, `bun.lock`, `requirements.txt`, `poetry.lock`, `uv.lock`, `Pipfile.lock`, `go.mod`, `Cargo.lock`, `Gemfile.lock`, `composer.lock`, `pom.xml`, `gradle.lockfile`, `packages.lock.json` and `*.csproj`, and CycloneDX or SPDX 2.x JSON SBOMs named `bom.json`, `sbom.json`, `*.cdx.json`, `*.spdx.json` or `*.sbom.json`, and skips any other file unread. SBOM components outside the eight supported ecosystems are counted as not checked, by reason. `checkOsv` also asks OSV.dev about every dependency, which sends package names, ecosystems and versions to `api.osv.dev`. It's off by default.

Each Threat carries `epss` when FIRST has scored it: its Exploit likelihood, FIRST's [EPSS](https://www.first.org/epss/) forecast of exploitation in the next 30 days, as `score` (the probability, 0–1) and `percentile` (0–1). The text answer gives it after the CVSS, as `exploit likelihood 12%`. A Threat with no CVE, or one too new to be scored, has no `epss`.

`stack` is your Stack: one Stack entry per product or package you run, optionally with the one exact version you run, as `name@version` (`["next@15.1.0", "log4j", "windows server"]`). Pass it to rank and mark the Threats that are Mine; the server keeps nothing between calls. A plain name makes every Threat that names it Mine. A version clears a Threat of its exact package when it is outside the affected versions; when the version can't be checked (the affected versions are unknown, or the name isn't the Threat's exact package), the Threat stays Mine and is Unconfirmed. With `stack`, each Threat also carries `mine`, `unconfirmed`, and `stackVersions`: one item per versioned entry that names it, with its `verdict` (`affected`, `not affected` or `unconfirmed`) and its `fixTarget` (the lowest fix on that version's major) or `reason` (`range` or `name`).

## 💬 Prompts

`check_repo` (optional `path`, default `.`): Scan this repo's dependency files and report what to upgrade, Exploited first.

## 🖼️ App views

In hosts with [MCP Apps](https://modelcontextprotocol.io/extensions/apps/overview) support (Claude Desktop, VS Code and Cursor), two tools also show an interactive view in the chat. Other hosts get the same answer as text. The views follow the host's dark or light theme, and nothing in them changes state.

### Threat detail

Shown by `get_threat`.

- Severity, CVSS, the Exploited marker with its KEV required action, and the summary.
- **How to fix**: the package, what is affected and what fixes it, then one command for each release line that has a fix, each with **Copy**.
- **Sources**: the Advisories and Field reports that cover it.
- **Open on watchdog** and **Copy link**.

### Scan results

Shown by `scan_dependencies`.

- A numbered fix plan in Risk order, headed "N upgrades fix M Threats, K Exploited". Exploited steps are drawn in red.
- Each step: its command with **Copy**, `name version → target`, the file it came from, and a chip for each Threat.
- A chip opens that Threat's detail in place; **Back to Scan results** returns to where you were. A step with no known fix links to its Advisories the same way.
- **Copy all** for each ecosystem with more than one step, such as **Copy all npm commands**.
- The files scanned and skipped, what only OSV.dev knows (with `checkOsv`), and banners when the data is stale, overdue or sample.

---

## 🧪 Testing

Run `pnpm nx inspect mcp` to build the server and test it in the [MCP Inspector](https://modelcontextprotocol.io/docs/2026-07-28/tools/inspector).

---

## 📄 License

MIT. Source: https://github.com/tinesoft/watchdog
