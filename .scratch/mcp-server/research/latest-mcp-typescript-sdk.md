# Research: the latest MCP TypeScript SDK for a stdio server

Answers [issue 01](../issues/01-latest-mcp-typescript-sdk.md). Checked 2026-11-27 against the npm registry, the `modelcontextprotocol/typescript-sdk` repo (`main` = v2, `v1.x` branch = v1), and modelcontextprotocol.io. Code snippets are lifted from the SDK's own docs.

## TL;DR

- **Use v2: `@modelcontextprotocol/server@2.4.0`** (released 2026-10-23). The README calls v2 "the stable release line". v2.0.0 shipped on 2026-07-27.
- v1 (`@modelcontextprotocol/sdk`, latest `1.32.2`, also 2026-10-23) is maintenance-only: bug and security fixes "for at least six months after the v2 release (2026-07-27)", so until about late January 2027 at minimum. Most tutorials online are v1 tutorials.
- Protocol: v2 implements **MCP spec `2026-07-28`** (the "modern" era). It also still serves the 2025-era revisions (`2024-10-07` … `2025-11-25`, the "legacy" era) from the same entry point by default. `https://modelcontextprotocol.io/specification/latest` redirects to `/specification/2026-07-28`.
- Runtime: **Node >= 20**, `"type": "module"`. It ships both ESM (`.mjs`) and CJS (`.cjs`) builds through an `exports` map. Watchdog requires Node >= 24 and ESM, so either build works.
- Schemas: **Standard Schema**. Zod **v4, >= 4.2.0** is the supported path (`import * as z from 'zod/v4'`), and Zod v3 is **no longer supported**. `zod ^4.2.0` is a regular dependency of the server package, not a peer. Valibot and ArkType also work.

## Versions (npm registry)

| Package                          | Latest | Published  | engines   | Notes                                                  |
| -------------------------------- | ------ | ---------- | --------- | ------------------------------------------------------ |
| `@modelcontextprotocol/server`   | 2.4.0  | 2026-10-23 | node >=20 | deps: `zod ^4.2.0`, `@modelcontextprotocol/core 2.4.0` |
| `@modelcontextprotocol/client`   | 2.4.0  | 2026-10-23 | node >=20 | for tests or a client                                  |
| `@modelcontextprotocol/core`     | 2.4.0  | 2026-10-23 | node >=20 | raw Zod wire schemas only; arrives transitively        |
| `@modelcontextprotocol/node`     | 2.1.2  | 2026-10-23 | node >=20 | HTTP adapter, so not needed for stdio                  |
| `@modelcontextprotocol/sdk` (v1) | 1.32.2 | 2026-10-23 | node >=18 | peer `zod ^3.25 \|\| ^4.0`                             |

Sources: https://registry.npmjs.org/@modelcontextprotocol/server, https://registry.npmjs.org/@modelcontextprotocol/sdk, https://github.com/modelcontextprotocol/typescript-sdk/releases (tags `v2.4.0`, `1.32.2`).

Versioning ([VERSIONING.md](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/VERSIONING.md)): `core`, `client`, `server`, `server-legacy` and `codemod` are a fixed group that always shares one version. The HTTP adapters version on their own. The SDK follows semver, and dropping a negotiated protocol revision counts as a breaking change.

## Packages and imports

There are nine published packages ([docs/get-started/packages.md](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/get-started/packages.md)). A stdio server installs only `@modelcontextprotocol/server`:

```ts
import { McpServer } from '@modelcontextprotocol/server' // runtime-neutral root
import { serveStdio } from '@modelcontextprotocol/server/stdio' // Node-only subpath
```

- The package root is runtime-neutral and never reaches Node builtins. Node-only code sits behind `./stdio`, which exports `serveStdio` and `StdioServerTransport`.
- Other server subpaths: `./ext/skills`, `./ext/skills/node`, `./validators/ajv`, `./validators/cf-worker`. Deep v1 paths such as `@modelcontextprotocol/sdk/server/mcp.js` no longer resolve.
- The tests' client comes from `@modelcontextprotocol/client` (and `@modelcontextprotocol/client/stdio` for `StdioClientTransport`). Put it in `devDependencies`.

## The idiomatic stdio server

The stdio entry is `serveStdio(factory)` ([docs/serving/stdio.md](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/serving/stdio.md)):

```ts
const handle = serveStdio(() => {
  const server = new McpServer({ name: 'watchdog', version: '1.0.0' })
  // server.registerTool(...), server.registerPrompt(...)
  return server
})
process.on('SIGINT', () => void handle.close())
```

