# @watchdog-sec/mcp

An MCP server for [watchdog](https://tinesoft.github.io/watchdog/), the free feed of critical, exploited vulnerabilities (Threats) merged from many Sources twice a day. A coding agent can look up a Threat, search the feed, and Scan a repo's dependency files for what to upgrade, Exploited first. In Claude Desktop, VS Code and Cursor, the Scan and the Threat detail also show as interactive views.

It runs on your machine over stdio, reads only watchdog's published JSON, and stores nothing.

## Use from your coding agent

Every host below launches the same local server with `npx -y @watchdog-sec/mcp` (Node 22 or later). It reads watchdog's published feed and stores nothing. Pass your Stack terms on each call (`stack`), because it can't see the web app's browser-held state.

**Claude Code**

```sh
claude mcp add --scope user watchdog -- npx -y @watchdog-sec/mcp
```

**Codex**: `~/.codex/config.toml`, or `codex mcp add watchdog -- npx -y @watchdog-sec/mcp`.

```toml
[mcp_servers.watchdog]
command = "npx"
args = ["-y", "@watchdog-sec/mcp"]
```

**GitHub Copilot CLI**: `copilot mcp add watchdog -- npx -y @watchdog-sec/mcp`, or in `~/.copilot/mcp-config.json`:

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

**OpenCode**: `opencode mcp add watchdog -- npx -y @watchdog-sec/mcp`, or in `opencode.jsonc`:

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

**Claude Desktop** shows the Scan results and Threat detail views. In `claude_desktop_config.json` (Settings → Developer → Edit Config; `~/Library/Application Support/Claude/` on macOS, `%APPDATA%\Claude\` on Windows), then restart it:

```json
{
  "mcpServers": {
    "watchdog": { "command": "npx", "args": ["-y", "@watchdog-sec/mcp"] }
  }
}
```

Claude Desktop doesn't start the server in your project folder, so ask it to Scan absolute paths, or paste the file's contents.

**VS Code** (GitHub Copilot, shows the views): [Install in VS Code](https://vscode.dev/redirect?url=vscode%3Amcp%2Finstall%3F%257B%2522name%2522%253A%2522watchdog%2522%252C%2522type%2522%253A%2522stdio%2522%252C%2522command%2522%253A%2522npx%2522%252C%2522args%2522%253A%255B%2522-y%2522%252C%2522%2540watchdog-sec%252Fmcp%2522%255D%257D), or in `.vscode/mcp.json`:

```json
{
  "servers": {
    "watchdog": { "type": "stdio", "command": "npx", "args": ["-y", "@watchdog-sec/mcp"] }
  }
}
```

**Cursor** (shows the views): open `cursor://anysphere.cursor-deeplink/mcp/install?name=watchdog&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIkB3YXRjaGRvZy1zZWMvbWNwIl19` in a browser, or add to `~/.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "watchdog": { "type": "stdio", "command": "npx", "args": ["-y", "@watchdog-sec/mcp"] }
  }
}
```

**Any other agent** that runs stdio MCP servers: the command `npx` with the arguments `-y @watchdog-sec/mcp`.

What it offers:

- `get_threat`: one Threat by CVE, with its fix commands, KEV action, Advisories and Field reports.
- `search_threats`: the feed filtered by text, package, ecosystem, category, severity, Exploited or date, in Risk order.
- `scan_dependencies`: a fix plan for dependency files (`package-lock.json`, `pom.xml`, `go.mod`, `gradle.lockfile`, `*.csproj` and more). `checkOsv` also asks OSV.dev, which sends package names and versions to `api.osv.dev`. It's off by default.
- `sweep_status`: when the last Sweep ran and which Sources failed.
- The `check_repo` prompt: Scan this repo and report what to upgrade, Exploited first.

**Forks**: point the server at your own deployment with `WATCHDOG_FEED_URL`, the absolute URL of its `data/` folder, for example `claude mcp add --scope user --env WATCHDOG_FEED_URL=https://you.github.io/watchdog/data/ --transport stdio watchdog -- npx -y @watchdog-sec/mcp`.

**Contributors**: `pnpm nx run mcp:inspect` builds the server and opens the MCP Inspector on it.

## License

MIT. Source: https://github.com/tinesoft/watchdog
