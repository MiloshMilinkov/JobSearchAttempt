# Presets and first-run intro

Goal: a new user starts with empty choices in sections 1–3, can fill them with one click from a preset, and sees a short explanation of how the app works on first launch.

- `config.json` `presets`: 15 neutral presets (programmer, .NET, Java, Python, frontend, full stack JS, mobile, QA, DevOps, data engineering, data/BI analyst, AI/ML, security, IT support, product/project). Each sets titles, skills, optional bonus, skip words and avoid, using catalog labels only.
- UI: preset buttons at the top of section 1. Applying one replaces sections 1–3 (asks first if anything is already chosen). Levels, locations and limits stay as they are.
- First-run dialog: what the app does, why it is slow (LinkedIn rate limits), stop/time limit, where results go, privacy, how to start. Closing it stores `introSeen` in `data/ui.json`; "How it works" in the header reopens it.
- Defaults for sections 1–3 stay empty; a user's own choices live only in their `data/settings.json`.

## Review

- Browser check on a fresh copy of the exe in an empty folder: no chips on first launch, intro shown and remembered after "Got it", QA and DevOps presets fill sections 1–3 and autosave, levels and locations untouched, no horizontal overflow. The dialog was clipped in a narrow window; fixed with a viewport-based width.
- code-review (low): no findings.
- New test: every preset uses catalog labels, has a unique id and survives normalizing. 32 tests pass, typecheck clean. Exe rebuilt.