- `serveStdio` owns the transport and calls the factory once per connection. The connection's opening exchange pins its protocol era.
- The `legacy` option defaults to `'serve'`, so a 2025-era client (`initialize` handshake) gets served by an instance from the same factory. `'reject'` refuses such clients. Keep the default, since today's hosts may still open with `initialize` ([docs/serving/legacy-clients.md](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/serving/legacy-clients.md)).
- The 2025-only wiring `server.connect(new StdioServerTransport())` still works, but it is the legacy-era entry ([docs/protocol-versions.md](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/protocol-versions.md) matrix).
- **Log to stderr only** (`console.error`), because stdout is the JSON-RPC channel. v2 does silently skip non-JSON stdout lines, but don't rely on that.
- Teardown: `handle.close()`. On stdin EOF the connection tears itself down. Release keep-alive handles (timers, such as a cache refresh) in `server.server.onclose`, or the process won't exit.
- The stdio read buffer is capped at 10 MB by default (`maxBufferSize`). One oversized message closes the connection ([migration: behavioral changes](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/skills/mcp-typescript-sdk-upgrade-to-v2/references/behavioral-changes.md)).
- Manual testing: `npx @modelcontextprotocol/inspector node ./dist/server.js`.

## Tools: input and output schemas, structuredContent

Source: [docs/servers/tools.md](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/servers/tools.md).

```ts
server.registerTool(
  'product-details',
  {
    title: 'Product details', // display name
    description: 'Look up one product by its exact name',
    inputSchema: z.object({ name: z.string().describe('Exact name') }),
    outputSchema: z.object({ name: z.string(), price: z.number() }),
    annotations: { readOnlyHint: true },
  },
  async ({ name }) => {
    const output = { name, price: 24 }
    return { content: [{ type: 'text', text: JSON.stringify(output) }], structuredContent: output }
  },
)
```

