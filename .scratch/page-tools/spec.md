# Spec: Page tools through WebMCP

Status: ready-for-agent

The open watchdog tab offers Page tools (see `GLOSSARY.md`) to an AI agent in the same browser, through WebMCP. The decision and the alternatives it rejected are in [ADR 0003](../../docs/adr/0003-page-tools-via-webmcp.md), which builds on ADR 0001 (browser-held state) and ADR 0002 (stateless MCP server). Every decision below was settled with the maintainer in a grilling session.

## Problem Statement

A developer who uses watchdog keeps their Stack, Triage statuses, notes and Inbox in the browser. The `@watchdog-sec/mcp` server gives a coding agent the public feed, but it knows nothing about the user: the agent has to be told the Stack on every call, can't see what is already triaged or what is in the Inbox, and can't record a decision. More and more browsers now have an AI agent built in, and that agent can only reach watchdog by scraping and clicking the UI. So "what in my Inbox should I worry about?" or "mark everything my lockfile has already patched" means doing it by hand, Threat by Threat.

## Solution

When the browser supports WebMCP, the open watchdog tab registers a small set of Page tools. A browser agent can search Threats, read one Threat, Scan pasted dependency files, check the Sweep status and read the Inbox, all with the user's context (Mine, Triage status, notes, Inbox) already applied. It can also set Triage statuses, change the Stack and write notes. The browser asks the user to confirm each change. The tab shows the change at once, and a toast names it and offers Undo. The tools use the same names, inputs and freshness envelope as the MCP server, so an agent that knows one knows the other. On a browser without WebMCP nothing changes.

## User Stories

### Reading with the user's context

1. As a developer with an in-browser agent, I want to ask "what's in my Inbox?" and get the same Threats, in the same Risk order, as the Inbox view, so that I can triage by conversation.
2. As a developer, I want the agent's searches to apply my Stack automatically, so that I never have to repeat my Stack to it.
3. As a developer, I want to be able to give the agent a different Stack for one search, so that I can ask "what if I also ran nginx?" without editing my Stack.
4. As a developer, I want every Threat the agent sees to carry my Triage status, my note and whether it is in my Inbox, so that it doesn't suggest work I've already done.
5. As a developer, I want the agent to filter by Triage status, so that "which of my Exploited Threats are untriaged?" takes one call.
6. As a developer, I want the agent to read one Threat in full (Advisories, fix commands, Field reports, Discussions), with my status and note, so that it can explain it to me.
7. As a developer, I want the agent to Scan dependency files I paste or drop into the chat, so that I can check a project without opening the Scan view.
8. As a developer, I want a Page tool Scan never to send my package list off the site, so that ADR 0001's promise holds even when an agent runs the Scan.
9. As a developer, I want the agent to tell me how fresh the data is (collected when, stale, Sweep overdue), so that I know whether the answer is current, even offline.
10. As a developer, I want the agent reading my Inbox not to clear it or mark anything seen, so that the Dog, the favicon count and the Inbox still reflect what _I_ have looked at.

### Changing the user's state

11. As a developer, I want the agent to set the Triage status of one or more Threats in one call, so that "mark these 12 as patched" is one confirmation, not 12.
12. As a developer, I want the agent to clear a Triage status, so that a Threat can come back to the Inbox when I change my mind.
13. As a developer, I want the agent to add products and packages to my Stack and remove them, so that I can say "I just added Redis".
14. As a developer, I want the agent to write or clear a note on a Threat, so that I can record why I made a decision.
15. As a developer, I want the browser to ask me before any change is made, so that nothing changes without my say.
16. As a developer, I want to see the change in the tab straight away, so that I can watch what the agent does.
17. As a developer, I want a toast that names what the agent changed, so that I notice changes I approved in a hurry.
18. As a developer, I want an Undo on that toast that puts back exactly what was there before, so that a mistaken or manipulated change costs one click.
19. As a developer with watchdog open in two tabs, I want a change made in one tab to show in the other, so that the stale tab doesn't overwrite it on my next click.
20. As a developer, I want the agent unable to clear my Inbox, change settings, import or export my data, or open GitHub issues, so that the actions it can take stay small and reversible.
21. As a developer, I want a Triage status or note on an unknown Threat ID to be rejected with a clear error, so that a typo doesn't create orphan state.

