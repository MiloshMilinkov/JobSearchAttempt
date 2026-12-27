import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, test } from 'node:test'
import { runSearch, type Paths, type RunEvent } from '../src/engine.ts'
import { loadStore } from '../src/store.ts'
import { runConfig } from './helpers.ts'

const realFetch = globalThis.fetch
let dir: string
let paths: Paths
/** Job ids whose page was opened, in order. */
let read: string[]

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'jobsearch-'))
  paths = { resultsDir: join(dir, 'results'), storeFile: join(dir, 'jobs.json'), appliedFile: join(dir, 'applied.txt') }
  read = []
})
afterEach(() => {
  globalThis.fetch = realFetch
  rmSync(dir, { recursive: true, force: true })
})

/** Serves made-up jobs: one search page with these titles, and the same good description for each job. */
function serve(titles: string[]) {
  const cards = titles.map(
    (title, i) =>
      `<div data-entity-urn="urn:li:jobPosting:${111111111 + i}"><h3 class="base-search-card__title">${title}</h3>` +
      `<h4 class="base-search-card__subtitle">Company ${i}</h4><span class="job-search-card__location">Berlin</span></div>`,
  )
  globalThis.fetch = async (url) => {
    if (String(url).includes('seeMoreJobPostings')) return new Response(cards.join(''))
    read.push(String(url).split('/').pop()!)
    return new Response('<div class="show-more-less-html__markup">You will work with the team on C#, .NET and SQL Server for our clients.</div>')
  }
}

const config = () => ({
  ...runConfig({ titles: ['.NET Developer'], locations: [{ name: 'Berlin, Germany', enabled: true, share: 100, workplaces: ['remote'], flagResidency: false }] }),
  requestDelayMs: 0,
})

test('runSearch reads promising titles first and the rest last', async () => {
  serve(['Data Wizard', 'Développeur .NET', '.NET Developer', 'Java Developer', 'Senior .NET Developer'])
  const events: RunEvent[] = []
  const summary = await runSearch(config(), paths, { today: '2026-12-28', onEvent: (e) => events.push(e) })

  assert.deepEqual(read, ['111111113', '111111111', '111111112'])
  assert.equal(summary.skippedByTitle, 2)
  assert.equal(summary.toRead, 0)
  assert.equal(summary.reason, 'all searches done')
  assert.ok(summary.finishedAt! >= summary.startedAt)
  assert.equal(events.at(-1)?.type, 'done')
})

test('runSearch lists each job once across runs', async () => {
  serve(['.NET Developer'])
  const first = await runSearch(config(), paths, { today: '2026-12-28' })
  assert.equal(first.fileName, '2026-12-28.md')
  assert.match(readFileSync(first.filePath, 'utf8'), /1 new job \(/)
  assert.equal(loadStore(paths.storeFile).jobs['111111111']?.status, 'listed')

  const second = await runSearch(config(), paths, { today: '2026-12-28' })
  assert.deepEqual([second.listed.length, second.fileName, read.length], [0, '', 1])
})

test('a stopped run still writes what it found', async () => {
  serve(['.NET Developer', '.NET Engineer', '.NET Programmer'])
  const stop = new AbortController()
  const summary = await runSearch(config(), paths, { signal: stop.signal, onEvent: (e) => e.type === 'job' && stop.abort() })
  assert.equal(summary.reason, 'stopped by you')
  assert.equal(summary.listed.length, 1)
  assert.ok(existsSync(summary.filePath))
})

test('a damaged history file stops the run, says what to do and is left alone', async () => {
  writeFileSync(paths.storeFile, '{"version":1,"jobs":{')
  await assert.rejects(runSearch(config(), paths), /history file is damaged.*Rename or delete it/)
  assert.equal(readFileSync(paths.storeFile, 'utf8'), '{"version":1,"jobs":{')
})
