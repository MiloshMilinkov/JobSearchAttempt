# JobSearch

> **Free for personal use — not open source.**
> You may download the app and use it for your own job search. Copying, modifying, redistributing, offering it as a service, using it commercially, reusing any part of it (code, design, texts or branding) or using it to train AI models is not allowed without written permission. See [LICENSE](LICENSE).

A small Windows app that finds **LinkedIn Easy Apply** jobs that fit you. You pick job titles, your skills and the places you want to work; it searches LinkedIn, reads each job, scores it against your choices and writes the best ones to a checklist file. Every run lists only jobs you haven't seen before.

No LinkedIn login is needed, so your account is never touched.

## Download and run (no programming needed)

1. Open the **[Releases page](https://github.com/MiloshMilinkov/JobSearchAttempt/releases/latest)** and download **`JobSearch.exe`**.
2. Make a folder for it, for example `Documents\JobSearch`, and move the file there. Your results will be saved in that folder.
3. Double-click **`JobSearch.exe`**.
4. Windows may say **“Windows protected your PC”** because the app isn't signed by a paid certificate. Click **More info**, then **Run anyway**. This only happens the first time.
5. A window opens. That's the app.

You need Windows 10 or 11. The window uses Microsoft Edge, which is already part of Windows.

## Using it

Work down the left side of the window:

1. **Job titles to search for.** Click a preset (Programmer, .NET, QA, DevOps, Data, AI and more) to fill sections 1–3 in one go, or pick titles from the list or type your own. Each title is one LinkedIn search.
2. **What you bring.** Your skills (C#, React, SQL, Selenium…) and nice-to-have topics (an industry, AI tools…). Jobs that mention them score higher.
3. **What to leave out.** Words that skip a job by its title (e.g. *Manager*, *Java*), and topics that lower its score.
4. **Seniority:** junior, mid or senior.
5. **Locations.** Type a city, country or region as you would on LinkedIn (*Berlin, Germany*, *European Union*, *Worldwide*…). For each one choose on-site, hybrid or remote, and a **share**: how much of the search time and of the result list it gets. Tick *flag jobs that need local residency* for places where you would need a work permit.
6. **Limits:** how recent the jobs must be, how many to keep, how long to search, the minimum score and the languages you read.

Then press **Start search**. You see the progress, every good match as it is found, the jobs that were rejected and why, and an activity log. The taskbar shows how many matches there are so far, so you can do something else meanwhile. **Stop and save** ends early and still saves what was found. Your choices are remembered for next time. Closing the window closes the app.

### Your results

- Each run writes a new file in the `JobSearchResult` folder next to the app, for example `JobSearchResult\2026-12-08.md`. It opens in Notepad or any text editor, and each job has a link to LinkedIn.
- When you apply to a job, change its `- [ ]` to `- [x]`. The next run notes it.
- Applied somewhere else on LinkedIn? Put the job links, one per line, in `data\applied.txt` next to the app and they will be skipped.

### Good to know

- LinkedIn slows down tools that ask too often, so the app waits a few seconds between requests. Expect roughly 10 jobs read per 10 minutes. Longer time limits find more. To make the most of that, jobs whose title fits yours are read first, and the rest (or titles in a language you didn't pick) only when every search is done.
- Everything stays on your computer: your choices and history are in the `data` folder next to the app. The only thing sent out is the public job search requests to LinkedIn.
- To start fresh, close the app and delete the `data` folder.

## For developers

```bash
npm install
npm run app        # the app from source (local server + Edge app window)
npm run search     # one run from the command line with the saved choices (--minutes 10, --quick, --recheck)
npm test           # unit tests
npm run typecheck  # tsc --noEmit
npm run build:exe  # JobSearch.exe (Node single executable, ~95 MB because it carries Node)
```

Pushing a tag like `v1.0.0` builds the exe on GitHub and publishes it as a release (`.github/workflows/release.yml`).

How it works: it calls LinkedIn's public job search pages with the Easy Apply filter for every job title × location, skips titles with excluded words or another seniority level, opens the remaining jobs (the most promising titles first), checks Easy Apply, seniority, years of experience asked and language, and scores it from your choices. [`config.json`](config.json) holds only neutral lists (job titles, skills, locations) and scoring weights. The app is a local server on `127.0.0.1` shown in an Edge app window; it accepts requests only from this computer and only with a random token made at each launch.

## How it was built

Built with [Claude Code](https://claude.com/claude-code). The project rules and commands are in [CLAUDE.md](CLAUDE.md), the plans in [docs/plans](docs/plans/), and the general workflow in [claude-workflow](https://github.com/MiloshMilinkov/claude-workflow).

## License

Copyright © 2026 Miloš Milinkov. All rights reserved.

This project is proprietary and **not** open source. You may download and run it for your own, non-commercial job search; no other use, copying, modification or distribution is allowed. See [LICENSE](LICENSE) for the full terms. For permission requests, contact milos300399@gmail.com.

Security issues: see [SECURITY.md](SECURITY.md).
