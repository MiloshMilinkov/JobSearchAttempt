import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Client, detailUrl, PAGE_SIZE, searchUrl } from './linkedin.ts'
import { parseJobDetail, parseSearchCards } from './parse.ts'
import { pickJobs, searchPlan } from './plan.ts'
import { renderReport } from './report.ts'
import { evaluate, looksPromising, titleExclusion } from './score.ts'
import { dedupeKey, expirePending, isPending, loadApplied, loadStore, saveStore } from './store.ts'
import type { JobCard, RunConfig, Search, StoredJob } from './types.ts'

export interface Paths {
  resultsDir: string
  storeFile: string
  appliedFile: string
}

export interface RunStats {
  startedAt: number
  deadline: number
  /** Set once the run is over. */
  finishedAt?: number
  tasksDone: number
  tasksTotal: number
  /** Less likely jobs put off until every search is done. */
  toRead: number
  requests: number
  blocked: number
  paceSeconds: number
  jobsRead: number
  matches: number
  rejected: number
  skippedByTitle: number
  current: string
}

export interface RunSummary extends RunStats {
  reason: string
  fileName: string
  filePath: string
  listed: StoredJob[]
  /** Good matches kept for the next run (over the limit, or from regions turned off). */
  waiting: number
}

export type RunEvent =
  | { type: 'log'; level: 'info' | 'warn' | 'error'; text: string }
  | { type: 'job'; job: StoredJob }
  | { type: 'progress'; stats: RunStats }
  | { type: 'done'; summary: RunSummary }

export interface RunOptions {
  /** Abort to stop early; the result file is still written. */
  signal?: AbortSignal
  onEvent?: (event: RunEvent) => void
  /** Forget earlier rejections so those jobs are scored again. */
  recheck?: boolean
  today?: string
}

