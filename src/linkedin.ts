import { WORKPLACES, type Workplace } from './types.ts'

const BASE = 'https://www.linkedin.com/jobs-guest/jobs/api'
const HEADERS = {
  'user-agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
  'accept-language': 'en-US,en;q=0.9',
}
const WORKPLACE: Record<Workplace, string> = { onsite: '1', remote: '2', hybrid: '3' }
export const PAGE_SIZE = 10

export interface SearchParams {
  keywords: string
  location: string
  workplaces: Workplace[]
  postedWithinDays: number
  experienceLevels: string
  start: number
}

/** URL of one page of the public jobs search, limited to Easy Apply jobs. */
export function searchUrl(p: SearchParams): string {
  const q = new URLSearchParams({
    keywords: p.keywords,
    location: p.location,
    f_AL: 'true',
    f_TPR: `r${p.postedWithinDays * 86400}`,
    start: String(p.start),
  })
  if (p.experienceLevels) q.set('f_E', p.experienceLevels)
  // All three workplace types is the same as no filter.
  const types = WORKPLACES.filter((w) => p.workplaces.includes(w))
  if (types.length && types.length < WORKPLACES.length) q.set('f_WT', types.map((w) => WORKPLACE[w]).sort().join(','))
  return `${BASE}/seeMoreJobPostings/search?${q}`
}

export const detailUrl = (id: string) => `${BASE}/jobPosting/${id}`
export const jobUrl = (id: string) => `https://www.linkedin.com/jobs/view/${id}/`

/** Waits ms, or less if the signal aborts first. */
export const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal?.aborted) return resolve()
    const done = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', done)
      resolve()
    }
    const timer = setTimeout(done, ms)
    signal?.addEventListener('abort', done)
  })

export interface ClientOptions {
  signal?: AbortSignal
  /** Called with a readable message whenever a request is refused and the client waits. */
  onBlocked?: (message: string) => void
  maxDelayMs?: number
  backoffMs?: number[]
}

/**
 * Fetches pages one at a time with a pause between requests. LinkedIn answers
 * 429 when requests come too fast, so every 429 makes the pause longer (up to
 * maxDelayMs) and a run of successes shortens it again towards the base delay.
 */
export class Client {
  private last = 0
  private streak = 0
  requests = 0
  blocked = 0
  delayMs: number
  private readonly baseDelayMs: number
  private readonly maxDelayMs: number
  private readonly backoffMs: number[]
  private readonly signal?: AbortSignal
  private readonly onBlocked: (message: string) => void

  constructor(delayMs: number, opts: ClientOptions = {}) {
    this.delayMs = this.baseDelayMs = delayMs
    this.maxDelayMs = opts.maxDelayMs ?? 20_000
    this.backoffMs = opts.backoffMs ?? [20_000, 40_000, 60_000]
    this.signal = opts.signal
    this.onBlocked = opts.onBlocked ?? (() => {})
  }

  /** Returns the body, or undefined when the page is gone, keeps failing or the run was stopped. */
  async get(url: string): Promise<string | undefined> {
    for (let attempt = 0; ; attempt++) {
      const wait = this.last + this.delayMs * (1 + Math.random() * 0.3) - Date.now()
      if (wait > 0) await sleep(wait, this.signal)
      if (this.signal?.aborted) return undefined
      this.last = Date.now()
      this.requests++
      let status: number
      try {
        const res = await fetch(url, { headers: HEADERS, signal: this.signal })
        if (res.ok) {
          if (++this.streak >= 10) {
            this.streak = 0
            this.delayMs = Math.max(this.baseDelayMs, Math.round(this.delayMs * 0.85))
          }
          return await res.text()
        }
        status = res.status
      } catch {
        if (this.signal?.aborted) return undefined
        status = 0
      }
      if (status === 404 || status === 400) return undefined
      this.streak = 0
      if (status === 429) {
        this.blocked++
        this.delayMs = Math.min(this.maxDelayMs, Math.round(this.delayMs * 1.5))
      }
      if (attempt >= this.backoffMs.length) return undefined
      const pause = this.backoffMs[attempt]!
      const what = status === 429 ? 'LinkedIn is limiting requests' : `Request failed (${status || 'network error'})`
      this.onBlocked(`${what}: waiting ${pause / 1000}s, pace now ${(this.delayMs / 1000).toFixed(1)}s`)
      await sleep(pause, this.signal)
    }
  }
}
