import assert from 'node:assert/strict'
import { test } from 'node:test'
import { detectLanguage, evaluate, looksPromising, titleExclusion, titleHasWords, yearsRequired } from '../src/score.ts'
import { titleKeyWords } from '../src/settings.ts'
import type { JobCard, JobDetail, Search } from '../src/types.ts'
import { runConfig } from './helpers.ts'

const config = runConfig()
const local: Search = { region: 'Belgrade, Serbia', location: 'Belgrade, Serbia', workplaces: ['onsite'], keywords: [], share: 1 }
const abroad: Search = { region: 'European Union', location: 'European Union', workplaces: ['remote'], keywords: [], share: 1, flagResidency: true }
const card = (title: string): JobCard => ({ id: '1', title, company: 'Acme', location: 'Belgrade, Serbia' })
const detail = (description: string, extra: Partial<JobDetail> = {}): JobDetail => ({
  description,
  easyApply: true,
  seniority: 'Mid-Senior level',
  ...extra,
})

test('titleExclusion drops other levels and the skip words, but not look-alikes', () => {
  for (const ok of ['.NET Developer', 'C# Developer (Medior)', 'Full Stack Developer', 'JavaScript Developer', 'Medior/Senior .NET Developer'])
    assert.equal(titleExclusion(ok, config), undefined, ok)
  assert.equal(titleExclusion('Senior .NET Developer', config), 'senior title')
  assert.equal(titleExclusion('Sr. C# Engineer', config), 'senior title')
  assert.equal(titleExclusion('Junior Fullstack Engineer', config), 'junior title')
  assert.equal(titleExclusion('Java Developer', config), 'title has “Java”')
  assert.equal(titleExclusion('Engineering Manager', config), 'title has “Manager”')
})

test('titleKeyWords and titleHasWords match job titles loosely but safely', () => {
  assert.deepEqual(titleKeyWords('Vue.js Developer'), ['vue'])
  assert.deepEqual(titleKeyWords('Software Engineer'), ['software'])
  assert.deepEqual(titleKeyWords('Programmer'), ['programmer'])
  assert.ok(titleHasWords('Fullstack Engineer (.NET/Angular)', titleKeyWords('Full Stack Developer')))
  assert.ok(titleHasWords('Senior ASP.NET Developer', titleKeyWords('.NET Developer')))
  assert.ok(titleHasWords('QA Automation Engineer', titleKeyWords('QA Engineer')))
  assert.ok(!titleHasWords('Network Engineer', titleKeyWords('.NET Developer')))
  assert.ok(!titleHasWords('Quality Engineer', titleKeyWords('QA Engineer')))
})

test('yearsRequired finds the largest experience figure', () => {
  assert.equal(yearsRequired('3+ years of experience with React and 6+ years of experience in .NET'), 6)
  assert.equal(yearsRequired('Minimum 4 godine iskustva u razvoju'), 4)
  assert.equal(yearsRequired('We have been around for 20 years. Join us!'), 0)
})

test('detectLanguage tells English and Serbian from German', () => {
  assert.equal(detectLanguage('We are looking for a developer to join our team and you will work with us.'), 'en')
  assert.equal(detectLanguage('Tražimo programera za rad u našem timu. Potrebno je iskustvo i poznavanje SQL-a za ovaj posao.'), 'sr')
  assert.equal(detectLanguage('Wir suchen einen Entwickler für unser Team und die Arbeit mit der Plattform.'), 'de')
})

test('evaluate scores the title, skills and bonus topics', () => {
  const r = evaluate(
    card('.NET Developer'),
    detail('You will build our payments platform with C#, .NET and SQL Server. We work with GitHub Copilot and Claude every day.'),
    local,
    config,
  )
  assert.equal(r.reject, undefined)
  // title 35 + .NET in title 10 + C#, .NET, SQL Server in the description 24 + two bonus topics 16
  assert.equal(r.score, 85)
  assert.deepEqual(r.matched, ['job title', 'C#', '.NET', 'SQL Server', 'AI-assisted development', 'Fintech / finance'])
})

