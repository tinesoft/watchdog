# watchdog

A static web app that collects public vulnerability data and tells a developer which of it affects the software they run.

## Language

### Collected data

**Threat**:
One vulnerability, merged from every source that mentions it, identified by its CVE ID or an alias.
_Avoid_: Vulnerability, issue, finding

**Advisory**:
One source's published record about a Threat. A Threat can have many Advisories.
_Avoid_: Bulletin, notice

**Exploited**:
A Threat is Exploited when CISA's Known Exploited Vulnerabilities catalog lists it. No other source sets it.
_Avoid_: Actively exploited, in the wild, KEV (in UI copy)

**Field report**:
A security lab's or news outlet's article about a campaign or research. It is not a Threat, but can name the Threats it covers.
_Avoid_: Blog post, intel, article

**Discussion**:
A community thread about a Threat, with how much attention it drew. It is not an Advisory: the site hosting it did not publish the record.
_Avoid_: Buzz, mention, chatter, HN post

**Source**:
An authoritative site watchdog collects from, or lists as link-only.
_Avoid_: Feed, provider

**Sweep**:
One scheduled collection run across all Sources and Discussions. The published data is the result of the latest Sweep.
_Avoid_: Sync, crawl, scrape

### The user's context

**Stack**:
The list of products and packages the user says they run.
_Avoid_: Tech stack, inventory, watchlist

**Mine**:
A Threat is Mine when it matches the Stack.
_Avoid_: Relevant, affected

**Triage status**:
The user's own decision on a Threat: investigating, patched, not affected or ignored. It is never part of the collected data.
_Avoid_: State, resolution

**Inbox**:
The Threats with no Triage status that are new since the user last cleared it, or have become Exploited since the user saw them, and that are Exploited, Mine, or name a product. A new Threat that is none of these is still listed with all Threats, but stays out of the Inbox.
_Avoid_: Queue, unread

**Scan**:
Checking dependency files against the collected Threats, package by package and version by version, whether the user pastes or drops them in, or an agent has them read from disk. Unlike Mine, it never looks at the Stack.
_Avoid_: Audit, check

**Dependency file**:
A file that lists the packages some software uses, with their versions: a lockfile, a manifest or an SBOM.
_Avoid_: Manifest (when meaning any of them), deps file

**SBOM**:
A dependency file, in CycloneDX or SPDX form, that lists every component of a piece of software, such as a container image or a release, not just one project's packages.
_Avoid_: Bill of materials, software inventory

**Unconfirmed**:
A Threat whose package matches a dependency in a Scan, but whose affected versions are unknown, so the dependency's version cannot be checked against it.
_Avoid_: Possible match, unchecked match, maybe

**Risk**:
The order Threats are ranked in: Exploited first, then Mine, then CVSS score.
_Avoid_: Priority, score

### Agents

**Page tool**:
An action the open watchdog tab offers to an AI agent in the same browser. Unlike the MCP server's tools, it sees the user's context: Mine, the Inbox and Triage statuses.
_Avoid_: WebMCP tool, browser tool

### Mascot

**Dog**:
The mascot. It barks when a Mine Threat in the Inbox is Exploited, and patrols otherwise.
_Avoid_: Watchdog (that is the product name), bot
