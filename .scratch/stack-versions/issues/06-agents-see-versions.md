# Agents see Stack versions

Status: ready-for-agent
Blocked by: 01

## Why

The Page tools and the MCP server share the core with the web app (ADR 0002, ADR 0003). An agent asked "am I affected by CVE-X?" should answer the way the detail panel does, and edit the Stack with the same rules as the user. See [the spec](../spec.md), user stories 39–43 and the "Tools" decisions.

## What to build

- **`update_stack`**:
  - `add` and `remove` take Stack entries, with the core validation and replacement rules.
  - An invalid entry is an error that changes nothing, and says which entry and why.
  - `removed` lists the entries a replacement took out, and the text summary says what was replaced.
  - The description and input schema describe a Stack entry with `next@15.1.0` as the example, and stop calling it a "term".
- **Threat outputs**: every tool output that carries `mine` (`get_threat`, `search_threats`, the inbox and user-context tools) also carries:
  - `unconfirmed`;
  - `stackVersions`, one item per versioned entry that names the Threat: `entry`, `verdict` (`affected`, `not affected` or `unconfirmed`), and `fixTarget` or `reason` (`range` or `name`) where they apply.

  Both appear only when a Stack is in play. The text output mentions an affected version's upgrade target and an Unconfirmed reason.

- **MCP `stack` argument**: accepts Stack entries, and its description gives the `name@version` form. A plain list works as before.

## Acceptance criteria

- [ ] Tool tests: `update_stack` with `next@15.1.0` replaces `next` and lists it in `removed`. Adding `next` back removes its versions. `next@7.x` is refused and nothing changes.
- [ ] Tool tests: `get_threat` and `search_threats` with a versioned Stack return `mine`, `unconfirmed` and `stackVersions` for each verdict, and none of them without a Stack.
- [ ] The MCP parity test passes with a versioned Stack.
- [ ] The MCP README's tool descriptions and `GLOSSARY.md` terms match.
- [ ] Adding output fields doesn't break the published tool contract (no required field removed or renamed).
