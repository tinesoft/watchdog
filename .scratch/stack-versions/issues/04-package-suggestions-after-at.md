# Suggest exact package names after `@`

Status: ready-for-agent
Blocked by: 01

## Why

A version is only checked against a Threat whose package has exactly that name (ADR 0004). Without help, people type the familiar name (`log4j`), and their version stays Unconfirmed forever. See [the spec](../spec.md), user stories 16–17, and the design's add box.

## What to build

- When the add box holds `name@` with no version yet, the suggestions are exact package names from the current feed that contain `name`. Each uses the short form where one counts (Maven artifact id, Go module's last segment without `/vN`), and is labelled with its ecosystem ("Maven package"). They are ordered by where the name appears, then by length, at most 6.
- Picking one by click or Enter fills the box with `package@` and waits for the version, without adding.
- With `name@version` typed, the only suggestion is "Add as typed", and only when the version is valid.
- Without `@`, suggestions work as today, and hide names already in the Stack, versioned or not.
- The hint text under the box matches the design.

## Acceptance criteria

- [ ] e2e on the seed: `log4j@` suggests `log4j-core`. Picking it fills `log4j-core@`, and typing `2.14.1` then Enter adds `log4j-core@2.14.1`.
- [ ] e2e: `next@` suggests `next`, and ↑ ↓ Enter work as they do without `@`.
- [ ] e2e: `next@7.x` offers no suggestion, and Enter shows the refusal message.
