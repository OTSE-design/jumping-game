---
id: 8
title: "Section splice by text marker duplicated half a shared doc when the end marker also occurred earlier"
status: open
type: open-source
skill: []
proposes_skill: []
target_file: [CLAUDE.md]
siblings_checked: "none — no skill family covers ad-hoc doc edits; target is the project instruction file"
area: "editing long markdown docs with scripted section replacement"
date: 2026-12-21
session_context: "updating the client-questions section of docs/CAMPAIGN.md (mirrored into a second repo)"
parked_until:
resolved:
resolution:
reference:
commands_verified: "run — grep -n '^## ' showed sections 54-94 duplicated after the splice; fixed by deleting the duplicate range"
---

**Issue:** A python splice `s[:s.index(START)] + new + s[s.index(END):]` used an END phrase that also appeared earlier in the file, so `index(END)` landed before START and the result duplicated ~60 lines (several sections). It was committed, merged and mirrored to the second repo, and only noticed three days later while reading the section for another task.

**Suggested improvement:** For scripted section replacement in docs: search END only after START (`s.index(END, a)`), assert each marker is unique or the end is after the start, and check the heading outline (`grep -n '^## '`) before committing.

**Principle:** A text-marker splice needs the end marker searched from the start marker onward, plus a structural check after the edit. An `index()` on a phrase that occurs twice fails silently.
