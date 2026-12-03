# 08: Version comparison per ecosystem, test-first

**What to build:** A Scan orders versions correctly for the ecosystems whose rules the generic comparison gets wrong, so a finding is neither missed nor invented because of a version's spelling. Driven by failing cases only: no up-front rewrite. See [spec](../spec.md), "Testing Decisions".

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Failing cases are written first from real versions: PEP 440 post-releases and dev releases, Maven qualifiers (such as `-SP1`, `.Final`, `-RC1`), Go pseudo-versions, Ruby `.pre` and `.rc` releases
- [ ] Each case is fixed, and the comparison takes the ecosystem only if a case needs it
- [ ] The shared affected grammar and its existing tests are unchanged
- [ ] Every existing version and Scan test still passes
