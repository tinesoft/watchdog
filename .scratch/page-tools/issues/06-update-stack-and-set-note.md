# 06: `update_stack` and `set_note`

**What to build:** A browser agent can change the user's Stack and notes, with the same confirmation, re-render, toast and Undo as ticket 05.

- **`update_stack`:** takes terms to add and terms to remove, normalised as the app already does (trimmed, lowercased, deduplicated), and returns the new Stack. Mine and the Inbox update to match.
- **`set_note`:** takes one Threat ID and a text; empty text clears the note. An unknown ID is rejected.
- **Toasts** name the change (e.g. "Agent added redis to your Stack", "Agent wrote a note on CVE-…").

See the spec, "New tools".

**Blocked by:** 05

**Status:** ready-for-agent

- [x] Dispatcher tests: add, remove, add and remove in one call, normalisation and duplicates, removing a term that isn't there, note set and clear, unknown ID
- [x] E2E (polyfill): adding a term makes a matching Threat Mine in the UI, and Undo restores the previous Stack
- [x] Both tools carry no read-only hint
