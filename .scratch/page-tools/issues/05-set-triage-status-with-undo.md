# 05: `set_triage_status` with confirmation, re-render and an Undo toast

**What to build:** A browser agent can set or clear the Triage status of one or more Threats in one call.

- **Confirmation:** the tool has no read-only hint (and no `consequentialHint`), so the browser asks the user first.
- **Effect:** the tab replaces and saves the persisted state, then re-renders, so the user sees the change at once.
- **Undo toast:** a toast names the change (e.g. "Agent marked 12 Threats patched"), with an Undo that restores the persisted state from before that write. A later write replaces the toast and its Undo.
- **Core:** the dispatcher handles the write and returns a summary plus the next user context. IDs match case-insensitively, like `get_threat`. Any unknown ID rejects the whole call, and nothing changes.
- **Web:** the existing UI action that sets the Triage status of the selected Threat gains a variant that takes Threat IDs, used by both the UI and the tool.

See the spec, "New tools" and "Web app".

**Blocked by:** 02, 03

**Status:** ready-for-agent

- [x] Dispatcher tests: one ID, many IDs, "clear" (the Threat can come back to the Inbox), mixed-case IDs, and an unknown ID leaving the state unchanged
- [x] E2E (polyfill): the call re-renders the row, the toast names the change, and Undo restores the previous statuses
- [x] E2E: a second tab shows the change
- [x] The UI's own Triage status buttons behave as before