- `registerTool(name, config, handler)`. `inputSchema` and `outputSchema` are **schema objects** (`z.object(...)`), not raw shapes. Raw `{ field: z.string() }` shapes are still accepted, but only through `@deprecated` overloads.
- From that one schema the SDK builds the advertised JSON Schema, validates arguments before the handler runs, and infers the handler's argument types. `.describe()` text carries over into the JSON Schema.
- Invalid arguments come back as a normal tool result with `isError: true` ("Input validation error: ..."), so the model can retry.
- `outputSchema` + `structuredContent`: TypeScript **checks the returned `structuredContent` against `outputSchema`** (added in v2; v1 typed it loosely). A success result with no `structuredContent` is a compile error. The SDK also validates at runtime before the result leaves the server.
- With a typed `outputSchema` you may **leave out `content`**. The server then sends `JSON.stringify(structuredContent)` as one text block for clients that ignore structured content. Supply your own `content` when you want readable text (watchdog's rule is that every tool answers completely without an App).
- The returned value must satisfy both the input and output sides of the schema: `.default()` fields must be supplied, and a `.transform()` breaks this. Enum strings built from wider types need narrowing or `satisfies`.
- Don't annotate the callback as `Promise<CallToolResult>`. Use `ToolCallback<typeof in, typeof out>` or `ToolResultFor<typeof out>`.
- The wire encoding of structured results differs by era. On 2025-era connections, a non-object output schema gets wrapped in `{ result: ... }`. Use **object-rooted output schemas** to avoid that (server CHANGELOG 2.4.0, #3081).
- Content blocks: `text`, `image`, `audio` (base64 + `mimeType`), `resource` (embedded) and `resource_link`.
- `maxToolInputElements` (constructor option, off by default) caps the size of argument arrays and objects. The transport's `maxRequestBodySize` defaults to 4 MiB.
- A tool with no `inputSchema` gets `(ctx)` as its only argument (v1 passed `extra`).

## Prompts

Source: [docs/servers/prompts.md](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/servers/prompts.md).

```ts
server.registerPrompt(
  'review-code',
  {
    title: 'Code Review',
    description: '...',
    argsSchema: z.object({ code: z.string().describe('The code to review') }),
  },
  ({ code }) => ({
    messages: [
      { role: 'user' as const, content: { type: 'text' as const, text: `Review:\n\n${code}` } },
    ],
  }),
)
```

- `argsSchema` is a Zod object. Prompt arguments are strings on the wire.
- An invalid prompt argument is a **protocol error** (`-32602`), not an `isError` result.
- Clients surface prompts to people (as slash commands), while the model picks tools.

## Error reporting

Source: [docs/servers/errors.md](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/servers/errors.md).

- **Tool handlers:** return `{ content: [...], isError: true }` with a recovery hint in the text. A throw also works: the SDK converts **any** exception a tool throws, `ProtocolError` included, into an `isError: true` result whose text is the exception message. The one exception is `UrlElicitationRequiredError`. `outputSchema` validation is skipped on `isError` results.
- **Resource, prompt and completion callbacks:** throw `ProtocolError(ProtocolErrorCode.X, message, data?)` or a typed subclass (`ResourceNotFoundError(uri)` gives `-32602` with `data.uri`). Any other exception becomes `-32603`.
- **Renamed:** v1's `McpError` / `ErrorCode` are now `ProtocolError` / `ProtocolErrorCode`. Local SDK failures are `SdkError` with a code (for example `ERA_NEGOTIATION_FAILED`).

## In-memory testing

Source: [docs/testing.md](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/testing.md).

Two in-process options, both using a real `Client` from `@modelcontextprotocol/client`:

1. **`InMemoryTransport.createLinkedPair()`** (exported from `@modelcontextprotocol/client`): `await server.connect(serverT); await client.connect(clientT)`. This connects **2025-era instances only**.
2. **`createMcpHandler(factory)` + `handler.fetch`** passed as the `fetch` option of `StreamableHTTPClientTransport`, with `versionNegotiation: { mode: 'auto' }` on the client. This is the in-process way to cover the **2026-07-28** era, and it reuses the same `McpServer` factory that `serveStdio` takes. Close the client, then `handler.close()`, in `afterEach`.

Stdio itself has no in-process shortcut. Cover it by spawning the built server with `StdioClientTransport` from `@modelcontextprotocol/client/stdio`.

Tool failures resolve as `isError: true` results, so tests assert on them rather than catching. Assert the happy path on `structuredContent`.

Implication for watchdog: export a `createServer()` factory, hand it to `serveStdio` in `main`, and drive it from Vitest through `handler.fetch` (modern era) and/or `createLinkedPair` (legacy era), plus one spawn smoke test.

## Breaking changes that v1-era tutorials get wrong

From the [upgrade guide](https://ts.sdk.modelcontextprotocol.io/v2/migration/upgrade-to-v2) (source under [skills/mcp-typescript-sdk-upgrade-to-v2/](https://github.com/modelcontextprotocol/typescript-sdk/tree/main/skills/mcp-typescript-sdk-upgrade-to-v2)):

| v1 / tutorials                                                                     | v2                                                                                                                                                                                                |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm i @modelcontextprotocol/sdk`                                                  | `@modelcontextprotocol/server` (+ `client` for tests)                                                                                                                                             |
| `import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'`              | `from '@modelcontextprotocol/server'`; stdio from `'@modelcontextprotocol/server/stdio'`                                                                                                          |
| `server.tool(name, desc, shape, cb)`, `server.prompt(...)`, `server.resource(...)` | **removed**; `registerTool` / `registerPrompt` / `registerResource(name, ..., metadata, cb)` (metadata is required, `{}` is fine)                                                                 |
| raw shape `{ name: z.string() }`                                                   | `z.object({ name: z.string() })` (raw shapes deprecated)                                                                                                                                          |
| zod 3 (`^3.25`)                                                                    | zod **>= 4.2.0** only. A zod-3 range type-checks but fails at runtime on the first `tools/list`                                                                                                   |
| `new StdioServerTransport()` + `server.connect()`                                  | `serveStdio(factory)`                                                                                                                                                                             |
| `McpError`, `ErrorCode`                                                            | `ProtocolError`, `ProtocolErrorCode`                                                                                                                                                              |
| handler `extra` argument                                                           | `ctx` (for example `ctx.mcpReq.log()`)                                                                                                                                                            |
| `structuredContent` loosely typed                                                  | type-checked against `outputSchema`                                                                                                                                                               |
| Node 18                                                                            | Node 20+                                                                                                                                                                                          |
| `initialize` handshake is the only one                                             | 2026-07-28 adds `server/discover`, a per-request `_meta` envelope, `inputRequired(...)` instead of server-to-client elicitation, and `subscriptions/listen` instead of unsolicited `list_changed` |

A codemod (`@modelcontextprotocol/codemod`) exists for migrations. A new project doesn't need it.

Also deprecated as of spec `2026-07-28` (SEP-2577), but kept for at least 12 months: `sampling`, `roots`, and the `logging` capability behind `ctx.mcpReq.log()`. On the modern era, logs flow only when the request's `_meta` carries `logLevel`.

## Open points for the spec

- MCP Apps (`ui://` resources, `_meta.ui`) are not part of the core SDK docs read here. That belongs to the Apps research ticket.
- Bump watchdog's workspace to `zod ^4.2.0` when adding the package. The repo has no zod dependency today, so there's no zod-3 dedupe problem.
