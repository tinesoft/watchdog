# Stack chips with versions

Status: ready-for-agent
Blocked by: 01

## Why

With several versions per name, a flat list of `name@version` chips is hard to read and edit. See [the spec](../spec.md), user stories 2–10 and 37, and the design (`docs/design/Main.dc.html`: `.schip`, `.sver`, `.sbtn`, `.sver-in` in Edit my stack).

## What to build

- **One chip per name**, in Stack order, with its versions as pills. Each pill has a ✕ that removes that version, and removing the last version leaves the plain name.
- **"+ version"** opens a version field inside the chip. Enter adds the version with the core rules, including the refusal message under the chips and replacing the plain name. Escape, or Enter on an empty field, closes it.
- **✕ on the chip** removes the name and all its versions. Its accessible name says so when there are versions.
- **The hint under the chips** says that with no version every version matches, and that removing the last version keeps the name.
- **Presets** read as added when their name is in the Stack, versioned or not. Turning a preset off removes all its entries.
- A toast confirms when a version replaces the plain name or the reverse.

## Acceptance criteria

- [ ] e2e: add a version from "+ version", and the chip shows it and the plain name is gone.
- [ ] e2e: remove one of two versions, then the last one, and the plain name stays.
- [ ] e2e: the chip's ✕ removes every entry of the name.
- [ ] e2e: an invalid version in the chip field shows the message and changes nothing.
- [ ] e2e: a preset whose name is in the Stack with a version shows as added.
- [ ] Keyboard only: every chip control is reachable and labelled.
- [ ] Screenshots of Edit my stack at 390px and on desktop, compared with the design.