test('evaluate caps skills so a long list cannot dominate', () => {
  const many = runConfig({ skills: ['C#', '.NET', 'SQL Server', 'Docker', 'Azure', 'Angular', 'TypeScript', 'React'] })
  const text = 'C#, .NET, SQL Server, Docker, Azure, Angular, TypeScript and React in our team with you.'
  assert.equal(evaluate(card('Developer'), detail(text), local, many).score, many.weights.skillsCap)
})

test('evaluate lowers the score for avoided topics and never goes below 0', () => {
  const plain = 'Our team builds software with C# and you will work with us.'
  const a = evaluate(card('.NET Developer'), detail(plain), local, config).score
  const b = evaluate(card('.NET Developer'), detail(`${plain} Some PHP too.`), local, config).score
  assert.equal(a - b, 8)
  assert.equal(evaluate(card('Developer'), detail('We use PHP and you will work with our team.'), local, config).score, 0)
})

test('evaluate rejects wrong seniority, too many years, other languages, no Easy Apply and weak matches', () => {
  const good = 'Our team builds software with C#, .NET and SQL Server and you will work with us.'
  assert.equal(evaluate(card('.NET Developer'), detail(good, { seniority: 'Entry level' }), local, config).reject, 'seniority: Entry level')
  assert.equal(evaluate(card('Medior .NET Developer'), detail(good, { seniority: 'Entry level' }), local, config).reject, undefined)
  assert.equal(evaluate(card('.NET Developer'), detail(`${good} 7+ years of experience`), local, config).reject, 'asks for 7+ years')
  assert.equal(evaluate(card('.NET Developer'), detail(good, { easyApply: false }), local, config).reject, 'not Easy Apply')
  assert.equal(
    evaluate(card('.NET Entwickler'), detail('Wir suchen Entwickler für die Arbeit mit C# und .NET in unserem Team, das ist toll.'), local, config).reject,
    'language: de',
  )
  assert.match(evaluate(card('Developer'), detail('We are a team and you will work with our tools.'), local, config).reject ?? '', /^score/)
})

test('evaluate flags residency requirements only where the user asked', () => {
  const text = 'Build .NET services with C# and SQL Server with our team. You must be based in Germany.'
  assert.deepEqual(evaluate(card('.NET Developer'), detail(text), local, config).flags, [])
  assert.deepEqual(evaluate(card('.NET Developer'), detail(text), abroad, config).flags, ['may need local residency or a work permit'])
})

test('choosing senior allows senior titles and drops the years limit', () => {
  const senior = runConfig({ levels: ['senior'] })
  assert.equal(titleExclusion('Senior .NET Developer', senior), undefined)
  assert.equal(titleExclusion('Medior .NET Developer', senior), 'mid / medior title')
  assert.equal(senior.maxYearsRequired, 99)
  assert.equal(senior.experienceLevels, '4')
})

test('short title keys accept a glued "JS" and ignore filler words', () => {
  assert.equal(titleHasWords('VueJS Frontend Developer', titleKeyWords('Vue.js Developer')), true)
  assert.equal(titleHasWords('Vue.js Developer', titleKeyWords('Vue.js Developer')), true)
  assert.deepEqual(titleKeyWords('Ruby on Rails Developer'), ['ruby', 'rails'])
  assert.equal(titleHasWords('Ruby / Rails Developer', titleKeyWords('Ruby on Rails Developer')), true)
})

test('looksPromising wants a chosen job title in a language the user reads', () => {
  assert.ok(looksPromising('.NET Developer', config))
  assert.ok(looksPromising('Fullstack Developer (m/f/d)', config))
  assert.ok(!looksPromising('Marketing Specialist', config))
  assert.ok(!looksPromising('Développeur .NET', config))
  assert.ok(!looksPromising('.NET Developer H/F', config))
  assert.ok(!looksPromising('Softwareentwickler .NET', config))
  assert.ok(looksPromising('Développeur .NET H/F', runConfig({ languages: ['fr'] })))
  // "Programador" is both Spanish and Portuguese: reading either is enough.
  assert.ok(looksPromising('Programador .NET', runConfig({ languages: ['pt'] })))
  assert.ok(!looksPromising('Programador .NET', config))
})
