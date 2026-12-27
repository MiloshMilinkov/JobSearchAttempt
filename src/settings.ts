import { existsSync, readFileSync } from 'node:fs'
import { writeFileSafely } from './files.ts'
import { WORKPLACES, type BaseConfig, type Location, type RunConfig, type Settings, type Signal, type Term, type Workplace } from './types.ts'

/** The most entries each list may hold; the app shows these limits too. */
export const LIST_LIMITS = { titles: 30, skills: 40, bonus: 20, skipTitleWords: 60, avoid: 30, locations: 12 }
/** Lowest and highest value of each number setting; the app's fields use them too. */
export const NUMBER_LIMITS = { maxResults: [1, 500], maxMinutes: [1, 600], minScore: [0, 100], maxYearsRequired: [1, 30] } as const

const clampInt = (v: unknown, [min, max]: readonly [number, number], fallback: number) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}

/** Trimmed, de-duplicated (case-insensitive), length-limited list of strings. */
function textList(v: unknown, fallback: string[], maxItems: number): string[] {
  if (!Array.isArray(v)) return [...fallback]
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of v) {
    if (typeof item !== 'string') continue
    const t = item.replace(/\s+/g, ' ').trim().slice(0, 80)
    if (!t || seen.has(t.toLowerCase())) continue
    seen.add(t.toLowerCase())
    out.push(t)
  }
  return out.slice(0, maxItems)
}

function normalizeLocation(v: unknown): Location | undefined {
  if (!v || typeof v !== 'object') return undefined
  const l = v as Partial<Record<keyof Location, unknown>>
  const name = typeof l.name === 'string' ? l.name.replace(/\s+/g, ' ').trim().slice(0, 80) : ''
  if (!name) return undefined
  const workplaces = Array.isArray(l.workplaces) ? WORKPLACES.filter((w) => (l.workplaces as unknown[]).includes(w)) : [...WORKPLACES]
  return {
    name,
    enabled: typeof l.enabled === 'boolean' ? l.enabled : true,
    share: clampInt(l.share, [0, 100], 50),
    workplaces: workplaces.length ? workplaces : [...WORKPLACES],
    flagResidency: l.flagResidency === true,
  }
}

/** Cleans settings from the app or disk: drops junk, clamps numbers, fills gaps from the defaults. */
export function normalizeSettings(input: unknown, base: BaseConfig): Settings {
  const d = base.defaults
  const s = (input && typeof input === 'object' ? input : {}) as Partial<Record<keyof Settings, unknown>>
  const ids = (v: unknown, valid: string[], fallback: string[]) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && valid.includes(x)) : [...fallback]

  const locations: Location[] = []
  for (const raw of Array.isArray(s.locations) ? s.locations : d.locations) {
    const loc = normalizeLocation(raw)
    if (loc && !locations.some((l) => l.name.toLowerCase() === loc.name.toLowerCase())) locations.push(loc)
  }

  return {
    titles: textList(s.titles, d.titles, LIST_LIMITS.titles),
    skills: textList(s.skills, d.skills, LIST_LIMITS.skills),
    bonus: textList(s.bonus, d.bonus, LIST_LIMITS.bonus),
    skipTitleWords: textList(s.skipTitleWords, d.skipTitleWords, LIST_LIMITS.skipTitleWords),
    avoid: textList(s.avoid, d.avoid, LIST_LIMITS.avoid),
    levels: ids(s.levels, base.levels.map((l) => l.id), d.levels),
    locations: locations.slice(0, LIST_LIMITS.locations),
    postedWithinDays: [1, 7, 30].includes(Number(s.postedWithinDays)) ? Number(s.postedWithinDays) : d.postedWithinDays,
    maxResults: clampInt(s.maxResults, NUMBER_LIMITS.maxResults, d.maxResults),
    maxMinutes: clampInt(s.maxMinutes, NUMBER_LIMITS.maxMinutes, d.maxMinutes),
    minScore: clampInt(s.minScore, NUMBER_LIMITS.minScore, d.minScore),
    maxYearsRequired: clampInt(s.maxYearsRequired, NUMBER_LIMITS.maxYearsRequired, d.maxYearsRequired),
    languages: ids(s.languages, base.languages.map((l) => l.id), d.languages),
  }
}

export interface SettingsProblem {
  /** The setting to fix, so the app can point at it. */
  field: 'titles' | 'locations' | 'levels' | 'languages'
  text: string
}