/** Runs one search: finds new Easy Apply jobs, scores them and writes a dated result file. */
export async function runSearch(config: RunConfig, paths: Paths, opts: RunOptions = {}): Promise<RunSummary> {
  const emit = opts.onEvent ?? (() => {})
  const log = (text: string, level: 'info' | 'warn' | 'error' = 'info') => emit({ type: 'log', level, text })
  const today = opts.today ?? new Date().toLocaleDateString('sv-SE') // YYYY-MM-DD, local time

  // Read state first: if a file is corrupt, the run fails before any timer is set.
  const store = loadStore(paths.storeFile)
  if (opts.recheck) for (const [id, job] of Object.entries(store.jobs)) if (job.status === 'rejected') delete store.jobs[id]
  expirePending(store, today, config.pendingExpiryDays)
  const applied = loadApplied(paths.appliedFile, paths.resultsDir)

  // One controller for both ways a run ends early: the time limit and the user's Stop.
  const stop = new AbortController()
  let reason = 'all searches done'
  const end = (why: string) => {
    if (stop.signal.aborted) return
    reason = why
    stop.abort()
  }
  const startedAt = Date.now()
  const deadline = startedAt + config.maxMinutes * 60_000
  const timer = setTimeout(() => end(`time limit of ${config.maxMinutes} min reached`), deadline - startedAt)
  const onUserStop = () => end('stopped by you')
  if (opts.signal?.aborted) onUserStop()
  opts.signal?.addEventListener('abort', onUserStop)

  const client = new Client(config.requestDelayMs, { signal: stop.signal, onBlocked: (m) => log(m, 'warn') })
  const knownKeys = new Set(
    Object.values(store.jobs)
      .filter((j) => j.status === 'listed' || j.status === 'pending' || applied.has(j.id))
      .map(dedupeKey),
  )

  const plan = searchPlan(config.searches, config.maxPagesPerSearch)
  const stats: RunStats = {
    startedAt,
    deadline,
    tasksDone: 0,
    tasksTotal: plan.length,
    toRead: 0,
    requests: 0,
    blocked: 0,
    paceSeconds: config.requestDelayMs / 1000,
    jobsRead: 0,
    matches: 0,
    rejected: 0,
    skippedByTitle: 0,
    current: 'Starting',
  }
  const progress = (current?: string) => {
    if (current) stats.current = current
    Object.assign(stats, { requests: client.requests, blocked: client.blocked, paceSeconds: client.delayMs / 1000 })
    emit({ type: 'progress', stats: { ...stats } })
  }

  const assess = async (card: JobCard, search: Search) => {
    progress(`Reading “${card.title}” at ${card.company}`)
    const html = await client.get(detailUrl(card.id))
    const detail = html ? parseJobDetail(html) : undefined
    if (!detail?.description) return // unreadable or stopped: try again next run
    stats.jobsRead++
    const result = evaluate(card, detail, search, config)
    const job: StoredJob = {
      ...card,
      region: search.region,
      firstSeen: today,
      status: result.reject ? 'rejected' : 'pending',
      reason: result.reject,
      score: result.score,
      matched: result.matched,
      flags: result.flags,
    }
    store.jobs[card.id] = job
    if (result.reject) stats.rejected++
    else stats.matches++
    emit({ type: 'job', job })
    if (stats.jobsRead % 10 === 0) saveStore(paths.storeFile, store)
  }

  log(`Searching ${config.searches.map((s) => `${s.region} ${s.share}%`).join(', ')} for up to ${config.maxMinutes} min.`)
  progress()
  const exhausted = new Set<string>()
  // Requests are the bottleneck, so jobs whose title promises little wait until every search is done.
  const later: { card: JobCard; search: Search }[] = []
  const mayRead = () => !stop.signal.aborted && stats.jobsRead < config.maxDetailFetches
  try {
    for (const task of plan) {
      if (stop.signal.aborted) break
      const key = `${task.search.region}|${task.keywords}`
      if (exhausted.has(key)) {
        stats.tasksDone++
        continue
      }
      progress(`${task.search.region}: “${task.keywords}”, page ${task.page + 1}`)
      const html = await client.get(
        searchUrl({
          keywords: task.keywords,
          location: task.search.location,
          workplaces: task.search.workplaces,
          postedWithinDays: config.postedWithinDays,
          experienceLevels: config.experienceLevels,
          start: task.page * PAGE_SIZE,
        }),
      )
      if (stop.signal.aborted) break
      stats.tasksDone++
      const cards = html ? parseSearchCards(html) : []
      if (cards.length < PAGE_SIZE) exhausted.add(key)
      const fresh: JobCard[] = []
      for (const card of cards) {
        if (store.jobs[card.id] || applied.has(card.id) || knownKeys.has(dedupeKey(card))) continue
        knownKeys.add(dedupeKey(card))
        const excluded = titleExclusion(card.title, config)
        if (!excluded) {
          if (looksPromising(card.title, config)) fresh.push(card)
          else later.push({ card, search: task.search })
        } else {
          store.jobs[card.id] = { ...card, region: task.search.region, firstSeen: today, status: 'rejected', reason: excluded }
          stats.skippedByTitle++
        }
      }
      const putOff = later.length - stats.toRead
      stats.toRead = later.length
      log(
        `${task.search.region} · “${task.keywords}” · page ${task.page + 1}: ${cards.length} jobs, ${fresh.length} worth reading` +
          (putOff ? `, ${putOff} less likely (read last)` : ''),
      )
      for (const card of fresh) {
        if (!mayRead()) break
        await assess(card, task.search)
      }
    }
    if (later.length && mayRead()) log(`All searches done. Reading the ${later.length} less likely jobs.`)
    for (const { card, search } of later) {
      if (!mayRead()) break
      await assess(card, search)
      stats.toRead--
    }
  } catch (err) {
    reason = `error: ${(err as Error).message}`
    log(reason, 'error')
  } finally {
    clearTimeout(timer)
    opts.signal?.removeEventListener('abort', onUserStop)
  }

  // Write the best pending jobs (also ones left from earlier runs), respecting each region's share.
  const shares = new Map(config.searches.map((s) => [s.region, s.share]))
  const pending = Object.values(store.jobs).filter((j) => isPending(j) && !applied.has(j.id))
  const listed = pickJobs(pending, shares, config.maxResults)
  // No file for an empty run: it would only clutter the folder.
  let filePath = ''
  let fileName = ''
  if (listed.length) {
    mkdirSync(paths.resultsDir, { recursive: true })
    filePath = join(paths.resultsDir, `${today}.md`)
    for (let n = 2; existsSync(filePath); n++) filePath = join(paths.resultsDir, `${today}-${n}.md`)
    fileName = filePath.slice(paths.resultsDir.length + 1)
    for (const job of listed) Object.assign(job, { status: 'listed', listedIn: fileName })
    writeFileSync(filePath, renderReport(today, listed, config.searches.map((s) => s.region), applied.size))
  }
  saveStore(paths.storeFile, store)

  stats.finishedAt = Date.now()
  progress('Done')
  const summary: RunSummary = {
    ...stats,
    reason,
    fileName,
    filePath,
    listed,
    waiting: Object.values(store.jobs).filter(isPending).length,
  }
  log(`Stopped: ${reason}. ${listed.length ? `${listed.length} ${listed.length === 1 ? 'job' : 'jobs'} written to JobSearchResult/${fileName}.` : 'No new matching jobs, so no file was written.'}`)
  emit({ type: 'done', summary })
  return summary
}
