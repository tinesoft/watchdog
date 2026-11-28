# What the latest MCP TypeScript SDK offers a stdio server

Type: research
Status: resolved
Research: branch research/latest-mcp-typescript-sdk, file .scratch/mcp-server/research/latest-mcp-typescript-sdk.md
Blocked by:

## Question

What is the current stable MCP TypeScript SDK (package name, version, release date, supported protocol revision), and what is its idiomatic API for a stdio server: registering tools with input and output schemas (zod version?), `structuredContent` alongside text content, prompts, error reporting, Node version requirements, ESM/CJS, and in-memory transports for tests? Note any breaking changes from earlier versions that older tutorials would get wrong. Primary sources only: the SDK repo, its changelog, and modelcontextprotocol.io.

## Answer

- **Package:** use v2, `@modelcontextprotocol/server@2.4.0` (2026-10-23; v2.0.0 shipped 2026-07-27). Tests use `@modelcontextprotocol/client@2.4.0`. v1 `@modelcontextprotocol/sdk@1.32.2` is maintenance-only (fixes for at least 6 months after 2026-07-27). Sources: https://registry.npmjs.org/@modelcontextprotocol/server, https://github.com/modelcontextprotocol/typescript-sdk (README, releases).
- **Protocol:** implements spec `2026-07-28` (`/specification/latest` redirects there) and still serves 2025-era clients (`2024-10-07` to `2025-11-25`) from the same entry by default. Source: https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/protocol-versions.md
- **Runtime:** Node >= 20, ESM-first with a CJS build in the `exports` map. Node-only code sits behind the `/stdio` subpath.
- **Schemas:** Standard Schema. Zod >= 4.2.0 (`import * as z from 'zod/v4'`) is a direct dependency, and **zod 3 is unsupported**. Pass `z.object(...)`; raw shapes are deprecated.
- **Stdio entry:** `serveStdio(() => new McpServer(...))` from `@modelcontextprotocol/server/stdio`, with `legacy: 'serve'` by default. Log only to stderr. `handle.close()` handles teardown. Source: https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/serving/stdio.md
- **Tools:** `registerTool(name, { title, description, inputSchema, outputSchema, annotations }, handler)`. `structuredContent` is type-checked and runtime-validated against `outputSchema`, and `content` may be left out (the JSON text is auto-generated). Keep output schemas object-rooted, because 2025-era connections wrap non-object ones in `{ result }`. Source: https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/servers/tools.md
- **Prompts:** `registerPrompt(name, { title, description, argsSchema }, cb => { messages })`. Bad arguments give a `-32602` protocol error.
- **Errors:** tool handlers return `isError: true`, or throw, and any throw becomes `isError`. Resource and prompt callbacks throw `ProtocolError(ProtocolErrorCode.X, ...)` (renamed from `McpError` / `ErrorCode`). Source: https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/servers/errors.md
- **Tests:** `InMemoryTransport.createLinkedPair()` covers the 2025 era only. `createMcpHandler(factory)` + `handler.fetch` as the `fetch` of `StreamableHTTPClientTransport` covers 2026-07-28 in-process. For stdio, spawn the process with `StdioClientTransport`. Source: https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/testing.md
- **Tutorial traps (v1 to v2):** single `sdk` package and deep `.js` imports; `server.tool()` / `.prompt()` / `.resource()` (removed); zod 3; `StdioServerTransport` + `connect` instead of `serveStdio`; `extra` instead of `ctx`; Node 18. Source: https://ts.sdk.modelcontextprotocol.io/v2/migration/upgrade-to-v2
