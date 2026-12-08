import type { Search, StoredJob } from './types.ts'

export interface Task {
  search: Search
  keywords: string
  page: number
}

/**
 * Orders the search requests. Each region's own list runs page 1 of every
 * query (best query first) before any page 2. Regions take turns in
 * proportion to their share (smooth weighted round-robin), so a run cut short
 * by the time limit has spent its time the way the shares say.
 */
export function searchPlan(searches: Search[], maxPages: number): Task[] {
  const queues = searches
    .filter((s) => s.share > 0)
    .map((search) => {
      const tasks: Task[] = []
      for (let page = 0; page < maxPages; page++) for (const keywords of search.keywords) tasks.push({ search, keywords, page })
      return { share: search.share, credit: 0, tasks }
    })
  const out: Task[] = []
  for (;;) {
    const live = queues.filter((q) => q.tasks.length)
    if (!live.length) return out
    const total = live.reduce((sum, q) => sum + q.share, 0)
    for (const q of live) q.credit += q.share
    const next = live.reduce((a, b) => (b.credit > a.credit ? b : a))
    next.credit -= total
    out.push(next.tasks.shift()!)
  }
}

/** Splits n slots by share with the largest-remainder method. */
export function quotas(shares: Map<string, number>, n: number): Map<string, number> {
  const total = [...shares.values()].reduce((a, b) => a + b, 0)
  const out = new Map<string, number>()
  if (!total) return out
  const parts = [...shares].map(([k, s]) => ({ k, exact: (n * s) / total }))
  for (const p of parts) out.set(p.k, Math.floor(p.exact))
  let left = n - [...out.values()].reduce((a, b) => a + b, 0)
  for (const p of [...parts].sort((a, b) => (b.exact % 1) - (a.exact % 1))) {
    if (left-- <= 0) break
    out.set(p.k, out.get(p.k)! + 1)
  }
  return out
}

/**
 * Picks up to max jobs: each region first gets its quota of its best jobs,
 * then free slots go to the best remaining jobs of any active region.
 */
export function pickJobs(jobs: StoredJob[], shares: Map<string, number>, max: number): StoredJob[] {
  const sorted = jobs.filter((j) => (shares.get(j.region) ?? 0) > 0).sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
  const quota = quotas(shares, max)
  const picked = new Set<StoredJob>()
  for (const job of sorted) {
    const q = quota.get(job.region) ?? 0
    if (q > 0) {
      picked.add(job)
      quota.set(job.region, q - 1)
    }
  }
  for (const job of sorted) {
    if (picked.size >= max) break
    picked.add(job)
  }
  return sorted.filter((j) => picked.has(j))
}
