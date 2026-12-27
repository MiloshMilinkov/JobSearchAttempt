import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { writeFileSafely } from './files.ts'
import type { Store, StoredJob } from './types.ts'

export function loadStore(path: string): Store {
  if (!existsSync(path)) return { version: 1, jobs: {} }
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as Store
  } catch (cause) {
    throw new Error(`The job history file is damaged: ${path}. Rename or delete it to start with an empty history.`, { cause })
  }
}

export function saveStore(path: string, store: Store): void {
  writeFileSafely(path, JSON.stringify(store, null, 1) + '\n')
}

const JOB_ID = /linkedin\.com\/(?:comm\/)?jobs\/view\/(?:[^/\s)?]*-)?(\d{6,})|currentJobId=(\d{6,})|^\s*(\d{6,})\s*$/

/** Job ids from a text with one LinkedIn job link or id per line (# starts a comment). */
export function parseAppliedList(text: string): string[] {
  const ids: string[] = []
  for (const line of text.split(/\r?\n/)) {
    const m = line.replace(/#.*/, '').match(JOB_ID)
    const id = m?.[1] ?? m?.[2] ?? m?.[3]
    if (id) ids.push(id)
  }
  return ids
}

/** Job ids on lines ticked "- [x]" in a result file. */
export function parseCheckedIds(markdown: string): string[] {
  const ids: string[] = []
  for (const line of markdown.split(/\r?\n/)) {
    if (!/^\s*[-*] \[[xX]\]/.test(line)) continue
    const m = line.match(JOB_ID)
    if (m?.[1]) ids.push(m[1])
  }
  return ids
}

/** Everything the user marked as applied: data/applied.txt plus ticked boxes in result files. */
export function loadApplied(appliedFile: string, resultsDir: string): Set<string> {
  const ids = new Set<string>()
  if (existsSync(appliedFile)) for (const id of parseAppliedList(readFileSync(appliedFile, 'utf8'))) ids.add(id)
  if (existsSync(resultsDir))
    for (const f of readdirSync(resultsDir).filter((f) => f.endsWith('.md')))
      for (const id of parseCheckedIds(readFileSync(join(resultsDir, f), 'utf8'))) ids.add(id)
  return ids
}

/** Same role re-posted under a new id: same company and title. */
export const dedupeKey = (job: { company: string; title: string }) =>
  `${job.company}|${job.title}`.toLowerCase().replace(/[^\p{L}\p{N}|#+.]+/gu, ' ').trim()

/** Drops pending jobs that waited longer than maxDays without being listed. */
export function expirePending(store: Store, today: string, maxDays: number): void {
  const cutoff = Date.parse(today) - maxDays * 86400_000
  for (const [id, job] of Object.entries(store.jobs))
    if (job.status === 'pending' && Date.parse(job.firstSeen) < cutoff) delete store.jobs[id]
}

export const isPending = (j: StoredJob) => j.status === 'pending'