### Availability and discovery

22. As a developer on a browser without WebMCP, I want the app to behave and load exactly as before, so that the feature costs me nothing.
23. As a developer on a supported browser, I want the tools to appear only once data is loaded, cached or fresh, so that the agent never calls a tool that can't answer.
24. As a developer offline with cached data, I want the tools to work on that cache and say it's stale, so that the app stays useful offline.
25. As a developer, I want a line in Settings → Data telling me this tab offers Page tools, shown only when my browser supports them, so that I find out the feature exists.
26. As a developer, I want the README to explain both ways to use watchdog from an agent (the MCP server and Page tools), when to use which, and how to switch the flag on, so that I can pick the right one.
27. As a developer, I want other websites' agents unable to reach these tools, so that my Stack and Triage statuses never leave watchdog's origin.

### Maintainers and forks

28. As the maintainer, I want the Page tools and the MCP server to come from one set of definitions, so that names, schemas and results never drift apart.
29. As the maintainer, I want existing MCP server behaviour to stay identical after the definitions move, so that the npm package needs no new major version.
30. As the maintainer, I want the origin-trial tokens set at build time from a repository variable, so that renewing one doesn't need a commit.
31. As someone running a fork, I want no origin-trial meta tag unless I set my own tokens, so that my fork doesn't carry tokens for another origin.
32. As the maintainer, I want visitors without WebMCP not to download the tool definitions or zod, so that the main bundle doesn't grow.
33. As an agent author, I want read tools marked read-only and as returning untrusted content, so that my agent can skip confirmation for them and treat Threat text as data, not instructions.

## Implementation Decisions

### Shared tool contract in core

- **New subpath export `@watchdog-sec/core/tools`.** It holds the tool definitions now in the MCP server: input and output zod schemas, the freshness envelope, the compact and full Threat shapes, search filtering and ranking, Scan, and the descriptions and annotations. It also holds the new tools and the user-context extensions.
- **One dispatcher is the seam.** It takes a tool name, the input, the Sweep data (threats, reports, status, `now`) and, optionally, the user's context (Stack, Triage statuses, notes, seen, seen Exploited). It returns the structured result and its text form. For writes it also returns the next user context. It does no I/O. The stdio server and the web app are thin adapters that call it.
- **Without a user context, results are identical to today's MCP server, field for field.** The stdio server never passes one (ADR 0002 stays true).
- **With a user context:**
  - Every compact and full Threat gains `status` (Triage status, or none), `note` and `inInbox`. `mine` is computed from the user's Stack unless the call passes `stack`, which overrides it for that call.
  - `search_threats` gains a `status` filter: one Triage status, or "untriaged".
  - `inInbox` uses the existing Inbox rule (see the glossary). It moves into core if it isn't there already, so the web view and the tool share it.
- **New tools, available only with a user context:**
  - `get_inbox`: the Inbox in Risk order, paged like `search_threats`, with the envelope.
  - `set_triage_status`: a list of Threat IDs (matched case-insensitively, like `get_threat`) and a status: one of the four Triage statuses, or "clear". Unknown IDs reject the whole call, and nothing changes.
  - `update_stack`: terms to add and terms to remove, normalised as the app already does (trimmed, lowercased, deduplicated). It returns the new Stack.
  - `set_note`: one Threat ID and a text. Empty text clears the note.
  - Each write returns a short summary of what changed (counts and IDs) plus the next user context.
- **Page Scan input.** `scan_dependencies` in the page takes file contents with a file name (as many files as the agent passes), never paths, and has no `checkOsv`. The stdio tool keeps its paths and `checkOsv`. The shared part is the parsing and matching.
- **Annotations.** Read tools: `readOnlyHint` and `untrustedContentHint`. Write tools: neither, and no `consequentialHint`. No `exposedTo`.
- **Contract versioning.** A breaking change to the shared contract is a major version of both `@watchdog-sec/mcp` and the web app.

### MCP server

- Registers its four tools from the shared definitions, with no user context. Its MCP Apps views, feed cache, User-Agent, path reading and OSV call stay in the server.
- No behaviour change. The existing client-harness tests pass unchanged.

### Web app

