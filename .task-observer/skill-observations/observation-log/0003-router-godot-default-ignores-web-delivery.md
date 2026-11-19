---
id: 3
title: "Router defaults new projects to Godot even when the delivery platform rules out a heavy web export"
status: open
type: open-source
skill: [router]
proposes_skill: []
target_file: []
siblings_checked: "none — no skill-families.md registry exists; router is the single dispatcher"
area: "§7 Unknown-engine & no-skill fallback, step 3"
date: 2026-11-19
session_context: "New mobile web mini-game opened from an Instagram link, no engine preference"
parked_until:
resolved:
resolution:
reference:
commands_verified: none
next_actor:
---

**Issue:** For a new project with no engine preference, router §7 says default to Godot. The project was a tiny game opened from a social-app link on phones, where load size and in-app WebView startup dominate. A Godot web export (tens of MB, WASM, threads/COOP headers) is wrong there; a plain Canvas build (~30 KB) or a light web engine fits. The agent had to override the router by its own judgement.

**Suggested improvement:** In §7 step 3, make the default conditional on the delivery platform from the request: browser/mobile-web/in-app-link/playable-ad → a web path (plain Canvas or Phaser/PixiJS) with the discipline skills; desktop/console/native mobile → Godot. State the payload budget as the deciding check.

**Principle:** A default tool choice must yield to the delivery constraint the user already stated.
