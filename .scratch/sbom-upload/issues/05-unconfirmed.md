# 05: Unconfirmed

**What to build:** A Scan stops treating a Threat with unknown affected versions as "not affected". When a dependency matches a Threat's ecosystem and package but its version can't be checked, that Threat is **Unconfirmed** (see `GLOSSARY.md`) and shown in its own section after the findings, with the Threat's fixed text as published and no fix command. See [spec](../spec.md), "Unconfirmed rule" and "Text summary".

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] Finding when any recognised clause of the affected text covers the version, even if other clauses are unreadable
- [ ] Unconfirmed when the affected text is missing, or some clause is unreadable and no recognised clause covers the version
- [ ] Not affected when every clause is recognised and none covers the version
- [ ] The shared Scan's result carries `unconfirmed`: each dependency, its file and its Unconfirmed Threats in Risk order; capped at 50 separately from findings, with the total count
- [ ] The text summary gives one line, "N Unconfirmed: affected versions unknown", after findings
- [ ] The web Scan view shows an Unconfirmed section after the findings, each Threat with its fixed text and no command
- [ ] The Page tool returns `unconfirmed` with the user's context on each Threat (one parity case)
- [ ] Tested at the shared core Scan; the web e2e Scan test checks the Unconfirmed section
