# Show Unconfirmed in rows and the "Your version" box in the detail panel

Status: ready-for-agent
Blocked by: 01

## Why

Once versions decide Mine, the user has to see why a Threat is Mine or not, and what to do about it. See [the spec](../spec.md), user stories 24–34, and the design (`docs/design/Main.dc.html`: `.unconf`, the "Your version" box).

## What to build

- **Row:** a `? UNCONFIRMED` tag after ◆ MY STACK on a Threat that is Mine and Unconfirmed.
- **Detail panel:** a "Your version" box above "How to fix", one line per versioned Stack entry that names the Threat. Each line shows the entry, a coloured verdict and a note:
  - affected: "Upgrade to X, the lowest fix on N.x.", or "No fix on N.x yet. Fixed in: …";
  - not affected: "Outside <range>, so this threat is not in My stack.";
  - Unconfirmed (`range`): the range can't be compared, or the affected versions are unknown;
  - Unconfirmed (`name`): matched by name, the package is P, and "Add <short name>@<version> to check it."

  A plain entry adds no line. The box is hidden when there are no lines.

## Acceptance criteria

- [ ] e2e on the seed data with the design's sample Stack (`next@15.1.0`, `windows`, `openssh@9.6p1`, `follow-redirects@1.15.9`), checking each panel case:
  - affected with an upgrade target (CVE-2025-29927 → 15.2.3);
  - Unconfirmed (`range`) (CVE-2024-6387);
  - not affected (CVE-2024-28849, opened from All Threats);
  - Unconfirmed (`name`), from a routed Threat or a Stack entry that matches only by word.
- [ ] e2e: the UNCONFIRMED tag shows on an Unconfirmed row and not on a confirmed one.
- [ ] e2e: an Exploited Unconfirmed Mine Threat in the Inbox makes the Dog bark.
- [ ] Screenshots of the panel at 390px and on desktop, compared with the design.
