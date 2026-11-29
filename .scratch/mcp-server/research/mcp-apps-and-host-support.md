# MCP Apps and host support

Research for [issue 02](../issues/02-mcp-apps-and-host-support.md). Sources read on 2026-11-27. Every claim cites the page or file it came from. Claims marked **Unverified** were not confirmed by a primary source.

## Versions in play

- Spec: SEP-1865 "MCP Apps", stable version `2026-01-26`, with a `draft` beside it. Extension id `io.modelcontextprotocol/ui`. ([ext-apps/specification](https://github.com/modelcontextprotocol/ext-apps/tree/main/specification), [stable spec](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx), [draft spec](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/draft/apps.mdx))
- SDK: `@modelcontextprotocol/ext-apps`. npm `latest` is **2.0.4** (2026-10-27). **2.1.0** is also published (npm time 2026-10-27, GitHub release v2.1.0 2026-11-10) but has no dist-tag. 2.1.0 adds WebMCP interop and a draft-spec change: double-sandboxed iframes are no longer required. (`npm view @modelcontextprotocol/ext-apps`, [release v2.1.0](https://github.com/modelcontextprotocol/ext-apps/releases/tag/v2.1.0))
- ext-apps 2.x peer-depends on the split MCP SDK v2: `@modelcontextprotocol/server ^2.0.0` (latest 2.4.0), `@modelcontextprotocol/client ^2.0.0`, `@modelcontextprotocol/core ^2.0.0`, plus `zod ^4.2.0`. It needs Node 20+. "The wire protocol is unchanged between `ext-apps` 1.x and 2.x." (`npm view … peerDependencies`, [README, Getting Started](https://github.com/modelcontextprotocol/ext-apps#getting-started))
- Package entry points: `.` (View `App` class, `PostMessageTransport`), `./react` (`useApp`, `useHostStyles`…), `./server` (server helpers), `./app-bridge` (for host authors), and `-with-deps` bundles. ([README, Using the SDK](https://github.com/modelcontextprotocol/ext-apps#using-the-sdk), npm `exports`)

## How a server declares an App

1. **UI resource.** A resource whose URI MUST start with `ui://`. Its `mimeType` MUST be `text/html;profile=mcp-app`. `resources/read` returns a valid HTML5 document as `text` or base64 `blob`. ([stable spec, UI Resource Format, Content Requirements](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx))
2. **Resource `_meta.ui`.** Optional fields:
   - `csp`: `connectDomains`, `resourceDomains`, `frameDomains`, `baseUriDomains`.
   - `permissions`: `camera`, `microphone`, `geolocation`, `clipboardWrite`.
   - `domain`: a host-specific stable sandbox origin.
   - `prefersBorder`: whether the host draws a border and background.

   The draft spec says it can sit on the `resources/list` entry or on the `resources/read` content item, and the content item wins. Its guidance: prefer putting it on the content item. ([draft spec, Metadata Location](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/draft/apps.mdx))

3. **Tool link.** A tool sets `_meta.ui.resourceUri: "ui://…"`, plus optional `_meta.ui.visibility: ("model"|"app")[]`, which defaults to `["model","app"]`. The flat `_meta["ui/resourceUri"]` key is deprecated and "will be removed before GA". ([stable spec, Resource Discovery](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx))
4. **Helpers.** In `@modelcontextprotocol/ext-apps/server`:
   - `registerAppTool(server, name, config, cb)` writes both the nested key and the legacy flat key.
   - `registerAppResource(server, name, uri, config, readCb)` defaults the MIME type to `RESOURCE_MIME_TYPE`.
   - `getUiCapability(clientCapabilities)` reads `extensions["io.modelcontextprotocol/ui"]`.
   - `EXTENSION_ID` is also exported.

   ([src/server/index.ts](https://github.com/modelcontextprotocol/ext-apps/blob/main/src/server/index.ts)) Claude's docs recommend these helpers because they "generate each host's metadata for you". ([Claude: Get started with MCP Apps](https://claude.com/docs/connectors/building/mcp-apps/getting-started))

5. **Discovery.** The host "MUST use `resources/read`" for the linked URI and "MAY prefetch and cache" it. "Servers MAY omit UI-only resources from `resources/list`." ([stable spec, Behavior](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx))

## What a view can do

- **Transport.** JSON-RPC 2.0 over `postMessage`. The View acts as an MCP client of the host. The handshake is `ui/initialize`, then `ui/notifications/initialized`. ([stable spec, Transport Layer, Standard MCP Messages](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx))
- **Receiving data.**
  - The host MUST send `ui/notifications/tool-input` with the full arguments.
  - It MAY stream `ui/notifications/tool-input-partial`.
  - It then sends `ui/notifications/tool-result` with `content`, `structuredContent` and `_meta`.
  - It also sends `ui/notifications/tool-cancelled` and `ui/notifications/host-context-changed`.
  - Spec best practice: `content` is the "text representation for model context and text-only hosts". `structuredContent` is "optimized for UI rendering (not added to model context)".

  ([stable spec, Data Passing](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx))

- **Calling back.** The View can send:
  - `tools/call` to its own server. Tools with `visibility: ["app"]` are hidden from the model but callable by the View, and cross-server calls are blocked.
  - `resources/read` and `notifications/message` (logging).
  - `ui/message`, which adds a user message to the chat. The host MAY ask the user first.
  - `ui/update-model-context`, which sets context for later turns. Each call overwrites the last.
  - `ui/open-link` and `ui/request-display-mode` (`inline`, `fullscreen` or `pip`).
  - `ui/notifications/size-changed`. The SDK sends it automatically through a ResizeObserver.

  The draft adds `ui/download-file` (host capability `downloadFile`) and tools that the App itself provides to the host or agent. ([stable spec, MCP Apps Specific Messages](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx), [draft spec](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/draft/apps.mdx))

- **Host capabilities.** The `ui/initialize` result carries `hostCapabilities`: `openLinks`, `serverTools`, `serverResources`, `logging`, and `sandbox.{permissions,csp}`, which hold what the host actually granted. The View should feature-detect against these. (same)
- **Sandbox and CSP.**
  - The View runs in a sandboxed iframe. A web host MUST use a separate-origin sandbox proxy. The 2.1.0 draft relaxes the double-iframe rule.
  - With no `ui.csp`, the host MUST apply `default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' data:; connect-src 'none'`.
  - The host "MUST NOT allow undeclared domains".
  - **So by default the View has no network access**: inline your JS and CSS, and get data through tool results or app-only tool calls.

  ([stable spec, Host Behavior, Sandbox proxy](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx))

- **Clipboard.** Only `permissions.clipboardWrite`, which maps to the `clipboard-write` Permission Policy. Hosts "MAY honor" it. "Apps SHOULD NOT assume permissions are granted; use JS feature detection as fallback." No clipboard read. (same, UIResourceMeta)
- **Theming.**
  - `hostContext` carries `theme` (`light` or `dark`), `styles.variables` (standardized CSS custom properties such as `--color-background-primary` and `--font-sans`, written with `light-dark()`), `styles.css.fonts`, and `displayMode`, `containerDimensions`, `locale`, `timeZone`, `platform`, `deviceCapabilities` and `safeAreaInsets`.
  - Views "should set default fallback values" for every variable they use.
  - SDK helpers: `applyHostStyleVariables` and `applyDocumentTheme`, or the React hooks `useHostStyleVariables` and `useDocumentTheme`.

  ([stable spec, Host Context, Theming](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx))

## Detecting support and falling back

- The host advertises `capabilities.extensions["io.modelcontextprotocol/ui"] = { mimeTypes: ["text/html;profile=mcp-app"] }` in `initialize`. ([stable spec, Capability Negotiation](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx))
- "If host does not support MCP Apps, tool behaves as standard tool (text-only fallback)." ([stable spec, Behavior](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx))
- Graceful degradation rules:
  - "Servers SHOULD provide text-only fallback behavior for all UI-enabled tools."
  - "Tools MUST return meaningful content array even when UI is available."
  - "Servers MAY register different tool variants based on host capabilities."

  The SDK example does that inside `server.server.oninitialized`, using `getUiCapability(server.server.getClientCapabilities())`. ([spec, Server Behavior](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx), [src/server/index.ts](https://github.com/modelcontextprotocol/ext-apps/blob/main/src/server/index.ts))

- OpenAI's guidance says the same: "Keep the MCP tools useful without a component so ChatGPT and Codex can complete the workflow without UI". Only the render tool should carry `_meta.ui.resourceUri`, and data tools should "Return complete `structuredContent` for chaining". ([OpenAI: Add UI to your MCP server](https://developers.openai.com/plugins/build/chatgpt-ui.md))
- Cursor: "MCP Apps follow progressive enhancement. If a host cannot render app UI, the same tool still works through normal MCP responses." ([Cursor MCP docs](https://cursor.com/docs/context/mcp))
- **Unverified:** the extension matrix describes a newer negotiation, `io.modelcontextprotocol/clientCapabilities` in each request's `_meta` plus `server/discover`, which comes from the draft core spec. I did not check how `@modelcontextprotocol/server` 2.4.0 exposes per-request client capabilities over stdio. ([client matrix](https://modelcontextprotocol.io/extensions/client-matrix))

## Host support matrix

| Host                        | Renders MCP Apps?                       | Source and notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code CLI             | **No**                                  | Not checked in the MCP [client matrix source](https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/extensions/client-matrix.mdx). The [Claude Code MCP docs](https://code.claude.com/docs/en/mcp) say `ui://` and `text/html;profile=mcp-app` resources "don't appear in the `@` suggestions or in the resource list tool's results". Tools without `model` in `_meta.ui.visibility` are not given to Claude. Text results over 50,000 characters are saved to a file, and `MAX_MCP_OUTPUT_TOKENS` defaults to 25,000. **Unverified:** whether Claude Code advertises the extension in `initialize`. |
| Claude Desktop              | **Yes**, including local stdio servers  | The [Claude MCP Apps getting-started page](https://claude.com/docs/connectors/building/mcp-apps/getting-started) runs the examples as `claude_desktop_config.json` stdio servers. They render inline after an "Allow once / Always allow" prompt. Side panel, entry points, app tools and embedded sites need a **remote** connector, and some need org access. `ui.domain` "isn't available" for local stdio servers ([troubleshooting](https://claude.com/docs/connectors/building/mcp-apps/troubleshooting.md)). Results over about 150,000 characters break hydration when the code sandbox is on.                      |
| claude.ai (web, and iOS)    | **Yes**, but only for remote connectors | Checked in the matrix. Troubleshooting covers web and iOS rendering. claude.ai cannot launch a local stdio server, so watchdog's stdio server would need a remote endpoint or a tunnel, which the map rules out.                                                                                                                                                                                                                                                                                                                                                                                                            |
| Codex CLI                   | **No (not documented)**                 | The [Codex MCP docs](https://learn.chatgpt.com/docs/extend/mcp?surface=cli) list stdio, Streamable HTTP and server `instructions`, with no mention of Apps. Codex is not in the matrix. OpenAI's UI guide treats Codex as a UI-less client. **Unverified:** no page says outright that Codex doesn't render.                                                                                                                                                                                                                                                                                                                |
| Codex IDE extension and app | **No (not documented)**                 | Same `config.toml` and the same docs page. Same caveat as the CLI. (ChatGPT renders Apps and is checked in the matrix, but that is a different host.)                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| VS Code / GitHub Copilot    | **Yes, Experimental**                   | "Interactive results (Experimental)" ([VS Code MCP servers](https://code.visualstudio.com/docs/copilot/customization/mcp-servers)). The [extension guide](https://code.visualstudio.com/api/extension-guides/ai/mcp) says it renders for Copilot sessions, **inline display mode only**, with CSP enforced. Prompts are not exposed in Copilot sessions. Checked in the matrix. **Unverified:** the minimum VS Code version and any setting ID.                                                                                                                                                                             |
| Cursor                      | **Yes**                                 | The [Cursor MCP docs](https://cursor.com/docs/context/mcp) list "Apps (extension)" as supported, alongside tools, prompts, resources, roots and elicitation. Checked in the matrix. **Unverified:** the version and the display modes.                                                                                                                                                                                                                                                                                                                                                                                      |

Other hosts the [overview](https://modelcontextprotocol.io/extensions/apps/overview) and matrix list as rendering Apps: ChatGPT, Microsoft 365 Copilot, Goose, Postman, MCPJam, Archestra.AI, PostHog Code, Kiro Crew, Glean and mcp-use. MCP Inspector is listed as partial, which makes it useful for testing.

## How Apps and resources coexist

- The spec lets servers keep UI-only resources out of `resources/list`. The host still reads them by URI. ([stable spec](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx))
- Claude Code filters `ui://` and `mcp-app` resources out of `@` mentions and its resource tools, so they don't pollute the model's resource list. "A server that offers only UI resources shows an empty resource list". ([Claude Code MCP docs](https://code.claude.com/docs/en/mcp))
- VS Code: MCP Apps can read resources, but "native servers don't automatically appear in the editor's resource browser". ([VS Code extension guide](https://code.visualstudio.com/api/extension-guides/ai/mcp))
- No source gives guidance on pairing data resources (for example `threat://CVE-…`) with Apps. Data resources and `ui://` resources are separate namespaces, and the View can `resources/read` either when the host grants `serverResources`.

## What this means for watchdog

- Rendering hosts for a local stdio server: Claude Desktop, VS Code/Copilot (inline only) and Cursor. Claude Code and Codex, the map's primary targets, get text only. The text and `structuredContent` path is therefore the main product, and the Views are an enhancement.
- Recommended shape:
  - Always register the Scan and Threat-detail tools with `registerAppTool` and `_meta.ui.resourceUri`.
  - Always return a complete `content` text answer plus `structuredContent`.
  - Do not split tool variants by capability: hosts without Apps ignore the meta (spec). This avoids depending on unverified details of capability exposure in SDK v2.
  - Keep any app-only helper tools (`visibility: ["app"]`) non-essential, because Claude Code hides them.
- Views must inline all JS, CSS and fonts (default CSP), take data from `tool-result` or app-only tool calls rather than fetching `tinesoft.github.io`, map watchdog tokens to host variables with fallbacks, and treat copy-to-clipboard as optional.
- Keep each result well under 25k tokens (Claude Code) and 150k characters (Claude Desktop): page or trim Threat lists.
