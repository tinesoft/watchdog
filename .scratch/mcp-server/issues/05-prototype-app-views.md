# What the Scan results and Threat detail App views look like

Type: prototype
Status: resolved
Prototype: branch prototype/mcp-app-views, file apps/mcp/prototype/app-views.prototype.html (also https://claude.ai/artifact/M6dUWcjUQFXsEtyqpqXtZz)
Blocked by: 02, 04

## Question

How should the Scan results and Threat detail MCP App views look and behave inside an agent host? Build rough views from watchdog's design tokens (`docs/design/`; the token layer moves into `@watchdog-sec/core`, see [Where the MCP package lives and how it shares watchdog's logic](03-package-layout-and-shared-logic.md)), fed by the structured output from the tool catalogue, and decide: the layout at a host's iframe width, dark and light themes, which actions they offer (copy the install command, open the Threat on the watchdog site, call a tool to drill into a Threat), and what they leave out compared with the web app.

## Answer

Decided with the maintainer on 2026-11-28, from a prototype with three layouts for each view. The layouts were shown in a simulated agent host at 380, 600 and 760px, in both themes, with stale, clean and OSV-failed edge cases. The fixtures followed the output shapes in [The tool catalogue: names, inputs and outputs](04-tool-catalogue.md). The prototype is the asset linked above.

### Scan results view: a fix plan

- **Header**: "N upgrades fix M Threats, K Exploited", then "In Risk order. Do number 1 first."
- **Body**: a numbered list, one step per finding, in Risk order (the number means the order to apply them). Each step has:
  - the install command, with Copy;
  - one line with `name version → target`, its file, and the CVE chips from layout A: a severity-coloured chip per Threat, its CVSS, and an Exploited marker.
- The step number of an Exploited finding is drawn in the critical colour.
- Each ecosystem with more than one finding gets a "Copy all <eco> commands (n)" button.
- Then a line with the files scanned (with their dependency counts) and any skipped files.
- Then an "Also known to OSV.dev, not in watchdog's feed" box, with ids linking to osv.dev.
- A stale-data banner at the top. An OSV failure warning. A "Clean." empty state when there are no findings.
- A footer showing how long ago the Sweep ran, with "Open watchdog ↗".
- Rejected: A on its own (it leads with totals, and the action comes second) and C, the flat Threat table (it repeats the text answer's Threat-centred list).

### Threat detail view: a compact card

- **Top row**: a severity badge with the CVSS score, the Exploited marker, then the id and published date on the right.
- The title, then the summary.
- If Exploited, the KEV required action in the critical colour.
- **The "How to fix" block from layout A**, which replaces B's one-line `pkg affected → fixed` row: a Package, Affected and Fixed in list, then the install command with Copy. It is left out of the command when `fixCommand` is empty, as for xz.
- A folded "Sources (n)" section holding the Advisories and Field reports, next to "open on watchdog ↗".
- A stale-data banner when the data is stale.
- Rejected: A, the full panel (too tall for inline chat) and C, the tabs (they hide the Exploited box behind a click).

### Behaviour

- **Drilling in**: clicking a CVE chip in the Scan view makes the view call `get_threat` itself, through the MCP Apps `tools/call`, and renders the Threat detail card in place, with "← Back to Scan results". It uses a normal tool the model can also see, so the rule against app-only tools still holds. Rejected: sending a `ui/message` to the chat, which puts a message there the user didn't type and costs a model turn.
- **Actions**: Copy (if the host refuses the clipboard, it selects the text and says "press ⌘C"), Open on watchdog and Copy link (through the host's `ui/open-link`), "Copy all" commands, and drilling in. Nothing changes state. Left out because they're browser-held or for the web only: Triage status, notes, GitHub issue, Add to my Stack, CSV export.
- **Theme**: watchdog's own colour tokens (the dark and light sets that move into `@watchdog-sec/core`), chosen from the host's theme. Severity, Exploited and lime keep their meaning in both themes.
- **Fonts**: the system stacks (`system-ui`, `ui-monospace`). No fonts are inlined, which keeps each view small (about 100–150 KB saved each).
- **Width**: designed for 360–760px, in one column. The page never scrolls sideways; only a command box scrolls inside itself. Height follows the content.

### Observed, not decided here

- The prototype's `next 14.2.10` finding targets `15.2.3`, because `highestFixed` picks the highest fixed version across all branches, even when `14.2.25` is on the same major. It's existing web Scan behaviour in `@watchdog-sec/core`, and it shows clearly in a "do this command" plan. It should go into the spec as its own fix ticket, or the web Scan keeps showing it too.
- No new glossary terms and no ADR.
