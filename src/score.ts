import type { Evaluation, JobCard, JobDetail, RunConfig, Search } from './types.ts'
import { termPattern } from './settings.ts'

const re = (pattern: string) => new RegExp(pattern, 'i')

/** Returns the reason a title is excluded, or undefined when it may be a fit. */
export function titleExclusion(title: string, config: RunConfig): string | undefined {
  const namesChosenLevel = trusted(title, config)
  return config.titleExclude.find((rule) => !(rule.level && namesChosenLevel) && re(rule.pattern).test(title))?.label
}

/** True when the title names a seniority level the user chose (e.g. "Medior"). */
const trusted = (title: string, config: RunConfig) => !!config.trustTitle && re(config.trustTitle).test(title)

const STOPWORDS: Record<string, string[]> = {
  en: ['the', 'and', 'with', 'you', 'will', 'our', 'for', 'are', 'your', 'team', 'experience', 'we'],
  sr: ['i', 'u', 'za', 'sa', 'je', 'na', 'kao', 'rad', 'iskustvo', 'tim', 'poznavanje', 'naš', 'nas', 'od', 'ili', 'koji'],
  de: ['und', 'mit', 'die', 'der', 'wir', 'für', 'sie', 'ihre', 'erfahrung', 'bei', 'das', 'ist'],
  fr: ['et', 'les', 'des', 'vous', 'nous', 'pour', 'une', 'avec', 'expérience', 'est', 'dans'],
  nl: ['het', 'een', 'wij', 'voor', 'met', 'je', 'van', 'ervaring', 'jij', 'bij'],
  pl: ['oraz', 'dla', 'się', 'doświadczenie', 'jest', 'lub', 'pracy', 'które'],
  pt: ['para', 'com', 'uma', 'você', 'experiência', 'não', 'em', 'os'],
  es: ['y', 'para', 'con', 'una', 'experiencia', 'los', 'del', 'las'],
  it: ['di', 'per', 'con', 'una', 'esperienza', 'il', 'nostro', 'della', 'che'],
}

/** Rough language guess from common words; Cyrillic counts as Serbian. */
export function detectLanguage(text: string): string {
  if (/[Ѐ-ӿ]{4,}/.test(text)) return 'sr'
  const words = text.toLowerCase().match(/[\p{L}]+/gu) ?? []
  const counts = new Map<string, number>()
  const index = new Map<string, string[]>()
  for (const [lang, list] of Object.entries(STOPWORDS)) for (const w of list) index.set(w, [...(index.get(w) ?? []), lang])
  for (const w of words) for (const lang of index.get(w) ?? []) counts.set(lang, (counts.get(lang) ?? 0) + 1)
  let best = 'en'
  let bestCount = 0
  for (const [lang, n] of counts) if (n > bestCount) [best, bestCount] = [lang, n]
  return best
}

/** Largest "N years" figure mentioned near the word experience, or 0. */
export function yearsRequired(text: string): number {
  let max = 0
  const pattern = /(\d{1,2})\s*\+?\s*(?:-\s*\d{1,2}\s*)?(?:years?|yrs?|godin[aeu]?)/gi
  for (const m of text.matchAll(pattern)) {
    const around = text.slice(Math.max(0, m.index - 80), m.index + m[0].length + 80)
    if (/experience|iskustv|expertise|background/i.test(around)) max = Math.max(max, Number(m[1]))
  }
  return max
}

