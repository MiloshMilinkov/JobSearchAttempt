import { readFileSync } from 'node:fs'
import { normalizeSettings, toRunConfig } from '../src/settings.ts'
import type { BaseConfig, RunConfig, Settings } from '../src/types.ts'

export const base = JSON.parse(readFileSync(new URL('../config.json', import.meta.url), 'utf8')) as BaseConfig

/** A made-up profile used by the tests. */
export const profile: Partial<Settings> = {
  titles: ['.NET Developer', 'Full Stack Developer', 'QA Engineer'],
  skills: ['C#', '.NET', 'SQL Server'],
  bonus: ['AI-assisted development', 'Fintech / finance'],
  skipTitleWords: ['Java', 'Manager'],
  avoid: ['PHP'],
  levels: ['mid'],
  languages: ['en', 'sr'],
  locations: [
    { name: 'Belgrade, Serbia', enabled: true, share: 60, workplaces: ['onsite', 'hybrid', 'remote'], flagResidency: false },
    { name: 'European Union', enabled: true, share: 40, workplaces: ['remote'], flagResidency: true },
  ],
}

/** The run config for the test profile, with optional changes. */
export function runConfig(change: Partial<Settings> = {}): RunConfig {
  return toRunConfig(base, normalizeSettings({ ...base.defaults, ...profile, ...change }, base))
}
