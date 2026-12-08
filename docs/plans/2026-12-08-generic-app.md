# Plan: anyone can download and use JobSearch

**Goal:** a person with no programming knowledge downloads `JobSearch.exe` from the GitHub Releases page, double-clicks it, picks job titles, skills and locations from dropdowns, and gets results. The repository holds no personal data: no owner's job profile, locations or results.

## Decisions

- **Everything profile-specific moves into the user's settings** (`data/settings.json`, gitignored): job titles to search, skills they have, bonus topics, words that skip a job title, topics that lower the score, locations with shares and workplace types. `config.json` keeps only neutral catalogs and engine limits.
- **Catalogs for dropdowns** in `config.json`: ~110 job titles in groups (software, backend/frontend by tech, mobile, data, AI, DevOps, QA, security, IT, product/design, enterprise platforms), ~90 skills and topics with match patterns (aliases like `mssql` for SQL Server), common title words to skip, and location suggestions. Anything can also be typed in.
- **Scoring from choices:** job title matches a chosen title (+35), each skill in the title (+10) and description (+8, capped), each bonus topic (+8, capped), each "lower the score" topic (−8). Title words to skip remove a job before its page is read. Terms are matched as whole words (`Java` does not match `JavaScript`; `.NET` matches `ASP.NET`).
- **Locations are free text** (anything LinkedIn accepts: "Berlin, Germany", "European Union", "Worldwide"), each with on/off, on-site/hybrid/remote, share, and "flag jobs that need local residency or a work permit".
- **Neutral defaults:** mid level, English, no titles or locations. The app explains what to add first.
- **The owner's current profile** is written into their local `data/settings.json`, and stored jobs are migrated to the new location names, once, by hand. Nothing personal goes into code.
- **Release:** `.github/workflows/release.yml` on a `v*` tag, on `windows-latest`: install, test, build the exe, attach it to a GitHub Release. The README gets a plain-language "Download and run" section, including the SmartScreen warning for unsigned apps.

## Out of scope (owner decides)

- Creating the GitHub repo, making it public, publishing a release.
- The LICENSE currently forbids running the software, so it must change before strangers may use it.

## Review

- Browser check of the rebuilt exe UI: picking a title from the dropdown, typing a skill and adding a location each add a chip or row, autosave, and disable the picked option; removing them undoes it. No horizontal overflow.
- code-review (medium) found 3 issues, all fixed:
  - Location row edits after the first autosave were lost, because save() replaced the settings object the rows still referenced. The UI now keeps its own object.
  - Short title keys missed glued "JS" titles ("VueJS"). They now match.
  - Filler words ("on", "of"…) were required title keys. They are now dropped.
- Added a test for both title-key fixes. 31 tests pass and typecheck is clean. Exe rebuilt.
