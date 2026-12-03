# 04: Large dropped files in the web Scan view

**What to build:** A developer can drop a dependency file of up to 50 MB into the Scan view without the tab freezing. A dropped file over about 200 KB is kept but not shown in the paste box: the drop area shows its name and how many components it holds, with a way to clear it and go back to pasting. Scanning it works as for any file. See [spec](../spec.md), "Web Scan view".

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] Files up to 50 MB are accepted; a larger one gets the existing "too large" toast
- [ ] A dropped file over the threshold shows its name and component count, not its text
- [ ] Clearing it empties the Scan and shows the paste box again
- [ ] Small dropped files and pasting behave as before
- [ ] One Playwright test drops a generated large lockfile and sees the name and count, then a finding after Scanning
