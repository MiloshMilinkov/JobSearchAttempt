# Plan: JobSearch.exe with a settings UI

**Goal:** double-click `JobSearch.exe` → a window where the user picks the job tracks, seniority, regions and each region's share of the results, starts the search, watches progress live and can stop it at any time (stopping still writes the result file).

## Decisions

- **Shell:** Node single executable application (SEA): the existing TypeScript search code, bundled with esbuild into one script and injected into a copy of `node.exe` with `postject`. No Rust/Electron rewrite.
- **Window:** the exe starts a local server on `127.0.0.1` and opens it in a Microsoft Edge app window (`msedge --app=…`: no tabs or address bar). Falls back to the default browser if Edge is missing. The exe's PE subsystem is patched to GUI, so no console window appears.
- **Lifetime:** the app exits ~15 s after the window closes (the page's event stream disconnects). A running search is stopped and its file written first.
- **Security:** server binds to 127.0.0.1 only, checks the `Host` header, and every API call needs a random per-launch token. A second launch reuses the running instance instead of starting another one that would write the same `data/jobs.json`.
- **Files:** `JobSearch.exe` lives in the project root, so results keep going to `JobSearchResult/` and state to `data/`. `config.json` next to the exe overrides the embedded copy. UI choices are saved in `data/settings.json`.

## Settings the UI offers

- **Job tracks** (checkboxes): a fixed set of job types from `config.json`, plus free-text extra keywords. (Replaced by free job-title and skill pickers in [the generic-app plan](2026-12-08-generic-app.md).)
- **Seniority:** junior / mid / senior (default mid). Drives LinkedIn's experience filter, title exclusions and the seniority label check; a title that names a chosen level ("Medior") overrides LinkedIn's label.
- **Regions:** a fixed list from `config.json`. Each has on/off, on-site / hybrid / remote, and a **share** (%). The share sets both how much of the search time a region gets (weighted round-robin) and its quota of the result list; unused quota goes to the best jobs from other regions.
- **Limits:** posted within (24 h / week / month), max results, time limit, minimum score, max years of experience asked for, accepted languages.

## Steps

1. Split `main.ts` into `engine.ts` (`runSearch(config, {signal, onEvent})`) and a thin CLI. `Client` sleeps are abortable and report blocks as events.
2. `settings.ts`: defaults, load/save, validation, `toRunConfig(base, settings)`.
3. `plan.ts`: weighted search order and `pickJobs` with region quotas.
4. `app.ts` + `ui/index.html`: server, SSE events, start/stop/open-folder, the window launcher, single-instance check.
5. `scripts/build-exe.mjs`: esbuild → SEA blob → postject → GUI subsystem → `JobSearch.exe`.
6. Unit tests for settings mapping, weighted plan and quotas; manual run of the exe.

## Review

- `code-review` at medium (local server and file handling) found 7 issues, all fixed: the app could quit at once when Edge handed its window to an Edge already running with the same profile, so the app now quits only when no page has been connected for 20 s; it also kept running forever if the window never connected; Open file / Show in folder misbehaved after a run that wrote no file; the max-years field was silently ignored with Senior (now disabled with a hint); a corrupt `data/jobs.json` left the run timer armed; `CLAUDE.md` was out of date.
- Pending jobs saved under the first version's region labels were never listed again: fixed by mapping old labels to new ones (later replaced by a one-time migration of the local data, see the generic-app plan).
- An earlier `code-review` at low on the first CLI version found 2 issues (re-posted jobs could be listed twice; an empty job description skipped the checks), both fixed.
- Result: 25 unit tests pass, `tsc --noEmit` clean. Checked by hand: the built exe serves the UI, refuses API calls without the token, starts a run from the UI with live progress, and Stop ends it in about 0.3 s and saves. Not checked by hand: the Edge window opening on double-click and the app quitting when it closes.
