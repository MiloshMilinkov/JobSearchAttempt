import { jobUrl } from './linkedin.ts'
import type { StoredJob } from './types.ts'

const md = (s: string) => s.replace(/([\\[\]*_`|<>])/g, '\\$1')

/** Renders the jobs of one run as a Markdown checklist grouped by region, best match first. */
export function renderReport(date: string, jobs: StoredJob[], regions: string[], appliedCount: number): string {
  const byRegion = new Map<string, StoredJob[]>(regions.map((r) => [r, []]))
  for (const job of jobs) {
    if (!byRegion.has(job.region)) byRegion.set(job.region, [])
    byRegion.get(job.region)!.push(job)
  }
  const counts = [...byRegion].filter(([, list]) => list.length).map(([r, list]) => `${r} ${list.length}`)
  const out = [
    `# LinkedIn Easy Apply jobs, ${date}`,
    '',
    jobs.length
      ? `${jobs.length} new ${jobs.length === 1 ? 'job' : 'jobs'} (${counts.join(' · ')}). None of them was in an earlier file.`
      : 'No new matching jobs this time.',
    '',
    `Tick a box (\`- [x]\`) when you apply. The next run records it (applied so far: ${appliedCount}).`,
    '',
  ]
  for (const [region, list] of byRegion) {
    if (!list.length) continue
    out.push(`## ${region} (${list.length})`, '')
    for (const job of [...list].sort((a, b) => (b.score ?? 0) - (a.score ?? 0))) {
      const meta = [md(job.company), md(job.location), job.postedAt && `posted ${job.postedAt}`, `score ${job.score}`]
      out.push(`- [ ] **[${md(job.title)}](${jobUrl(job.id)})** · ${meta.filter(Boolean).join(' · ')}`)
      const notes = [...(job.matched ?? []), ...(job.flags ?? []).map((f) => `⚠ ${f}`)]
      if (notes.length) out.push(`  ${notes.join(', ')}`)
    }
    out.push('')
  }
  return out.join('\n')
}
