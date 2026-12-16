---
id: 5
title: "UI markup was edited before impeccable loaded when UI work arrived inside a backend task"
status: open
type: open-source
skill: [impeccable]
proposes_skill: []
target_file: [CLAUDE.md]
siblings_checked: "no family registry in this workspace; impeccable has no sibling skills installed — checked, instance-specific to impeccable's activation"
area: "activation trigger — 'before any UI change' when UI edits are a sub-step of a larger non-UI task"
date: 2026-12-16
session_context: "Building a prize backend (Supabase) for a canvas web game; win screen markup, strings and prize.js were rewritten before impeccable was invoked; CSS came after"
parked_until:
resolved:
resolution:
reference:
commands_verified: none
---

**Issue:** The project instruction file says to load impeccable before changing UI. The task was framed as backend work (database, server functions, SMS sign-in), and the UI edits (new screen markup, prize flow DOM, copy) arrived mid-task as a consequence. The skill was loaded only when the stylesheet edit came up, after several UI files had already changed. Protection in play: written in the instruction file and loaded in context, no checkpoint.

**Suggested improvement:** In the instruction file, phrase the trigger by artefact rather than by task type ("before the first edit to index.html, css/, or any DOM-building js file"), or add a pre-edit hook that warns when those paths are edited and impeccable has not been loaded this session.

**Principle:** A "before changing X" rule keyed to the task's label misses X when it arrives as a side effect of a differently labelled task; key the trigger to the files touched, not to the request's category.
