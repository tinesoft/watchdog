# Render the Threat detail App view

Status: ready-for-agent
Blocked by: 15

## Why

Hosts that render MCP Apps (Claude Desktop, VS Code, Cursor) get a compact Threat card instead of text. This ticket also sets up the view build and the test host that issue 18 reuses. See spec §6 and §7.

## What to build

- **View build**: esbuild bundles each view's TS and CSS, inlines them into one HTML string, and embeds it in the server bundle. It is served with `registerAppResource` at `ui://watchdog/threat.html`. The core colour tokens are included, and no fonts.
- **Link**: `get_threat` switches to `registerAppTool` with `_meta.ui.resourceUri`, at the default visibility.
- **The card**: as spec §6 describes, following the prototype on branch `prototype/mcp-app-views`, layout "Detail B" with Panel A's "How to fix" block.
  - Dark or light is picked from the host's theme.
  - Copy has its fallback for a refused clipboard.
  - Links go through `ui/open-link`.
- **Test host**: `apps/mcp/e2e/host/`, a static page using the ext-apps host bridge. It loads a view, sends it a fixture tool result, sets the theme and width, can refuse the clipboard, and answers `tools/call` from a stub.
- **`inspect` target**: `nx run mcp:inspect` starts the Inspector web UI on the built bin.

## Acceptance criteria

- [ ] Playwright, in the test host, at 360px and 760px in dark and light:
  - no sideways overflow;
  - Exploited shows the KEV action;
  - a Threat with two `fixCommands` shows both;
  - a Threat with no command shows no command box;
  - the stale and overdue banners;
  - Sources expand.
- [ ] A refused clipboard selects the command and says "press ⌘C".
- [ ] Inspector smoke: `--app-info` on `get_threat` exits 0 with `ui://watchdog/threat.html`.
- [ ] The view's HTML is under 60 KB, and the server reads no files at runtime to serve it.
