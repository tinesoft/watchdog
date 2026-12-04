# 04: Add a Scan's packages to the Stack from the Scan view

Status: ready-for-agent
Blocked by: 02, 03

**What to build:** after a Scan, the user clicks "Add to my stack", ticks and unticks packages in the checklist, and clicks "Add N to my stack". The entries reach My stack, the Inbox, the Dog and other tabs. A toast confirms it, and Undo puts the Stack back. This ticket draws the checklist as a single list. Grouping and the long-list tools are ticket 05. Build from the synced design (see ticket 02's comments).

- [ ] The button sits in the Scan summary and opens the checklist in place. A new Scan or Clear resets it
- [ ] Rows come from ticket 03's offer function. The web app adds no rules of its own
- [ ] "In your stack" rows have no checkbox. "Replaces …" rows start unticked and, ticked, replace the old entry
- [ ] "Add N to my stack" shows the live count and is disabled at 0
- [ ] The toast reads "Added N to your stack". Its Undo restores the exact earlier Stack, under the existing Undo's rules (the existing Undo widens from agent writes to cover this)
- [ ] The user stays on the Scan view
- [ ] Keyboard-reachable, labelled, and every state written as a word
- [ ] An e2e spec covering: scan a `package.json` (all ticked), untick one, tick a "replaces" row, add, check My stack, Undo, check the Stack is restored. Plus a `yarn.lock` case where only vulnerable and Unconfirmed start ticked
- [ ] Screenshots at desktop and 390px checked, with no sideways overflow
