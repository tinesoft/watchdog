# The open tab offers Page tools through WebMCP; the MCP server stays stateless

The user's Stack, Triage statuses, notes and Inbox live in the browser (ADR 0001), so the stdio MCP server cannot see them (ADR 0002). Instead of bridging that state out to the server, the web app registers Page tools with WebMCP (`document.modelContext`) so an agent in the same browser comes to the state. The tools keep the stdio server's contract (the same names, inputs and freshness envelope, with `status`, `note` and `inInbox` added to each Threat) and are built from one set of definitions in `@watchdog-sec/core`. Reads have no side effects. Writes (Triage status, Stack, notes) are left unmarked as read-only, so the browser asks the user to confirm each one.

Considered:

- Read-only Page tools. Rejected: most of the value is the agent doing triage chores, and an Undo on every write makes a bad write cheap to reverse.
- A separate, page-shaped tool set. Rejected: one contract means an agent that knows one surface knows the other, and the logic does not drift.
- Exposing the tools to other origins (`exposedTo`). Rejected: it sends the user's Stack and Triage statuses to third parties, the data flow ADR 0001 avoids.
- Waiting for WebMCP to ship natively. Rejected: on browsers without `document.modelContext` the code never runs, and the origin-trial token is a build-time variable that forks leave unset.

Consequences: the browser-state bridge ADR 0002 rejected "for now" now exists, inside the page rather than in the server. Page tools never leave the origin, so a Page tool Scan has no `checkOsv`, and the opt-in OSV.dev request stays a UI choice. An agent reading the Inbox does not mark anything seen: only the user clears it. A Page tool that fails returns `{ error }` instead of throwing, because WebMCP turns a throw into a bare OperationError that loses the message; each tool's description and output schema say so. Writes in one tab reach the others through a `storage` listener, so a stale tab can't overwrite them. A breaking change to the shared contract bumps the major version of both the npm package and the web app. The API is a Community Group draft behind origin trials (Chrome 149, Edge 150), so it may change underneath us.
