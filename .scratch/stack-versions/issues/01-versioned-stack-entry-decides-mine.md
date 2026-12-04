# A versioned Stack entry decides Mine, end to end

Status: ready-for-agent
Blocked by: None (can start immediately)

## Why

The tracer bullet for [the spec](../spec.md): the matching rule lives in one core function (the deep module), and its first visible effect lands with it. Every other ticket builds on this one. Vocabulary: `GLOSSARY.md` (Stack entry, Mine, Unconfirmed). Format and exact-package rule: ADR 0004.

## What to build

- **Core matching**: one function that takes a Threat and the Stack and returns each matching Stack entry's verdict, as the spec's "Matching" section describes:
  - `plain`;
  - `affected`, with the upgrade target on the entry's major (Scan's fix-target logic);
  - `not affected`;
  - `unconfirmed`, with its reason, `range` or `name`.

  It also gives the Threat's roll-up: Mine, Unconfirmed, or cleared by your versions. It uses Scan's version comparison and affected grammar, and the exact-name rule (package; Maven artifact id; Go last segment without `/vN`; with no registry, the product and its last word). `isMine` keeps its signature and returns the rolled-up Mine.

- **Core Stack rules**: parse and validate a Stack entry (`name` or `name@version`; last `@` after the first character; version starts with a digit after an optional `v`; a name starting with `@` needs a `/`).
  - A version replaces the plain name, and a plain name replaces its versions.
  - Removing a name removes all its entries.
  - A replacement takes the first replaced entry's place in the order.

  The Stack helpers apply these rules, and invalid entries are refused with the messages from the design.

- **Web app**:
  - The "Add anything you run" box accepts `name@version`, shows the refusal message under the box, and confirms a replacement with a toast. Until ticket 03, a chip simply reads the entry as typed.
  - Mine, Risk, the Inbox rule, the Dog, alerts and My stack follow the new rule with no other change.
  - Loading saved state and importing drop invalid entries, and an old Stack loads unchanged.

## Acceptance criteria

- [ ] Unit tests cover the matching function:
  - a version inside or outside a range;
  - several versions of one name;
  - pre-release, `p` and `v` versions;
  - exact names for a scoped npm package, a Maven artifact id, a Go `/vN` module and a no-ecosystem product;
  - `tar@…` against a `tar-fs` package giving `unconfirmed` (`name`);
  - a missing or unreadable range giving `unconfirmed` (`range`);
  - a plain plus a versioned entry on one Threat (Mine, not Unconfirmed);
  - the upgrade target, and none on the major.
- [ ] Unit tests cover the Stack rules: replace in both directions, order kept, removing a name, every refusal (`7.x`, `^1.2`, `latest`, `tar@`, `@1.2.3`, `tar@@1.2.3`), and `@theia/core@1.73.0` accepted.
- [ ] e2e: adding `follow-redirects@1.15.9` takes CVE-2024-28849 out of My stack. It stays in All Threats.
- [ ] e2e: an Exploited Threat the user's versions clear doesn't make the Dog bark.
- [ ] e2e: a refused entry shows its message and leaves the Stack unchanged.
- [ ] e2e: an old saved state and an old export load with the same Stack and Mine as before.
- [ ] The existing unit and e2e suites pass.
