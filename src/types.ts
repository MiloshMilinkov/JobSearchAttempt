export type Workplace = 'onsite' | 'remote' | 'hybrid'
export const WORKPLACES: Workplace[] = ['onsite', 'hybrid', 'remote']

export interface Signal {
  label: string
  where: 'title' | 'description' | 'both'
  weight: number
  pattern: string
  /** Signals sharing a cap group together add at most the cap. */
  cap?: 'skills' | 'bonus'
}

export interface Level {
  id: string
  label: string
  /** LinkedIn f_E values for this level. */
  linkedin: string
  /** LinkedIn "Seniority level" labels that fit this level. */
  labels: string[]
  /** Title words that mark this level. */
  pattern: string
}

/** A skill or topic from the catalog; pattern overrides the whole-word match of the label. */
export interface Term {
  label: string
  pattern?: string
}

export interface Location {
  /** Anything LinkedIn accepts as a location, e.g. "Berlin, Germany" or "European Union". */
  name: string
  enabled: boolean
  share: number
  workplaces: Workplace[]
  /** Flag jobs whose description asks for local residency or a work permit. */
  flagResidency: boolean
}

/** What the user picks in the app (saved in data/settings.json, never in the repo). */
export interface Settings {
  /** Job titles to search for. */
  titles: string[]
  /** Skills the user has: they raise the score. */
  skills: string[]
  /** Nice-to-have topics: they raise the score a little. */
  bonus: string[]
  /** A job whose title contains one of these is skipped. */
  skipTitleWords: string[]
  /** Topics that lower the score when the description mentions them. */
  avoid: string[]
  levels: string[]
  locations: Location[]
  postedWithinDays: number
  maxResults: number
  maxMinutes: number
  minScore: number
  maxYearsRequired: number
  languages: string[]
}

export interface Weights {
  titleMatch: number
  skillInTitle: number
  skillInDescription: number
  skillsCap: number
  bonus: number
  bonusCap: number
  avoid: number
}

/** A ready-made set of choices for one kind of job (QA, DevOps…). Labels come from the catalogs. */
export interface Preset {
  id: string
  label: string
  titles: string[]
  skills: string[]
  bonus?: string[]
  skipTitleWords?: string[]
  avoid?: string[]
}

/** config.json: neutral catalogs for the app's dropdowns, scoring weights and engine limits. */
export interface BaseConfig {
  requestDelayMs: number
  maxPagesPerSearch: number
  maxDetailFetches: number
  pendingExpiryDays: number
  defaults: Settings
  weights: Weights
  jobTitles: { group: string; items: string[] }[]
  skills: { group: string; items: Term[] }[]
  /** Starting points for sections 1–3 (titles, skills, words to leave out). Optional in a user's own config.json. */
  presets?: Preset[]
  skipWordSuggestions: string[]
  locationSuggestions: string[]
  levels: Level[]
  alwaysRejectSeniority: string[]
  languages: { id: string; label: string }[]
  residencyPatterns: string[]
}

/** One region to search, as the engine runs it. */
export interface Search {
  region: string
  location: string
  workplaces: Workplace[]
  keywords: string[]
  share: number
  flagResidency?: boolean
}

/** Everything one run needs: config.json merged with the user's settings. */
export interface RunConfig {
  requestDelayMs: number
  maxPagesPerSearch: number
  maxDetailFetches: number
  pendingExpiryDays: number
  maxResults: number
  maxMinutes: number
  minScore: number
  maxYearsRequired: number
  postedWithinDays: number
  /** LinkedIn f_E values. */
  experienceLevels: string
  /** LinkedIn seniority labels that reject a job. */
  rejectSeniority: string[]
  /** A title matching this names a chosen level, so LinkedIn's label is ignored. */
  trustTitle?: string
  allowedLanguages: string[]
  /** level: true marks a seniority rule that a title naming a chosen level overrides. */
  titleExclude: { label: string; pattern: string; level?: boolean }[]
  /** Key words of each chosen job title: a job title containing all of one set gets titleMatch points. */
  titleKeys: string[][]
  weights: Weights
  signals: Signal[]
  residencyPatterns: string[]
  searches: Search[]
}

/** One result card from a LinkedIn search page. */
export interface JobCard {
  id: string
  title: string
  company: string
  location: string
  postedAt?: string
}

/** What the public job page adds to a card. */
export interface JobDetail {
  description: string
  seniority?: string
  employmentType?: string
  /** true: LinkedIn Easy Apply, false: apply on the company site, undefined: unknown. */
  easyApply?: boolean
}

export interface Evaluation {
  score: number
  matched: string[]
  flags: string[]
  /** Set when the job must not be listed. */
  reject?: string
}

export type JobStatus = 'listed' | 'rejected' | 'pending'

export interface StoredJob extends JobCard {
  region: string
  firstSeen: string
  status: JobStatus
  reason?: string
  score?: number
  matched?: string[]
  flags?: string[]
  /** Result file the job was listed in. */
  listedIn?: string
}

export interface Store {
  version: 1
  jobs: Record<string, StoredJob>
}
