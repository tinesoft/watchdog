<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/watchdog.svg">
  <img alt="watchdog: which public vulnerabilities affect the software you run" src="docs/images/watchdog.svg" width="128">
</picture>

# watchdog

[![CI](https://github.com/tinesoft/watchdog/actions/workflows/ci.yml/badge.svg)](https://github.com/tinesoft/watchdog/actions/workflows/ci.yml)
[![Deploy](https://github.com/tinesoft/watchdog/actions/workflows/deploy.yml/badge.svg)](https://github.com/tinesoft/watchdog/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Astro](https://img.shields.io/badge/Astro-static-BC52EE.svg)](https://astro.build)
[![PWA](https://img.shields.io/badge/PWA-works%20offline-5A0FC8.svg)](#-install-it)

</div>

A static web app that tells you which public vulnerabilities affect the software you run. Three times a day a GitHub Action sweeps authoritative sources (CISA, GitHub Advisories, NVD, CERTs, vendors and security labs) and publishes the result. You tell the dog what you run, and it raises the alarm when something in your stack is being exploited. Everything you decide, your stack, triage and notes, stays in your browser.

```text
 watchdog          Search CVE, package, product…  ( / )        ● swept 2 h ago · next in 5h24   ☼  🔔  ⚙
 ┌────────────┐
 │ Inbox   13 │   CVE-2021-44228  NEW   Log4Shell: JNDI lookup remote code execution   CRIT 10.0  ● EXPLOITED
 │ My stack 2 │   CVE-2025-29927  NEW   Next.js middleware authorization bypass        CRIT 9.1   ◆ MY STACK
 │ Triage   0 │
 │ // woof! 1 │   Riskiest first: exploited, then yours, then by CVSS.
 └────────────┘
```

---

## 📸 Screenshots

### Your stack, ranked

![The My stack view: two threats that match the stack, the exploited one first, with the detail panel open on Log4Shell showing the fix command and the triage buttons](docs/images/my-stack-dark.png)

### Scan dependencies

![The Scan dependencies view: a package.json pasted in, three vulnerable dependencies found, each with the version to upgrade to and a copyable install command](docs/images/scan-dark.png)

### Light theme

![The Inbox in the light theme with a threat open in the detail panel](docs/images/inbox-light.png)

---

## ✨ Features

- 📥 **An Inbox that empties.** Threats that are new since you last cleared it and that you have not triaged, riskiest first. **Mark all as read** clears it.
- 🐕 **A dog that barks.** When a new threat in your stack is being exploited the dog barks, the count turns red and a card says so. Otherwise it patrols.
- 🎯 **Your stack.** Quick-add presets, an autocomplete over about 70 packages and products, or anything you type. Matching is by whole word in a threat's title, product and package. Add the exact version you run, as `next@15.1.0`, and threats whose affected versions leave it out stop counting as yours; a line under **My stack** says how many your versions cleared. When a version can't be checked, the threat stays yours and is marked **unconfirmed**.
- 🔥 **Ranked by risk.** Exploited first, then yours, then a high Exploit likelihood, then CVSS. Filter by category (packages, languages, OS, AI, tools), **Exploited only** and search.
- 🔎 **A detail panel.** CVSS bar with the Exploit likelihood under it, what is affected and what fixes it, the CISA required action for exploited threats, the advisories that cover it, and a copyable fix command for npm, PyPI, Maven, Gradle, Go, NuGet, Cargo, Composer and Bundler, one for each release line that has a fix, so you stay on your major. With a version in your stack, **Your version** says whether it is affected and what to upgrade to.
- ✅ **Triage with notes.** Investigating, Patched, Not affected or Ignored, plus a note per threat. Triaged threats leave the Inbox.
- 🧰 **Scan dependencies.** Drop `package.json`, `package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`, `bun.lock`, `requirements.txt`, `poetry.lock`, `uv.lock`, `Pipfile.lock`, `go.mod`, `Cargo.lock`, `Gemfile.lock`, `composer.lock`, `pom.xml`, `gradle.lockfile`, `packages.lock.json`, a `.csproj`, or a CycloneDX or SPDX 2.x JSON SBOM (`bom.json`, `sbom.json`, `*.cdx.json`, `*.spdx.json`, `*.sbom.json`). Each result says what to upgrade to, the lowest fix on the major you run. The file is read in your browser and checked against today's feed. **Add to my stack** puts the scanned packages in your stack, Direct dependencies first.
- 🤖 **An MCP server for your coding agent.** `@watchdog-sec/mcp` lets Claude Code, Cursor, VS Code and other MCP hosts check the Sweep, look up and search threats, and scan a repo's dependency files for a fix plan in risk order. Hosts that support MCP Apps also show the threat and the plan as cards. It's read-only and remembers nothing between calls. Set it up from [its README](apps/mcp/README.md#-installation).
- 📰 **Field reports.** Research from security labs and news outlets, linked to the threats it covers, with a filter per lab.
- 🌐 **Sources.** Every source watchdog knows, in five groups, with the result of its last sweep. A source that fails keeps its last result and is marked as failed.
- 🔔 **Alerts while it is open.** A bell with the new threats in your stack, optional browser notifications, one per new threat, and an RSS feed for when watchdog is closed.
- 🔗 **Hand-offs.** **Open GitHub issue** pre-fills a new issue on a repository you choose. **Copy as Markdown**, **Copy link** and **Export CSV** do what they say. The issue and the Markdown carry the CVSS score and the Exploit likelihood. Nothing is posted for you.
- 📴 **Works offline.** Installable, and after one visit it opens with no network, showing the last sweep.
- 🌗 **Dark and light.** A collapsible sidebar, keyboard shortcuts (`/` focuses search), reduced-motion support and every state also written as a word, not colour alone.

---

## 📦 Install it

**watchdog** is a web app at **https://tinesoft.github.io/watchdog/**. Nothing to install, but you can add it to your device:

- **Chrome, Edge, Brave:** the install icon in the address bar, or the menu → **Install watchdog**.
- **Safari on iOS:** Share → **Add to Home Screen**.
- **Firefox:** use it in a tab. Firefox on desktop does not install web apps.

After the first visit it works offline. When a new version is ready, a small prompt asks you to reload. It never reloads on its own.

**watchdog** is also an MCP server, [`@watchdog-sec/mcp`](https://www.npmjs.com/package/@watchdog-sec/mcp) on npm, so you can use it from your coding agent 🤖. [Its README](apps/mcp/README.md#-installation) says how to install it.

---

## 🚀 Usage

### Tell the dog what you run

Open **Edit my stack**, tick the presets you use or type anything else, and press Enter. **My stack** then lists the threats that match, and the Inbox and the dog react to them. **Add to my stack** in a threat's detail panel adds its package in one click.

To match on the version you run, type `name@version`, such as `next@15.1.0`. After `@` the box suggests the exact package names in the feed. Each name gets one chip, with its versions inside it; **+ version** adds another one. A threat on that exact package counts as yours only when your version is among the affected ones. A threat that names it some other way, or whose affected versions are unknown, stays yours, marked **? unconfirmed**. The detail panel's **Your version** box gives the verdict for each version and the upgrade target, and the line under **My stack** opens the threats your versions cleared.

### Triage

Open a threat and pick a status. Statuses and notes are yours: they are never part of the collected data. **Triage** lists everything you have acted on.

### Scan a project

Open **Scan dependencies**, drop a file or paste its contents, and press **Sniff it**. Each vulnerable dependency shows the version to move to and the command to run. Ticking **Check with OSV.dev** also asks [OSV.dev](https://osv.dev) about every dependency, which finds more but sends package names, ecosystems and versions to `api.osv.dev`. It is off by default.

**Add to my stack** in the Scan's summary opens a checklist of the scanned packages, each with its version. When the file says which packages are direct, they come first and the rest wait under **Pulled in by them**. Filter the list, use **Select all** or **Select none**, then add what's ticked. The toast has an **Undo**.

### Alerts

Open the bell, turn on **Browser alerts** and choose a level: **Exploited only**, **Critical or exploited**, or **Anything in my stack**. The page cannot notify you while it is closed. For that, subscribe to the RSS feed at `/watchdog/feed.xml`, which lists the newest exploited and critical threats.

### How threats are ranked

Threats are compared tier by tier. A later tier only breaks ties in the ones above it.

| Tier | Signal                                                         |
| ---- | -------------------------------------------------------------- |
| 1    | Exploited (listed in CISA's Known Exploited Vulnerabilities)   |
| 2    | Mine (matches your stack; not in a Scan)                       |
| 3    | Exploit likelihood of 10% or more (FIRST's 30-day forecast)    |
| 4    | CVSS base score                                                |
| 5    | Exploit likelihood, highest first; Threats with none come last |
| 6    | Latest published, then id                                      |

### The icons

Threat types come from keywords and CWE ids, and are a hint rather than a verdict: **virus** (runs code), **worm** (spreads or floods), **trojan** (arrives in disguise), **hacker** (gets past a check) and **bug** (anything else). Severity bands are CVSS 9.0 and up critical, 7.0 and up high, below that medium.

---

## 🤖 Use watchdog from an agent

An AI agent reaches watchdog in two ways. Both answer from the same Sweep data and say how fresh it is.

|                | The MCP server, `@watchdog-sec/mcp`                                                         | Page tools, in the open watchdog tab                                                                      |
| -------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Who calls it   | A coding agent: Claude Code, Cursor, VS Code and other MCP hosts                            | The AI agent built into your browser, in a tab where watchdog is open                                     |
| What it sees   | The Sweep data only. It is stateless: pass a `stack` to mark the Threats that are Mine      | Your context too: Mine, the Inbox, Triage statuses and notes                                              |
| What it can do | Read: look up and search Threats, Scan a repo's dependency files from disk, check the Sweep | Read the same, read your Inbox, and change your Stack, Triage statuses and notes, each with an Undo toast |
| Use it when    | You work in a repo and want a fix plan for its dependencies                                 | You want an agent to triage with you, on the data you see                                                 |

Set up the MCP server from [its README](apps/mcp/README.md#-installation).

### Page tools

A Page tool is an action the open tab offers to an AI agent in the same browser, through [WebMCP](https://webmachinelearning.github.io/webmcp/). The tab offers eight of them once its data has loaded, cached or fresh:

| Page tool           | What it does                                                                                                   |
| ------------------- | -------------------------------------------------------------------------------------------------------------- |
| `search_threats`    | The feed, filtered and in Risk order, each Threat with your Triage status, note and whether it's in your Inbox |
| `get_threat`        | One Threat, with the same context                                                                              |
| `get_inbox`         | Your Inbox, in Risk order. Reading it marks nothing as seen: only you clear the Inbox                          |
| `scan_dependencies` | A fix plan for dependency file contents the agent passes in. Nothing leaves the browser                        |
| `sweep_status`      | When the last Sweep ran, when the next is due, and which Sources failed                                        |
| `set_triage_status` | Sets or clears the Triage status of one or more Threats                                                        |
| `update_stack`      | Adds Stack entries (`next@15.1.0`) to your Stack and removes others                                            |
| `set_note`          | Writes or clears your note on one Threat                                                                       |

Every change shows at once, in every open tab, with a toast naming the agent and an **Undo** button. An agent can't clear your Inbox, change settings, import or export your data, or open GitHub issues. Agents on other websites can't reach these tools. The 🧪 button beside the MCP link opens **Settings → 🧪 WebMCP**, which says whether WebMCP is on in this browser and how to enable it.

WebMCP is an origin trial in Chrome and Edge. To try Page tools locally, turn on `about:flags#enable-webmcp-testing` (`chrome://flags/#enable-webmcp-testing` in Chrome) and restart the browser.

---

## ⚙️ Settings

| Setting               | What it does                                                                                  |
| --------------------- | --------------------------------------------------------------------------------------------- |
| Theme                 | Dark or light. Starts from your system theme.                                                 |
| Repository and labels | Where **Open GitHub issue** opens its pre-filled issue, as `owner/repo`, and the labels on it |
| Export as JSON        | Downloads your stack, triage, notes and settings, in a file named by date                     |
| Import from JSON      | Loads a watchdog export, keeping this device's theme, sidebar and alerts. Offers an Undo      |
| Reset everything      | Erases all of it from this browser                                                            |

---

## 🔒 Data and privacy

- **What lives where.** Your stack, triage, notes and settings live in this browser's `localStorage`. There is no account and no server that sees them. They do not sync between devices: use **Export as JSON** and **Import from JSON** to move them. Import refuses any file that is not a watchdog export.
- **What watchdog fetches.** Only its own files from the same origin: the app, the sweep's data and the feed. The one exception is **Check with OSV.dev**, which you turn on yourself.
- **Issues.** **Open GitHub issue** only builds a link. You post, or not, on github.com.
- **Untrusted text.** Everything that comes from a feed is escaped before it is shown, and only `http` and `https` links are rendered as links.
- **CSV.** Exported cells that start with `=`, `+`, `-` or `@` are prefixed so a spreadsheet does not run them as formulas.

---

## 🌍 Where the data comes from

The sweep (`pnpm nx collect web`) merges these into one list of threats, and each source's result is shown on the Sources page.

| Group               | Collected                                                                       | Listed, link only                                       |
| ------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Governments / CERTs | CISA KEV, NIST NVD, CERT-FR                                                     | CERT-EU, CSSF, CIRCL                                    |
| Vendor              | Microsoft MSRC, Spring, Jenkins, Node.js                                        | Oracle, OpenJDK, NGINX, Palo Alto Networks, Sonar       |
| Advisory database   | GitHub Advisory Database, FIRST Exploit Prediction Scoring System               | OSV.dev (used live by Scan), Snyk, Docker Scout, GitLab |
| Security vendor     | Kaspersky, ESET, Sophos, Sonatype, Microsoft Security Blog, Google Project Zero |                                                         |
| Security news       | BleepingComputer, The Hacker News, SecurityWeek                                 |                                                         |

Link-only sources have no usable public feed, or block automated clients. They stay on the Sources page so the list is honest about what is and is not collected.

Discussions come from Hacker News, which is not a Source: each Sweep reads its stories of 100 points or more and attaches them to the Threats they name. Turn them off under Settings › Appearance.

---

## ⚠️ Limits

- **Alerts need the page open.** A static site cannot receive push messages. Use the RSS feed for alerts while it is closed.
- **A window, not a history.** The data covers the last 90 days of high and critical advisories, new critical NVD entries from the last 30 days, and the exploited threats the last sweep already knew. Older threats drop out. Your triage of a threat that left the window stays in your browser but the threat is no longer listed.
- **Matching is by name, then by version.** A stack entry matches a whole word in a threat's title, product or package. A version only clears a threat on that exact package whose affected versions are known. Otherwise the threat stays yours, unconfirmed.
- **Threat type and category are heuristics.** They come from keywords and CWE ids, with a small hand-curated file for notable CVEs.
- **A threat with no score waits.** One that no source has scored cannot be ranked, so it appears once a later sweep finds a score.
- **Three times a day.** Sweeps run at 01:23, 09:23 and 17:23 UTC (GitHub cron has no time zone), so the newest hours can be missing, and GitHub can start a scheduled run late.
- **Not a scanner for your infrastructure.** It reads public advisories and the files you give it. It does not see your servers.

---

## 🛠️ Development

An [Nx](https://nx.dev) workspace with pnpm: an Astro app written in vanilla TypeScript (`apps/web`), the MCP server (`apps/mcp`) and the logic they share (`packages/core`). Open the repository in the dev container, or use Node 24.

```sh
pnpm install
pnpm dev     # http://localhost:4321/watchdog/, on seed data
pnpm check   # lint, typecheck, test, build
```

The WebMCP origin-trial tokens come from the `PUBLIC_ORIGIN_TRIAL_TOKENS` repository variable, a comma-separated list the deploy workflow passes to the build. Each token becomes an origin-trial meta tag; a fork that leaves it unset gets none.

The layout, the Sweep, the workflows and how releases work are in [`CONTRIBUTING.md`](CONTRIBUTING.md). The original plan is in [`docs/design/plan.md`](docs/design/plan.md).

---

## 🤝 Contributing

Contributions are welcome. Read [`CONTRIBUTING.md`](CONTRIBUTING.md) first: branches, Conventional Commits, the checks to run and how to add a source. Use the words in [`GLOSSARY.md`](GLOSSARY.md).

---

## 📄 License

[MIT](LICENSE) © 2026 Tine Kondo.
