## 1.1.0 (2026-12-05)

### 🚀 Features

- **web:** list FIRST EPSS as a collected Source ([35dff00](https://github.com/tinesoft/watchdog/commit/35dff00))
- **core:** spell out the Exploit likelihood tiers wherever the Risk order is stated ([1e8d57a](https://github.com/tinesoft/watchdog/commit/1e8d57a))
- **web:** import only watchdog exports, with an Undo, keeping this device's settings ([6f12e23](https://github.com/tinesoft/watchdog/commit/6f12e23))
- **web:** add a Scan's packages to the Stack from the Scan view ([3a7867e](https://github.com/tinesoft/watchdog/commit/3a7867e))
- **core:** give unconfirmed and stackVersions in Threat outputs ([2ec70af](https://github.com/tinesoft/watchdog/commit/2ec70af))

### 🩹 Fixes

- **web:** spell out FIRST's Exploit Prediction Scoring System as the Source name ([2607b76](https://github.com/tinesoft/watchdog/commit/2607b76))
- **core:** refuse an invalid Stack entry in a call's stack ([9ef95ac](https://github.com/tinesoft/watchdog/commit/9ef95ac))

### ❤️ Thank You

- Tine Kondo @tinesoft

## 1.0.2 (2026-12-03)

### 🚀 Features

- **core:** scan SPDX 2.x JSON SBOMs like CycloneDX ones ([003f9e7](https://github.com/tinesoft/watchdog/commit/003f9e7))
- **web:** hold a large dropped file out of the Scan paste box ([3a37bb9](https://github.com/tinesoft/watchdog/commit/3a37bb9))
- **web:** show a CycloneDX SBOM's not-checked line in the Scan view ([555752a](https://github.com/tinesoft/watchdog/commit/555752a))
- **core:** scan CycloneDX SBOMs and say which components were not checked ([1965a28](https://github.com/tinesoft/watchdog/commit/1965a28))
- **web:** show Unconfirmed Threats in the Scan view after the findings ([6a8431e](https://github.com/tinesoft/watchdog/commit/6a8431e))
- **web:** list the Yarn, pnpm and Bun lockfiles in the Scan format hint ([8d544f9](https://github.com/tinesoft/watchdog/commit/8d544f9))
- **core:** read yarn.lock, pnpm-lock.yaml and bun.lock in a Scan ([e3dec91](https://github.com/tinesoft/watchdog/commit/e3dec91))
- **core:** scan poetry.lock, uv.lock and Pipfile.lock with each tool's fix command ([d6809bc](https://github.com/tinesoft/watchdog/commit/d6809bc))
- **web:** show WebMCP support in a 🧪 button and a Settings tab, from the design ([c53d06f](https://github.com/tinesoft/watchdog/commit/c53d06f))
- **core:** say in each Page tool that a failure comes back as { error } ([be640ca](https://github.com/tinesoft/watchdog/commit/be640ca))
- **web:** offer search, read and Sweep status as Page tools ([48fba78](https://github.com/tinesoft/watchdog/commit/48fba78))
- **core:** add the shared tool contract behind one dispatcher ([c265fce](https://github.com/tinesoft/watchdog/commit/c265fce))

### 🩹 Fixes

- **core:** order PEP 440, Maven, Go and Ruby versions as their ecosystems do ([79423e0](https://github.com/tinesoft/watchdog/commit/79423e0))
- **web:** say the app, not the tab, offers Page tools, from the design ([c4ead82](https://github.com/tinesoft/watchdog/commit/c4ead82))
- **web:** word the WebMCP tab so it holds when WebMCP is off, from the design ([ab3acaf](https://github.com/tinesoft/watchdog/commit/ab3acaf))
- **core:** write nothing when a triage or note call changes nothing; get_inbox is Page-only ([bf1bf59](https://github.com/tinesoft/watchdog/commit/bf1bf59))

### ❤️ Thank You

- Tine Kondo @tinesoft

## 1.0.1 (2026-12-02)

### 🚀 Features

- **web:** sweep three times a day, in APAC, EMEA and Americas working hours ([8bd00e3](https://github.com/tinesoft/watchdog/commit/8bd00e3))

### 🩹 Fixes

- **web:** link the version to its web-vX.Y.Z release ([e9bac81](https://github.com/tinesoft/watchdog/commit/e9bac81))

### ❤️ Thank You

- Tine Kondo @tinesoft

# 1.0.0 (2026-12-01)

### 🚀 Features

- **mcp:** return Discussions from search_threats and Scans too ([c54e43a](https://github.com/tinesoft/watchdog/commit/c54e43a))
- **mcp:** return a Threat's Discussions from get_threat ([24bb293](https://github.com/tinesoft/watchdog/commit/24bb293))
- **web:** collect Hacker News Discussions for Threats ([c27b4f1](https://github.com/tinesoft/watchdog/commit/c27b4f1))
- **web:** copy a Threat's ID from the detail pane ([ebcf3a3](https://github.com/tinesoft/watchdog/commit/ebcf3a3))
- **mcp:** render the Scan results App view ([9e5b03e](https://github.com/tinesoft/watchdog/commit/9e5b03e))
- **mcp:** render the Threat detail App view ([cfe2679](https://github.com/tinesoft/watchdog/commit/cfe2679))
- **mcp:** add scan_dependencies and the check_repo prompt ([120ca84](https://github.com/tinesoft/watchdog/commit/120ca84))
- **mcp:** add get_threat and search_threats ([a8b41e1](https://github.com/tinesoft/watchdog/commit/a8b41e1))
- **mcp:** stand up the MCP server with the feed layer and sweep_status ([08fb47e](https://github.com/tinesoft/watchdog/commit/08fb47e))
- **web:** fit Threat rows on a phone ([a8208b3](https://github.com/tinesoft/watchdog/commit/a8208b3))
- **web:** name the product of Threats only NVD reports, from CVE.org ([4b4b9e1](https://github.com/tinesoft/watchdog/commit/4b4b9e1))
- **web:** bring back Threats that become Exploited after they were seen ([1f7b756](https://github.com/tinesoft/watchdog/commit/1f7b756))
- **web:** keep the list fast and the Inbox calm with 2,500 Threats ([5dada10](https://github.com/tinesoft/watchdog/commit/5dada10))
- **web:** debounce the Threat search ([6c8b4a2](https://github.com/tinesoft/watchdog/commit/6c8b4a2))
- **web:** ask for a stack when Edit my stack is empty ([e091976](https://github.com/tinesoft/watchdog/commit/e091976))
- **web:** add label chips and pin the frame on large screens ([754ed4d](https://github.com/tinesoft/watchdog/commit/754ed4d))
- **web:** apply the design update ([1f64c55](https://github.com/tinesoft/watchdog/commit/1f64c55))
- **web:** installable offline PWA, deploy and release workflows ([437b4d4](https://github.com/tinesoft/watchdog/commit/437b4d4))
- **web:** collect threats and field reports from public sources ([a4e306c](https://github.com/tinesoft/watchdog/commit/a4e306c))
- **web:** scan dependencies, browser alerts, and e2e coverage in CI ([3875308](https://github.com/tinesoft/watchdog/commit/3875308))
- **web:** port the design shell, threat list, stack, sources and field reports ([16bf239](https://github.com/tinesoft/watchdog/commit/16bf239))

### 🩹 Fixes

- **release:** push and create GitHub Releases again ([226223c](https://github.com/tinesoft/watchdog/commit/226223c))
- **ci:** build main on scheduled and manual deploys ([f3320e3](https://github.com/tinesoft/watchdog/commit/f3320e3))
- **mcp:** count Exploited Threats in the fix plan, and open a no-fix step's Threat ([d41701a](https://github.com/tinesoft/watchdog/commit/d41701a))
- **core:** give a Threat's fix one command per release line ([949a1d9](https://github.com/tinesoft/watchdog/commit/949a1d9))
- **mcp:** fail a swept feed that loses status.json, and act on review ([1da94d8](https://github.com/tinesoft/watchdog/commit/1da94d8))
- **web:** collect NVD CVEs that only their assigner scored ([3a09f06](https://github.com/tinesoft/watchdog/commit/3a09f06))
- **ci:** check the whole history on a branch's first push ([a9d2232](https://github.com/tinesoft/watchdog/commit/a9d2232))

### ❤️ Thank You

- Tine Kondo @tinesoft