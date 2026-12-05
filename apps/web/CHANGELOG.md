## 1.4.1 (2026-12-05)

### 🩹 Fixes

- **web:** refresh seed data left over from older fixtures ([bf3d032](https://github.com/tinesoft/watchdog/commit/bf3d032))
- **web:** keep the app running when the browser blocks storage ([9df598e](https://github.com/tinesoft/watchdog/commit/9df598e))

### ❤️ Thank You

- Tine Kondo @tinesoft

## 1.4.0 (2026-12-05)

### 🚀 Features

- **web:** put Exploit likelihood in Copy as Markdown and the GitHub issue ([3ce6eb1](https://github.com/tinesoft/watchdog/commit/3ce6eb1))
- **web:** show Exploit likelihood under the CVSS score in the detail pane ([1759878](https://github.com/tinesoft/watchdog/commit/1759878))
- **web:** list FIRST EPSS as a collected Source ([35dff00](https://github.com/tinesoft/watchdog/commit/35dff00))
- **web:** collect Exploit likelihood in the Sweep as the first-epss Source ([c1bcd56](https://github.com/tinesoft/watchdog/commit/c1bcd56))
- **web:** give scored CVEs their Exploit likelihood, or the last Sweep's ([8b1842e](https://github.com/tinesoft/watchdog/commit/8b1842e))
- **web:** read FIRST's daily Exploit likelihood file in the Sweep ([374c9ad](https://github.com/tinesoft/watchdog/commit/374c9ad))
- **core:** spell out the Exploit likelihood tiers wherever the Risk order is stated ([1e8d57a](https://github.com/tinesoft/watchdog/commit/1e8d57a))
- **core:** rank Risk tier by tier, with Exploit likelihood ([0dcf613](https://github.com/tinesoft/watchdog/commit/0dcf613))
- **web:** import only watchdog exports, with an Undo, keeping this device's settings ([6f12e23](https://github.com/tinesoft/watchdog/commit/6f12e23))
- **web:** group, filter and select all in a long Scan-to-Stack checklist ([31cb53f](https://github.com/tinesoft/watchdog/commit/31cb53f))
- **web:** add a Scan's packages to the Stack from the Scan view ([3a7867e](https://github.com/tinesoft/watchdog/commit/3a7867e))
- **web:** show what your versions cleared from My stack ([9c156b0](https://github.com/tinesoft/watchdog/commit/9c156b0))
- **web:** suggest exact package names after @ in the add box ([7e72dba](https://github.com/tinesoft/watchdog/commit/7e72dba))
- **web:** show Unconfirmed on rows and a Your version box in the details ([187fcb9](https://github.com/tinesoft/watchdog/commit/187fcb9))
- **core:** give unconfirmed and stackVersions in Threat outputs ([2ec70af](https://github.com/tinesoft/watchdog/commit/2ec70af))
- **web:** show one Stack chip per name with its versions ([fe62a21](https://github.com/tinesoft/watchdog/commit/fe62a21))
- **web:** add name@version entries to the Stack ([759838c](https://github.com/tinesoft/watchdog/commit/759838c))

### 🩹 Fixes

- **web:** open the Exploit likelihood tooltip next to its label on a phone ([2eb4b8c](https://github.com/tinesoft/watchdog/commit/2eb4b8c))
- **web:** spell out FIRST's Exploit Prediction Scoring System as the Source name ([2607b76](https://github.com/tinesoft/watchdog/commit/2607b76))
- **web:** drop a stale Exploit likelihood today's file no longer gives, and log a reuse ([a5936d7](https://github.com/tinesoft/watchdog/commit/a5936d7))
- **web:** drop an OSV.dev answer that arrives after its Scan was forgotten ([be6e544](https://github.com/tinesoft/watchdog/commit/be6e544))
- **web:** settle the first visit an Undo puts back, and leave storage empty when it was ([da458e7](https://github.com/tinesoft/watchdog/commit/da458e7))
- **web:** refuse unmarked files without a Stack, and keep a first visit through an undone import ([a32c472](https://github.com/tinesoft/watchdog/commit/a32c472))
- **web:** name the file, not a manifest, when every package in it is direct ([810b57a](https://github.com/tinesoft/watchdog/commit/810b57a))
- **web:** wrap a long checklist name after its ':' or '/' at 390px ([cd2c5fa](https://github.com/tinesoft/watchdog/commit/cd2c5fa))
- **web:** ring the Stack chip's version field once, from the design ([aa52c8e](https://github.com/tinesoft/watchdog/commit/aa52c8e))
- **web:** suggest the Threat's exact package in the Unconfirmed hint ([c387e00](https://github.com/tinesoft/watchdog/commit/c387e00))
- **web:** offer Add to my stack only when no Stack entry names the Threat ([946697b](https://github.com/tinesoft/watchdog/commit/946697b))

### ❤️ Thank You

- Tine Kondo @tinesoft

## 1.3.0 (2026-12-03)

### 🚀 Features

- **core:** scan SPDX 2.x JSON SBOMs like CycloneDX ones ([003f9e7](https://github.com/tinesoft/watchdog/commit/003f9e7))
- **web:** hold a large dropped file out of the Scan paste box ([3a37bb9](https://github.com/tinesoft/watchdog/commit/3a37bb9))
- **web:** show a CycloneDX SBOM's not-checked line in the Scan view ([555752a](https://github.com/tinesoft/watchdog/commit/555752a))
- **web:** show Unconfirmed Threats in the Scan view after the findings ([6a8431e](https://github.com/tinesoft/watchdog/commit/6a8431e))
- **web:** list the Yarn, pnpm and Bun lockfiles in the Scan format hint ([8d544f9](https://github.com/tinesoft/watchdog/commit/8d544f9))
- **core:** scan poetry.lock, uv.lock and Pipfile.lock with each tool's fix command ([d6809bc](https://github.com/tinesoft/watchdog/commit/d6809bc))
- **web:** show WebMCP support in a 🧪 button and a Settings tab, from the design ([c53d06f](https://github.com/tinesoft/watchdog/commit/c53d06f))
- **core:** say in each Page tool that a failure comes back as { error } ([be640ca](https://github.com/tinesoft/watchdog/commit/be640ca))
- **web:** emit one origin-trial meta tag per WebMCP token ([6577e97](https://github.com/tinesoft/watchdog/commit/6577e97))
- **web:** say in Settings → Your data that the tab offers Page tools ([3347351](https://github.com/tinesoft/watchdog/commit/3347351))
- **web:** let an agent update the Stack and notes, with an Undo toast ([2489cc2](https://github.com/tinesoft/watchdog/commit/2489cc2))
- **web:** let an agent set Triage status, with an Undo toast ([0340de0](https://github.com/tinesoft/watchdog/commit/0340de0))
- **web:** offer search, read and Sweep status as Page tools ([48fba78](https://github.com/tinesoft/watchdog/commit/48fba78))
- **core:** add the shared tool contract behind one dispatcher ([c265fce](https://github.com/tinesoft/watchdog/commit/c265fce))

### 🩹 Fixes

- **web:** count a held SBOM's not-checked components too ([376e011](https://github.com/tinesoft/watchdog/commit/376e011))
- **core:** order PEP 440, Maven, Go and Ruby versions as their ecosystems do ([79423e0](https://github.com/tinesoft/watchdog/commit/79423e0))
- **web:** say the app, not the tab, offers Page tools, from the design ([c4ead82](https://github.com/tinesoft/watchdog/commit/c4ead82))
- **web:** word the WebMCP tab so it holds when WebMCP is off, from the design ([ab3acaf](https://github.com/tinesoft/watchdog/commit/ab3acaf))
- **web:** keep Page tools offered when one registration or the module load fails ([821e555](https://github.com/tinesoft/watchdog/commit/821e555))
- **web:** show the collapsed sidebar's tooltips above the main column ([448710b](https://github.com/tinesoft/watchdog/commit/448710b))
- **web:** keep cached data stale until a refresh brings fresh data ([d10671e](https://github.com/tinesoft/watchdog/commit/d10671e))
- **web:** undo only the agent's write, in its own toast ([8a34438](https://github.com/tinesoft/watchdog/commit/8a34438))
- **web:** keep open tabs in sync through storage events ([fab683b](https://github.com/tinesoft/watchdog/commit/fab683b))

### ❤️ Thank You

- Tine Kondo @tinesoft

## 1.2.0 (2026-12-02)

### 🚀 Features

- **web:** sweep three times a day, in APAC, EMEA and Americas working hours ([8bd00e3](https://github.com/tinesoft/watchdog/commit/8bd00e3))
- **web:** link to the MCP README from the sidebar foot ([e643019](https://github.com/tinesoft/watchdog/commit/e643019))

### 🩹 Fixes

- **web:** link the version to its web-vX.Y.Z release ([e9bac81](https://github.com/tinesoft/watchdog/commit/e9bac81))

### ❤️ Thank You

- Tine Kondo @tinesoft

## 1.1.0 (2026-12-01)

### 🚀 Features

- **web:** fail a shot.ts click fast and name what is on screen ([7bc748a](https://github.com/tinesoft/watchdog/commit/7bc748a))
- **web:** group Settings into tabs ([41f0cda](https://github.com/tinesoft/watchdog/commit/41f0cda))
- **web:** let shot.ts click tabs and skip hidden matches ([fe67a40](https://github.com/tinesoft/watchdog/commit/fe67a40))
- **web:** screenshot any data and saved state with shot.ts ([4f30904](https://github.com/tinesoft/watchdog/commit/4f30904))
- **mcp:** return a Threat's Discussions from get_threat ([24bb293](https://github.com/tinesoft/watchdog/commit/24bb293))
- **web:** show a Threat's Hacker News Discussions, behind a setting ([f51cbe5](https://github.com/tinesoft/watchdog/commit/f51cbe5))
- **web:** collect Hacker News Discussions for Threats ([c27b4f1](https://github.com/tinesoft/watchdog/commit/c27b4f1))
- **web:** copy a Threat's ID from the detail pane ([ebcf3a3](https://github.com/tinesoft/watchdog/commit/ebcf3a3))
- **mcp:** stand up the MCP server with the feed layer and sweep_status ([08fb47e](https://github.com/tinesoft/watchdog/commit/08fb47e))
- **core:** scan gradle.lockfile, packages.lock.json and .csproj files ([bf70352](https://github.com/tinesoft/watchdog/commit/bf70352))
- **web:** fit Threat rows on a phone ([a8208b3](https://github.com/tinesoft/watchdog/commit/a8208b3))
- **web:** name the product of Threats only NVD reports, from CVE.org ([4b4b9e1](https://github.com/tinesoft/watchdog/commit/4b4b9e1))
- **web:** bring back Threats that become Exploited after they were seen ([1f7b756](https://github.com/tinesoft/watchdog/commit/1f7b756))
- **web:** keep the list fast and the Inbox calm with 2,500 Threats ([5dada10](https://github.com/tinesoft/watchdog/commit/5dada10))
- **web:** debounce the Threat search ([6c8b4a2](https://github.com/tinesoft/watchdog/commit/6c8b4a2))
- **web:** ask for a stack when Edit my stack is empty ([e091976](https://github.com/tinesoft/watchdog/commit/e091976))
- **web:** add label chips and pin the frame on large screens ([754ed4d](https://github.com/tinesoft/watchdog/commit/754ed4d))

### 🩹 Fixes

- **release:** push and create GitHub Releases again ([226223c](https://github.com/tinesoft/watchdog/commit/226223c))
- **web:** name every tag of a Threat row to screen readers ([c667f03](https://github.com/tinesoft/watchdog/commit/c667f03))
- **web:** name a Threat's HN tag to screen readers ([fa5e62f](https://github.com/tinesoft/watchdog/commit/fa5e62f))
- **web:** stop the rows and detail pane flickering on every click ([c8e6b77](https://github.com/tinesoft/watchdog/commit/c8e6b77))
- **ci:** build main on scheduled and manual deploys ([f3320e3](https://github.com/tinesoft/watchdog/commit/f3320e3))
- **core:** give a Threat's fix one command per release line ([949a1d9](https://github.com/tinesoft/watchdog/commit/949a1d9))
- **mcp:** fail a swept feed that loses status.json, and act on review ([1da94d8](https://github.com/tinesoft/watchdog/commit/1da94d8))
- **core:** pick a Scan's fix target and command per ecosystem ([b6d846e](https://github.com/tinesoft/watchdog/commit/b6d846e))
- **web:** collect NVD CVEs that only their assigner scored ([3a09f06](https://github.com/tinesoft/watchdog/commit/3a09f06))

### ❤️ Thank You

- Tine Kondo @tinesoft

# 1.0.0 (2026-11-26)

### 🚀 Features

- **web:** scroll to the details on mobile and fix the drawer badge ([a3a25b5](https://github.com/tinesoft/watchdog/commit/a3a25b5))
- **web:** add the mobile layout ([ab6e885](https://github.com/tinesoft/watchdog/commit/ab6e885))
- **web:** apply the design update ([1f64c55](https://github.com/tinesoft/watchdog/commit/1f64c55))
- **web:** use an alert dot instead of a count on the tab icon ([846a148](https://github.com/tinesoft/watchdog/commit/846a148))
- **web:** show the sidebar's count as a badge on the alarm tab icon ([7efba6e](https://github.com/tinesoft/watchdog/commit/7efba6e))
- **web:** turn the tab icon to the alarm colour while the dog barks ([6312097](https://github.com/tinesoft/watchdog/commit/6312097))
- **web:** installable offline PWA, deploy and release workflows ([437b4d4](https://github.com/tinesoft/watchdog/commit/437b4d4))
- **web:** collect threats and field reports from public sources ([a4e306c](https://github.com/tinesoft/watchdog/commit/a4e306c))
- **web:** scan dependencies, browser alerts, and e2e coverage in CI ([3875308](https://github.com/tinesoft/watchdog/commit/3875308))
- **web:** port the design shell, threat list, stack, sources and field reports ([16bf239](https://github.com/tinesoft/watchdog/commit/16bf239))

### 🩹 Fixes

- **web:** keep the whole dog visible on the badged tab icon ([7b56216](https://github.com/tinesoft/watchdog/commit/7b56216))
- **ci:** check the whole history on a branch's first push ([a9d2232](https://github.com/tinesoft/watchdog/commit/a9d2232))

### ❤️ Thank You

- Tine Kondo @tinesoft