---
id: 2
title: "A user-supplied skills repo link means install the skills, not just read them"
status: open
type: open-source
skill: [find-skills]
proposes_skill: []
target_file: []
siblings_checked: "none — no skill-families.md registry exists; find-skills has no installed siblings"
area: "Step 6: Offer to Install"
date: 2026-11-19
session_context: "Building a mobile web game; user said 'use this' with a link to a skills collection repo"
parked_until:
resolved:
resolution:
reference:
commands_verified: none
next_actor:
---

**Issue:** The user wrote "use this: <github skills collection URL>". The agent only fetched and summarised a few SKILL.md pages through a web-fetch subagent. The user then asked "did you take the needed skills from the link?" and pasted `npx skills add <repo>` — they expected the skills installed so they load as real skills for the session and future sessions.

**Suggested improvement:** In find-skills, add a case: when the user points at a skills repository and says to use it, install it (`npx skills add <owner/repo> --skill '*' --agent <current agent> -y`, project scope, with `-l` first to list) and then load the relevant skills, rather than reading pages ad hoc. Say which were installed.

**Principle:** "Use this skills repo" is a request to install and load, not to paraphrase.
