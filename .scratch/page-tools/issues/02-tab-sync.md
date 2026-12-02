# 02: Keep open tabs in sync

**What to build:** When watchdog is open in more than one tab, a change saved in one (Triage status, Stack, note, settings, anything persisted) shows in the others straight away. A stale tab can no longer overwrite it on the user's next click. The other tabs listen for `storage` events on the app's storage key, reload the persisted state through the existing sanitising, and re-render. This fixes an existing bug, and later Page tool writes (05, 06) depend on it. See the spec, "Tab sync".

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [x] Setting a Triage status in tab A updates the row in tab B without a reload
- [x] A later action in tab B keeps tab A's change instead of overwriting it
- [x] Malformed data written to the key by another tab is sanitised, not trusted
- [x] A Playwright spec with two pages in one browser context covers the above
