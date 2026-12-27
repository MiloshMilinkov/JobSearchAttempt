import assert from 'node:assert/strict'
import { test } from 'node:test'
import { searchUrl } from '../src/linkedin.ts'
import { findTerm, normalizeSettings, settingsProblem, termPattern } from '../src/settings.ts'
import { base, runConfig } from './helpers.ts'

test('the shipped defaults hold no personal profile', () => {
  const d = base.defaults
  assert.deepEqual([d.titles, d.skills, d.bonus, d.skipTitleWords, d.avoid, d.locations], [[], [], [], [], [], []])
  assert.equal(settingsProblem(normalizeSettings(d, base))?.field, 'titles')
})

test('normalizeSettings trims, de-duplicates, clamps and drops junk', () => {
  const s = normalizeSettings(
    {
      titles: ['  .NET  Developer ', '.net developer', 42, ''],
      levels: ['mid', 'boss'],
      maxResults: 9999,
      minScore: -5,
      postedWithinDays: 3,
      locations: [{ name: ' Berlin, Germany ', share: 250, workplaces: ['remote', 'moon'] }, { name: 'berlin, germany' }, { share: 10 }],
    },
    base,
  )
  assert.deepEqual(s.titles, ['.NET Developer'])
  assert.deepEqual(s.levels, ['mid'])
  assert.equal(s.maxResults, 500)
  assert.equal(s.minScore, 0)
  assert.equal(s.postedWithinDays, base.defaults.postedWithinDays)
  assert.deepEqual(s.locations, [{ name: 'Berlin, Germany', enabled: true, share: 100, workplaces: ['remote'], flagResidency: false }])
})

test('settingsProblem explains what is missing', () => {
  const ok = normalizeSettings({ ...base.defaults, titles: ['QA Engineer'], locations: [{ name: 'Worldwide' }] }, base)
  assert.equal(settingsProblem(ok), undefined)
  assert.deepEqual(settingsProblem({ ...ok, locations: [] }), { field: 'locations', text: 'Add at least one location.' })
  assert.match(settingsProblem({ ...ok, locations: ok.locations.map((l) => ({ ...l, share: 0 })) })?.text ?? '', /share above 0%/)
  assert.equal(settingsProblem({ ...ok, levels: [] })?.field, 'levels')
  assert.equal(settingsProblem({ ...ok, languages: [] })?.field, 'languages')
})

test('termPattern matches whole words, including C#, C++ and .NET', () => {
  const m = (term: string, text: string) => new RegExp(termPattern(term), 'i').test(text)
  assert.ok(m('Java', 'Java 17'))
  assert.ok(!m('Java', 'JavaScript'))
  assert.ok(m('C#', 'C#/.NET'))
  assert.ok(m('C++', 'modern C++ code'))
  assert.ok(m('.NET', 'ASP.NET Core'))
  assert.ok(!m('Go', 'Google'))
  assert.ok(m('Power BI', 'Power-BI reports'))
  assert.equal(findTerm(base, 'sql server').pattern, 'sql server|\\bmssql\\b|t-sql|\\btsql\\b')
  assert.deepEqual(findTerm(base, 'Blazor Hybrid'), { label: 'Blazor Hybrid' })
})

test('toRunConfig builds one search per active location with every title', () => {
  const c = runConfig()
  assert.deepEqual(c.searches.map((s) => [s.region, s.share, s.keywords.length, !!s.flagResidency]), [
    ['Belgrade, Serbia', 60, 3, false],
    ['European Union', 40, 3, true],
  ])
  assert.deepEqual(c.rejectSeniority.sort(), ['Director', 'Entry level', 'Executive', 'Internship'])
  assert.equal(c.experienceLevels, '2,3,4')
  assert.equal(runConfig({ levels: ['junior', 'mid'] }).experienceLevels, '1,2,3,4')
})

test('every catalog pattern is a valid regex', () => {
  for (const g of base.skills) for (const t of g.items) assert.doesNotThrow(() => new RegExp(t.pattern ?? termPattern(t.label), 'i'), t.label)
  for (const l of base.levels) assert.doesNotThrow(() => new RegExp(l.pattern, 'i'), l.id)
})

test('searchUrl sets the workplace filter only when it narrows the search', () => {
  const p = { keywords: '.NET', location: 'Belgrade, Serbia', postedWithinDays: 7, experienceLevels: '3,4', start: 10 }
  const all = new URL(searchUrl({ ...p, workplaces: ['onsite', 'hybrid', 'remote'] })).searchParams
  assert.equal(all.get('f_WT'), null)
  assert.equal(all.get('f_AL'), 'true')
  assert.equal(all.get('f_TPR'), 'r604800')
  assert.equal(new URL(searchUrl({ ...p, workplaces: ['remote', 'onsite'] })).searchParams.get('f_WT'), '1,2')
})

test('every preset uses catalog labels and stays within the list limits', () => {
  const titles = new Set(base.jobTitles.flatMap((g) => g.items))
  const skills = new Set(base.skills.flatMap((g) => g.items.map((t) => t.label)))
  const presets = base.presets ?? []
  assert.ok(presets.length >= 10)
  assert.equal(new Set(presets.map((p) => p.id)).size, presets.length)
  for (const p of presets) {
    for (const t of p.titles) assert.ok(titles.has(t), `${p.id}: title ${t}`)
    for (const s of [...p.skills, ...(p.bonus ?? []), ...(p.avoid ?? [])]) assert.ok(skills.has(s), `${p.id}: skill ${s}`)
    const s = normalizeSettings({ ...base.defaults, ...p }, base)
    assert.deepEqual(s.titles, p.titles, `${p.id} titles survive normalizing`)
    assert.deepEqual(s.skills, p.skills, `${p.id} skills survive normalizing`)
  }
})
