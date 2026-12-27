/*
 * JobSearchAttempt
 * Copyright (c) 2026 Miloš Milinkov. All rights reserved.
 * Proprietary. Free for personal use; copying, modification or distribution
 * without written permission is prohibited. See the LICENSE file.
 */
// Command-line run with the settings last saved by the app (or the defaults in config.json).
import { runSearch } from './engine.ts'
import { loadBaseConfig, PATHS, SETTINGS_FILE } from './paths.ts'
import { loadSettings, settingsProblem, toRunConfig } from './settings.ts'

const argv = process.argv.slice(2)
const base = loadBaseConfig()
const settings = loadSettings(SETTINGS_FILE, base)
const problem = settingsProblem(settings)
if (problem) {
  console.error(problem.text)
  process.exit(1)
}
const config = toRunConfig(base, settings)
if (argv.includes('--quick')) Object.assign(config, { maxPagesPerSearch: 1, maxMinutes: 5 })
const minutesArg = argv.indexOf('--minutes')
if (minutesArg >= 0) config.maxMinutes = Number(argv[minutesArg + 1]) || config.maxMinutes

const stop = new AbortController()
process.on('SIGINT', () => stop.abort())
process.on('SIGTERM', () => stop.abort())

const summary = await runSearch(config, PATHS, {
  signal: stop.signal,
  recheck: argv.includes('--recheck'),
  onEvent: (e) => {
    if (e.type === 'log') console.log(e.level === 'warn' ? `  (${e.text})` : e.text)
    if (e.type === 'job')
      console.log(`    ${e.job.status === 'rejected' ? '✗' : '✓'} ${e.job.title} @ ${e.job.company} (${e.job.reason ?? `score ${e.job.score}`})`)
  },
})
console.log(
  `${summary.requests} requests, ${summary.blocked} blocked; ${summary.jobsRead} job pages read; ` +
    `${summary.skippedByTitle} skipped by title; ${summary.waiting} good matches waiting for the next run.`,
)