/** Returns what stops a run from starting, or undefined when the settings can run. */
export function settingsProblem(s: Settings): SettingsProblem | undefined {
  if (!s.titles.length) return { field: 'titles', text: 'Add at least one job title to search for.' }
  if (!s.locations.length) return { field: 'locations', text: 'Add at least one location.' }
  if (!s.locations.some((l) => l.enabled && l.share > 0))
    return { field: 'locations', text: 'Turn on a location and give it a share above 0%.' }
  if (!s.levels.length) return { field: 'levels', text: 'Pick at least one seniority level.' }
  if (!s.languages.length) return { field: 'languages', text: 'Pick at least one job post language.' }
  return undefined
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')

/**
 * Regex source that matches a term as a whole word: "Java" does not match
 * "JavaScript", while ".NET" (no letter at its start) still matches "ASP.NET".
 */
export function termPattern(term: string): string {
  const t = term.trim()
  const left = /^[a-z0-9]/i.test(t) ? '(?<![a-z0-9])' : ''
  const right = /[a-z0-9]$/i.test(t) ? '(?![a-z0-9])' : ''
  return left + escapeRegex(t).replace(/\s+/g, '[\\s-]+') + right
}

/** The catalog entry for a label (case-insensitive), or a plain term for something typed in. */
export function findTerm(base: BaseConfig, label: string): Term {
  const l = label.toLowerCase()
  for (const g of base.skills) for (const t of g.items) if (t.label.toLowerCase() === l) return t
  return { label }
}
const termRegex = (t: Term) => t.pattern ?? termPattern(t.label)

const GENERIC_TITLE_WORDS = new Set(['developer', 'engineer', 'programmer', 'programer', 'specialist', 'dev', 'on', 'of', 'and', 'the', 'for', 'in', '&'])

/** Key words of a job title: "Vue.js Developer" → ["vue"], "Software Engineer" → ["software"]. */
export function titleKeyWords(title: string): string[] {
  const words = title
    .toLowerCase()
    .replace(/\.js\b/g, '')
    .split(/[\s/,()]+/)
    .filter(Boolean)
  const key = words.filter((w) => !GENERIC_TITLE_WORDS.has(w))
  return key.length ? key : words
}

/** Merges config.json with the user's choices into what one run needs. */
export function toRunConfig(base: BaseConfig, s: Settings): RunConfig {
  const levels = base.levels.filter((l) => s.levels.includes(l.id))
  const others = base.levels.filter((l) => !s.levels.includes(l.id))
  const okLabels = new Set(levels.flatMap((l) => l.labels))
  const rejectSeniority = [
    ...new Set([...others.flatMap((l) => l.labels).filter((x) => !okLabels.has(x)), ...base.alwaysRejectSeniority]),
  ]
  const w = base.weights

  const signals: Signal[] = []
  for (const label of s.skills) {
    const pattern = termRegex(findTerm(base, label))
    signals.push({ label, where: 'title', weight: w.skillInTitle, pattern, cap: 'skills' })
    signals.push({ label, where: 'description', weight: w.skillInDescription, pattern, cap: 'skills' })
  }
  for (const label of s.bonus) signals.push({ label, where: 'both', weight: w.bonus, pattern: termRegex(findTerm(base, label)), cap: 'bonus' })
  for (const label of s.avoid) signals.push({ label, where: 'description', weight: w.avoid, pattern: termRegex(findTerm(base, label)) })

  return {
    requestDelayMs: base.requestDelayMs,
    maxPagesPerSearch: base.maxPagesPerSearch,
    maxDetailFetches: base.maxDetailFetches,
    pendingExpiryDays: base.pendingExpiryDays,
    maxResults: s.maxResults,
    maxMinutes: s.maxMinutes,
    minScore: s.minScore,
    maxYearsRequired: s.levels.includes('senior') ? 99 : s.maxYearsRequired,
    postedWithinDays: s.postedWithinDays,
    experienceLevels: [...new Set(levels.flatMap((l) => l.linkedin.split(',')))].sort().join(','),
    rejectSeniority,
    trustTitle: levels.length ? levels.map((l) => l.pattern).join('|') : undefined,
    allowedLanguages: s.languages,
    titleExclude: [
      ...others.map((l) => ({ label: `${l.label.toLowerCase()} title`, pattern: l.pattern, level: true })),
      ...s.skipTitleWords.map((word) => ({ label: `title has “${word}”`, pattern: termRegex(findTerm(base, word)) })),
    ],
    titleKeys: s.titles.map(titleKeyWords),
    weights: w,
    signals,
    residencyPatterns: base.residencyPatterns,
    searches: s.locations
      .filter((l) => l.enabled && l.share > 0)
      .map((l) => ({ region: l.name, location: l.name, workplaces: l.workplaces, keywords: s.titles, share: l.share, flagResidency: l.flagResidency })),
  }
}

export function loadSettings(path: string, base: BaseConfig): Settings {
  try {
    if (existsSync(path)) return normalizeSettings(JSON.parse(readFileSync(path, 'utf8')), base)
  } catch {
    // unreadable file: fall back to defaults
  }
  return normalizeSettings(base.defaults, base)
}

export function saveSettings(path: string, s: Settings): void {
  writeFileSafely(path, JSON.stringify(s, null, 2) + '\n')
}