const compact = (s: string) => s.toLowerCase().replace(/[^a-z0-9#+]/g, '')
/** Title with a 'js' glued to a word split off, so "VueJS" reads as "Vue JS". */
const splitJs = (s: string) => s.replace(/([a-z])js\b/gi, '$1 js')

/**
 * True when every key word appears in the title. Short words (QA, UI, .NET, Go)
 * must stand alone; longer ones may be glued ("Full Stack" matches "Fullstack").
 */
export function titleHasWords(title: string, words: string[]): boolean {
  const glued = compact(title)
  return words.every((w) =>
    compact(w).length <= 3 ? re(termPattern(w)).test(splitJs(title)) : glued.includes(compact(w)),
  )
}

/** Title words that give away the language of a job post, with the languages they occur in. */
const TITLE_LANGUAGES: { languages: string[]; pattern: RegExp }[] = [
  { languages: ['fr'], pattern: /\bd[ée]velopp?eu(r|se)|\bing[ée]nieure?\b|\b[hf]\s*\/\s*[hf]\b|\bconfirm[ée]|\balternan(ce|t)\b/i },
  { languages: ['es'], pattern: /\bdesarrollador|\bingenier[oa]\b/i },
  { languages: ['pt'], pattern: /\bdesenvolvedor|\bengenheir[oa]\b/i },
  { languages: ['it'], pattern: /\bsviluppat(ore|rice)\b|\bingegnere\b|\bprogrammatore\b/i },
  { languages: ['es', 'pt'], pattern: /\bprogramador|\bespecialista\b/i },
  { languages: ['es', 'pt', 'it'], pattern: /\banalista\b/i },
  { languages: ['de'], pattern: /entwickler/i },
  { languages: ['nl'], pattern: /\bontwikkelaar\b/i },
  { languages: ['fr', 'nl'], pattern: /\bprogrammeur\b/i },
  { languages: ['pl'], pattern: /\bprogramista\b|\bin[żz]ynier\b/i },
]

/**
 * True when a title alone suggests the job is worth one of the few requests
 * LinkedIn allows: it fits a chosen job title and is not written in a language
 * the user doesn't read. The others are read last, not rejected.
 */
export function looksPromising(title: string, config: RunConfig): boolean {
  if (!config.titleKeys.some((words) => titleHasWords(title, words))) return false
  return !TITLE_LANGUAGES.some((t) => !t.languages.some((l) => config.allowedLanguages.includes(l)) && t.pattern.test(title))
}

/** Scores a job against the user's choices and decides whether it may be listed. */
export function evaluate(card: JobCard, detail: JobDetail, search: Search, config: RunConfig): Evaluation {
  const matched: string[] = []
  const flags: string[] = []
  let score = 0
  if (config.titleKeys.some((words) => titleHasWords(card.title, words))) {
    score += config.weights.titleMatch
    matched.push('job title')
  }
  const room = { skills: config.weights.skillsCap, bonus: config.weights.bonusCap }
  for (const s of config.signals) {
    const regex = re(s.pattern)
    const hit =
      (s.where !== 'description' && regex.test(card.title)) ||
      (s.where !== 'title' && regex.test(detail.description))
    if (!hit) continue
    let add = s.weight
    if (s.cap) {
      add = Math.min(add, room[s.cap])
      room[s.cap] -= add
    }
    score += add
    if (s.weight > 0 && !matched.includes(s.label)) matched.push(s.label)
  }
  score = Math.max(0, Math.min(100, score))

  if (search.flagResidency && config.residencyPatterns.some((p) => re(p).test(detail.description))) {
    flags.push('may need local residency or a work permit')
    score = Math.max(0, score - 6)
  }

  const result: Evaluation = { score, matched, flags }
  if (detail.easyApply === false) return { ...result, reject: 'not Easy Apply' }
  if (detail.seniority && config.rejectSeniority.includes(detail.seniority) && !trusted(card.title, config))
    return { ...result, reject: `seniority: ${detail.seniority}` }
  const years = yearsRequired(detail.description)
  if (years > config.maxYearsRequired) return { ...result, reject: `asks for ${years}+ years` }
  const lang = detectLanguage(detail.description)
  if (detail.description && !config.allowedLanguages.includes(lang)) return { ...result, reject: `language: ${lang}` }
  if (score < config.minScore) return { ...result, reject: `score ${score} below ${config.minScore}` }
  return result
}
