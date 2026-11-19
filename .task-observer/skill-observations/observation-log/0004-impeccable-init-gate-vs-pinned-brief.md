---
id: 4
title: "A user-supplied visual reference plus pinned font should satisfy impeccable's init gate for a restyle"
status: open
type: open-source
skill: [impeccable]
proposes_skill: []
target_file: []
siblings_checked: "none — no skill-families.md registry exists; impeccable has no installed siblings"
area: "Setup / Routing — BUILD_INIT_REQUIRED for a replacement visual world"
date: 2026-11-19
session_context: "Restyling a mobile web game from the user's reference images (character, palette, 'tight Helvetica')"
parked_until:
resolved:
resolution:
reference:
commands_verified: "run — impeccable context printed BUILD_INIT_REQUIRED and NO_PRODUCT_MD for this project; impeccable detect flagged two CSS clip-path star polygons as organic-clip-path"
next_actor:
---

**Issue:** The user sent reference images, named the character and the font, and asked to restyle the game. impeccable's context output requires an init interview (PRODUCT.md) before any replacement visual world. Running a product interview would re-ask what the brief already pinned, so the agent skipped init, wrote a short DESIGN.md from the references, and built. Separately, the detector flagged clean geometric star polygons (part of the referenced world) as "organic-clip-path" warnings.

**Suggested improvement:** In Routing, state that a pinned visual brief (reference images + named font/palette) fulfils the visual-direction part of new-work; init asks only for the product facts still missing, or is skipped when none block the build, and DESIGN.md is written from the references. In the detector, exempt regular star or starburst polygons (alternating radii) from organic-clip-path.

**Principle:** A gate that exists to gather direction should open when the user has already supplied that direction.