- **Page-tools module.** Loaded with a dynamic import only when the document has `modelContext`. It registers the eight Page tools with WebMCP once the first dataset (cached or fresh) is in memory. Each tool's `execute` calls the dispatcher with the current data and `Persisted`. The tools are registered with one abort signal, kept for unregistering.
- **Writes** go through the same path as UI actions: replace `Persisted`, save it, re-render. Existing actions that work on the selected Threat (e.g. setting the Triage status) gain variants that take Threat IDs, which both the UI and Page tools use.
- **Undo toast.** After a write, a toast names the change (e.g. "Agent marked 12 Threats patched", "Agent added redis to your Stack"), with an Undo button that restores the `Persisted` from before that write. Persisted is replaced, never mutated, so the previous object _is_ the undo. A later write replaces the toast and its Undo.
- **Tab sync.** A `storage` event listener for the app's storage key reloads `Persisted` (through `sanitize`) and re-renders. This applies to all writes, not only an agent's.
- **Settings → Data.** One line saying the tab offers Page tools to the browser's AI agent, shown only when `modelContext` exists.
- **Origin-trial tokens.** A build-time public variable holds a comma-separated list of tokens. The base layout emits one origin-trial meta tag per token, and none when it is unset. The deploy workflow sets it from a GitHub Actions repository variable.
- **README.** A section "Use watchdog from an agent" covering the MCP server and Page tools: what each sees, when to use which, and enabling the WebMCP flag for local testing.

## Testing Decisions

- **Good tests check behaviour a caller sees,** not internals: given Sweep data, a user context and a tool call, the result and the next user context. Given a page and an agent call, what the user sees.
- **Seam 1, the stdio client harness (exists).** The MCP server's tests connect a real MCP `Client` and check every result against the output schema. They stay unchanged and must stay green, which proves moving the contract into core changed nothing. Prior art: the threat, Scan and feed tests in the MCP app.
- **Seam 2, the core dispatcher (new, main seam).** Tested directly with the large deterministic dataset and seed fixtures from `@watchdog-sec/core/testing`. Covers:
  - the user-context fields and the `stack` override
  - the `status` filter
  - `get_inbox`, agreeing with the web Inbox rule, including Threats that became Exploited after being seen
  - every write, including bulk, clear, unknown IDs rejecting with no change, and Stack normalisation
  - the page Scan from contents with no network
  - parity: with no user context, results equal what the stdio server returns for the same input

  Prior art: the core tests and the web state tests (Inbox rule, seen handling).

- **Seam 3, one Playwright spec in the web e2e suite (exists).** It uses `@w3c/webmcp-polyfill` (dev dependency only), injected before the app boots. Covers:
  - tools register only after data loads
  - a `set_triage_status` call re-renders the row and shows the toast; Undo restores it
  - a second tab (same context) picks up the change
  - with no `modelContext`, the tool module is never requested and the Settings line is absent

  Prior art: the existing specs that drive the app through the UI. Check how the polyfill lets a test list and call tools; if it doesn't, call the registered `execute` through a test hook on the polyfill's registry.

## Out of Scope

- Clearing the Inbox, settings, alerts, import/export and the GitHub issue hand-off as Page tools.
- OSV.dev from a Page tool Scan.
- Exposing tools to other origins (`exposedTo`) or to iframes.
- The declarative (HTML form) WebMCP API, which isn't in the spec yet.
- Any user context in the stdio MCP server, or a bridge between the server and the tab.
- Getting the Chrome and Edge origin-trial tokens and setting the repository variable: a human step, best done with `/wizard` once the code lands.
- Firefox and Safari, which have no implementation.

## Further Notes

- WebMCP is a W3C Community Group draft. As of 2026-12 it runs as origin trials in Chrome 149 and Edge 150, behind `about:flags#enable-webmcp-testing` locally. Brave Leo and ChatGPT Desktop list support. The entry point is `document.modelContext.registerTool(tool, { signal })`. Expect API churn; keep the adapter thin so only it changes.
- Threat titles, Advisory text and Discussion titles come from outside sources and reach the agent through read tools. That's why reads carry `untrustedContentHint`, and why every write needs confirmation and has Undo.
- Agent reads never touch `seen`. Only the user clears the Inbox.
