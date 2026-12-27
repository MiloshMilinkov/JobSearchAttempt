# UI, UX, performance and quality pass

Goal: make the app easier to fill in and follow, fix what a user would run into, and get more matches out of the few requests LinkedIn allows.

## What the audit found

Measured on a sandbox copy with faked LinkedIn answers, and on the totals of an existing job history (444 pages read).

- **Speed.** Startup (73 ms) and scoring (0.09 ms per job) are not worth touching. Requests are the bottleneck: jobs with a matching title were good 38% of the time, the others 12%, yet the others took 32% of the reads. 43% of all reads were rejected for their language, and about half of those titles already gave it away.
- **Bugs.** The end of a run never showed (the clock and bar froze at their last value); a dropped connection doubled every job in the lists; the empty-list hints were wiped at once; adding an item lost the keyboard focus; the results panel was taller than the window; a failed run showed only in the Activity tab; list and number limits were applied by the server but not shown; a change made right before closing was lost.

## Changes

- `src/engine.ts`, `src/score.ts`: `looksPromising` (title fits, language the user reads). Other jobs are put off until every search is done. They are not rejected, so nothing is lost when time allows. No change to the request pace.
- `src/files.ts`: settings and history are written to a temporary file and renamed, so a crash can't leave half a file. A damaged history says what to do and is left untouched.
- `src/settings.ts`: `settingsProblem` names the field to fix; `LIST_LIMITS` is shared with the page.
- `src/app.ts`: the state event comes before a run's events and carries the error of a failed run; opening a missing result file is an error.
- `src/ui/index.html`: both columns fill the window and scroll on their own; one pick-or-type control replaces dropdown + text box + Add; presets fold away once there are job titles; "Show me" jumps to what is missing; own confirm dialog; progress in the window title; connection-lost state; tabs and lists work with the keyboard and a screen reader; narrow layout; app icon.
- Tests for the engine, the LinkedIn client and the local server, which had none.

Left out: marking jobs as applied inside the app (now done by ticking the result file). It needs its own design for jobs marked during a run.

## Review

- Browser check with faked LinkedIn answers: desktop (light and dark) and 375 px, keyboard use of the picker, preset dialog, full and stopped runs, reconnect and reload mid-run, damaged history, app gone, edit saved right before closing. No console errors, no horizontal overflow. No real LinkedIn search was run.
- simplify: reuse, simplification and efficiency had no findings. Altitude, 2 fixed: number limits were in both the page and `settings.ts` (now `NUMBER_LIMITS`); the start event relied on a deferred call (now sent before the run starts).
- code-review (low): 1 finding fixed. A second Enter after picking from a filtered list added an unrelated item.
- 44 tests pass (32 before), typecheck clean. Exe rebuilt and started in an empty folder.
