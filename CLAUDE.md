# CLAUDE.md — JobSearchAttempt

Windows app that collects LinkedIn Easy Apply jobs matching the user's own choices (job titles, skills, locations) into `JobSearchResult/YYYY-MM-DD.md`. Desktop app (`JobSearch.exe`, published on GitHub Releases for non-programmers) plus a CLI. Proprietary: free for personal use, no copying, modifying or redistributing (see LICENSE).

**No personal data in the repo.** Anyone's profile lives only in their gitignored `data/settings.json`; `config.json` and code stay neutral. Never add a person's titles, skills or locations to defaults, code, tests or docs.

## Commands

```bash
npm install
npm run app                 # desktop app from source: local server + Edge app window
npm run build:exe           # build JobSearch.exe in the project root (esbuild → Node SEA → postject → GUI subsystem)
npm run search              # CLI run with the settings last saved by the app (data/settings.json) or config defaults
npm run search -- --minutes 10 | --quick | --recheck
npm test                    # node --test "tests/**/*.test.ts"
npm run typecheck           # tsc --noEmit
```

No linter. CI: `.github/workflows/ci.yml` calls the shared `node-ci.yml` (typecheck + test + gitleaks). Release: push a `v*` tag → `.github/workflows/release.yml` builds the exe on windows-latest and attaches it to a GitHub Release. Rebuild the exe after any change in `src/` or `config.json` (the exe embeds both; a `config.json` next to the exe overrides the embedded copy).

## Stack

Node 24, TypeScript run directly by Node's type stripping (no build step for dev). Runtime dependencies: `htmlparser2` with `domutils` and `domhandler` (only `src/parse.ts` uses them; Cheerio was dropped because no release works with the patched `domutils` 4). Dev: `esbuild`, `postject`, `typescript`. Because of type stripping: import local files with `.ts`, no enums, no parameter properties (`erasableSyntaxOnly`). The app entry must have no top-level await: esbuild bundles it to CommonJS for SEA.

## Layout

- `config.json` — neutral catalogs for the dropdowns (`jobTitles`, `skills` with optional match `pattern`, `skipWordSuggestions`, `locationSuggestions`), `levels` (junior/mid/senior → LinkedIn `f_E`, seniority labels, title words), score `weights`, `residencyPatterns`, empty `defaults`, pacing limits. Regexes are case-insensitive JSON strings (double the backslashes).
- `src/settings.ts` — `Settings` (titles, skills, bonus, skipTitleWords, avoid, levels, locations…): normalize/validate, `termPattern` (whole-word match; `Java` ≠ `JavaScript`, `.NET` matches `ASP.NET`), `titleKeyWords`, `toRunConfig(base, settings)` builds signals and searches from the choices.
- `src/engine.ts` — `runSearch(config, paths, {signal, onEvent})`: search → title filter → read job page → score → write file. Requests are the bottleneck: titles that fail `looksPromising` (`src/score.ts`) are read only after every search is done, never rejected for it. Abort = stop early and still write. Emits log/job/progress/done events.
- `src/plan.ts` — weighted round-robin search order by location share; `pickJobs` applies region quotas to the result list.
- `src/linkedin.ts` — guest endpoints, abortable throttled `Client` with 429 back-off. `src/parse.ts`, `src/score.ts`, `src/store.ts`, `src/report.ts` as named. `src/files.ts` — `writeFileSafely` (temp file + rename) for everything in `data/` that must survive a crash.
- `src/app.ts` — HTTP server on 127.0.0.1 (random port, Host check, per-launch token in `x-token` / `?t=`), SSE `/api/events`, single instance via `data/app.json`, Edge `--app` window with its own profile in `%LOCALAPPDATA%\JobSearch\edge-profile`. Quits 20 s after no page is connected. Errors go to `data/app.log`.
- `src/ui/index.html` — the whole UI (presets row, first-run intro dialog shown until `data/ui.json` says it was closed) (vanilla JS, no external resources; CSP allows only self + inline). `makeCombo` is the one pick-or-type control for all lists and locations. Every SSE (re)connection replays state, then the run's events, so the page clears its lists on open.
- `src/paths.ts` — app root = exe folder when packaged, else cwd. `src/main.ts` — CLI.
- `scripts/build-exe.mjs`, `tests/` (synthetic HTML only — never commit real scraped pages; `app.test.ts` starts the real server in a temp folder with `--no-window`, `engine.test.ts` fakes `fetch`), `docs/plans/`.

## Gotchas

- To try the UI without touching `data/` or LinkedIn, run `node --import <file that fakes fetch> src/app.ts --no-window` from a folder holding copies of `config.json` and `src/ui/index.html`; it prints the URL.
- LinkedIn guest search filters: `f_AL=true` Easy Apply, `f_WT` 1 on-site / 2 remote / 3 hybrid (comma list), `f_E` experience, `f_TPR=r<seconds>`. 10 cards per page. Easy Apply on a job page = `data-tracking-control-name="public_jobs_apply-link-onsite"`.
- It rate-limits hard (~2 requests/min sustained). `requestDelayMs` 6000; each 429 raises the pace ×1.5 up to 20 s and waits 20/40/60 s.
- `data/`, `JobSearchResult/`, `build/`, `JobSearch.exe` are gitignored (personal data / build output). Never commit them.
- Stored jobs keep the location *name* as their region; renaming a location orphans its pending jobs until they expire (21 days).
- `postject` warns "signature seems corrupted": expected, the copied node.exe's signature is invalidated.
