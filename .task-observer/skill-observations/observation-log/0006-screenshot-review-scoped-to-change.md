---
id: 6
title: "Screenshot verification reviewed only the feature under change; obvious first-glance defects (off-centre title, column layout, decor stars mistaken for collectibles) went unreported"
status: open
type: open-source
skill: [game-feel, level-design]
proposes_skill: []
target_file: []
siblings_checked: "no skill-families.md registry; game-feel (step 7 verify by eye) and level-design (Check it §4 playtest by proxy) both own the verification step — both added; platformer/game-ui-ux assumed not owners of verification"
area: "verification by eye / playtest by proxy"
date: 2026-12-17
session_context: "jumping-game: adding juice (fx) then level/feel fixes; owner played and found issues visible in the first seconds"
parked_until:
resolved:
resolution:
reference:
commands_verified: none
---

**Issue:** Over several turns the agent captured and looked at many gameplay and menu screenshots, but each look checked only the change being made (did the particle burst render, did the code card show). The same images showed a left-aligned title on the start screen, platforms in a single zig-zag column, and pale yellow background stars indistinguishable from collectible stars (players read them as unreachable pickups). The owner found all three within seconds of playing and was rightly frustrated that the agent "had seen" them. Automated bots proving levels passable reinforced a false sense of done: passable is not the same as legible.

**Suggested improvement:** game-feel step 7 and level-design "Check it": before declaring done, run a separate first-impression pass over the rendered screens that is NOT scoped to the change — menu, first 5 seconds of each level, a fail and a win — with a short fixed checklist (alignment/centering, does every collectible-looking thing look reachable, does decoration resemble interactive objects, layout variety, text overflow). Prefer an unanchored reviewer (a fresh subagent given the screens, not the change list). State that bot reachability checks do not cover legibility.

**Principle:** A screenshot looked at to confirm one change is not a review of the screen. Verification by eye needs its own unscoped first-impression pass, ideally by a reviewer who does not know what changed, because the author's eye only goes where the change is.
