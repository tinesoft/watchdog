# How MCP Apps work, and which agent hosts render them

Type: research
Status: resolved
Research: branch research/mcp-apps-and-host-support, file .scratch/mcp-server/research/mcp-apps-and-host-support.md
Blocked by:

## Question

Starting from https://modelcontextprotocol.io/extensions/apps/overview: how does a server declare an App (UI resources, the `ui://` scheme, how a tool links to its view, the SDK or helper package and its version)? What can a view do (call tools back, receive tool results, sandbox and CSP limits, network access, clipboard, theming hooks), and how does a server detect or fall back when the host doesn't support Apps? Which hosts render MCP Apps today: Claude Code CLI, Claude Desktop, claude.ai, Codex CLI, Codex IDE extension, VS Code / Copilot, Cursor? Cite each host's own docs. Does any guidance say how Apps and resources should coexist?

## Answer

**Declaring an App** ([spec 2026-01-26](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx)):

- The view is a resource with a `ui://` URI and the MIME type `text/html;profile=mcp-app`. It returns one HTML5 document.
- An optional `_meta.ui` on the resource sets `csp`, `permissions`, `domain` and `prefersBorder`.
- A tool links to the view with `_meta.ui.resourceUri`. An optional `_meta.ui.visibility` (`["model","app"]` by default) controls whether the model, the view, or both can call the tool. The flat `ui/resourceUri` key is deprecated.
- The SDK is `@modelcontextprotocol/ext-apps` (npm `latest` 2.0.4, with 2.1.0 published but not tagged). Its `/server` export provides `registerAppTool`, `registerAppResource` and `getUiCapability`. It needs `@modelcontextprotocol/server@^2` (currently 2.4.0) and `zod@^4.2`.

**What a view can do:**

- **Messaging:** it talks to the host as JSON-RPC over `postMessage`.
- **Data in:** it receives `tool-input`, `tool-result` (`content`, `structuredContent`) and `host-context-changed`.
- **Calls out:** `tools/call` on its own server (including tools with `visibility: ["app"]`), `resources/read`, `ui/message`, `ui/update-model-context`, `ui/open-link`, `ui/request-display-mode` and size-changed. The draft adds `ui/download-file`.
- **Sandbox:** it runs in a sandboxed iframe. The default CSP blocks all network access (`connect-src 'none'`) and allows only inline or same-origin scripts and styles. The host never allows domains the server didn't declare.
- **Clipboard:** write access only, if the server requests `clipboardWrite` and the host grants it, so feature-detect.
- **Theming:** the host passes `theme` and standardized CSS variables in `hostContext`, and the view supplies its own fallbacks.

**Fallback:**

- A host without Apps treats the tool as a plain tool.
- Tools "MUST return meaningful content array even when UI is available". Servers MAY switch on `extensions["io.modelcontextprotocol/ui"]`.
- Recommendation: always register the tool with UI meta, and always return full text plus `structuredContent`.
- [OpenAI's guide](https://developers.openai.com/plugins/build/chatgpt-ui.md) and [Cursor's docs](https://cursor.com/docs/context/mcp) say the same.

**Host matrix** (source: [client matrix](https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/extensions/client-matrix.mdx) plus each host's docs):

| Host                             | Renders Apps?                                                                                                           | Source                                                                                                                                                                                      |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code CLI                  | No. It hides `ui://` resources from `@` and from its resource tools, and drops tools whose visibility lacks `model`.    | [Claude Code MCP docs](https://code.claude.com/docs/en/mcp)                                                                                                                                 |
| Claude Desktop                   | Yes, local stdio included. Side panel and app tools need a remote connector, and `ui.domain` isn't available for stdio. | [Claude: getting started](https://claude.com/docs/connectors/building/mcp-apps/getting-started), [troubleshooting](https://claude.com/docs/connectors/building/mcp-apps/troubleshooting.md) |
| claude.ai                        | Yes, for remote connectors only, so not for our stdio server.                                                           | Same as above                                                                                                                                                                               |
| Codex CLI, IDE extension and app | Not documented. Codex isn't in the matrix, and OpenAI calls it a client that runs without UI. Unverified.               | [Codex MCP docs](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)                                                                                                                     |
| VS Code / Copilot                | Yes, experimental, inline only.                                                                                         | [VS Code extension guide](https://code.visualstudio.com/api/extension-guides/ai/mcp)                                                                                                        |
| Cursor                           | Yes.                                                                                                                    | [Cursor MCP docs](https://cursor.com/docs/context/mcp)                                                                                                                                      |

**How Apps and resources coexist:** servers MAY leave UI-only resources out of `resources/list`, and Claude Code filters them out anyway. No source gives guidance on pairing data resources with Apps.

**Limits:** Claude Code allows 25k tokens per result (`MAX_MCP_OUTPUT_TOKENS`) and moves text over 50k characters to a file. Claude Desktop stops passing results over about 150k characters to the app inline, so Threat lists need trimming or paging.
