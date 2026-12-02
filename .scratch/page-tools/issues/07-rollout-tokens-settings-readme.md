# 07: Rollout: origin-trial tokens, Settings line, README

**What to build:** Make Page tools reachable by real users and easy to find.

- **Origin-trial tokens:** a build-time public variable holds a comma-separated list of tokens (Chrome and Edge). The base layout emits one origin-trial meta tag per token, and none when the variable is unset, so forks stay clean. The deploy workflow sets it from a GitHub Actions repository variable.
- **Settings → Data:** one line saying this tab offers Page tools to the browser's AI agent, shown only when the document has `modelContext`.
- **README:** a section "Use watchdog from an agent" covering the MCP server and Page tools: what each sees (Page tools see Mine, the Inbox and Triage statuses; the server stays stateless), when to use which, the eight Page tools, and enabling `about:flags#enable-webmcp-testing` for local testing.

Getting the tokens and setting the repository variable is a human step, out of scope here; it's a candidate for `/wizard`. See the spec, "Web app" and "Out of Scope".

**Blocked by:** 04, 06

**Status:** ready-for-agent

- [x] A build with the variable unset has no origin-trial meta tag; a build with two tokens has two
- [x] The deploy workflow passes the repository variable to the build
- [x] E2E: the Settings line shows with the polyfill and is absent without it
- [x] README section added, using glossary terms (Page tool, Stack, Mine, Inbox, Triage status)
