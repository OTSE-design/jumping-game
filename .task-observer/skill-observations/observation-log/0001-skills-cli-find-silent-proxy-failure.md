---
id: 1
title: "skills CLI find returns 'No skills found' when its registry host is unreachable behind a proxy"
status: open
type: open-source
skill: [find-skills]
proposes_skill: []
target_file: []
siblings_checked: "none — no skill-families.md registry exists; find-skills has no installed siblings"
area: "Step 3: Search for Skills"
date: 2026-11-19
session_context: "Installing and searching agent skills for a mobile web game in a proxied cloud container"
parked_until:
resolved:
resolution:
reference:
commands_verified: "run — npx skills find react → 'No skills found' while curl https://skills.sh/api/search?q=playwright returned JSON results in the same container"
next_actor:
---

**Issue:** In a sandbox whose outbound traffic must go through an HTTPS proxy, `npx skills find <query>` printed "No skills found" for every query (even "react"). First the registry host was blocked (curl got 403 from the proxy); after the host was allowed, curl to the search API returned results, but the CLI still printed "No skills found" — the Node CLI apparently ignores HTTPS_PROXY and swallows the network error. The empty result looked like a real answer.

**Suggested improvement:** In find-skills Step 3, add: if `npx skills find` returns no results for a common query, treat it as a broken instrument, not an empty ecosystem — query the search API directly (`curl "https://skills.sh/api/search?q=<query>"`, JSON with source, skillId, installs) and check network/proxy access before concluding no skill exists. Also in "When No Skills Are Found": confirm with a control query ("react") first.

**Principle:** An empty search result is a claim about the search tool until a control query proves the tool works.
