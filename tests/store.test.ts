import assert from 'node:assert/strict'
import { test } from 'node:test'
import { renderReport } from '../src/report.ts'
import { dedupeKey, expirePending, parseAppliedList, parseCheckedIds } from '../src/store.ts'
import type { Store, StoredJob } from '../src/types.ts'

test('parseAppliedList reads links, slugs, currentJobId and bare ids', () => {
  const text = [
    '# jobs I applied to elsewhere',
    'https://www.linkedin.com/jobs/view/4496465701/',
    'https://rs.linkedin.com/jobs/view/net-developer-at-acme-4400000001?position=1',
    'https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4400000002',
    '4400000003',
    'not a job',
  ].join('\n')
  assert.deepEqual(parseAppliedList(text), ['4496465701', '4400000001', '4400000002', '4400000003'])
})

test('parseCheckedIds only reads ticked boxes', () => {
  const md = [
    '- [x] **[.NET Developer](https://www.linkedin.com/jobs/view/111111111/)** · Acme',
    '- [ ] **[SQL Developer](https://www.linkedin.com/jobs/view/222222222/)** · Acme',
    '- [X] **[AI Engineer](https://www.linkedin.com/jobs/view/333333333/)** · Acme',
  ].join('\n')
  assert.deepEqual(parseCheckedIds(md), ['111111111', '333333333'])
})

test('dedupeKey ignores case and punctuation but keeps C# and .NET', () => {
  assert.equal(dedupeKey({ company: 'Acme, d.o.o.', title: 'C#/.NET Developer' }), dedupeKey({ company: 'acme d.o.o.', title: 'C# .NET developer' }))
  assert.notEqual(dedupeKey({ company: 'Acme', title: 'C# Developer' }), dedupeKey({ company: 'Acme', title: 'C Developer' }))
})

const job = (id: string, extra: Partial<StoredJob> = {}): StoredJob => ({
  id,
  title: `Job ${id}`,
  company: 'Acme',
  location: 'Belgrade, Serbia',
  region: 'Belgrade',
  firstSeen: '2026-12-01',
  status: 'pending',
  score: 50,
  ...extra,
})

test('expirePending drops only old pending jobs', () => {
  const store: Store = {
    version: 1,
    jobs: { a: job('a', { firstSeen: '2026-11-01' }), b: job('b'), c: job('c', { status: 'listed', firstSeen: '2026-11-01' }) },
  }
  expirePending(store, '2026-12-08', 21)
  assert.deepEqual(Object.keys(store.jobs).sort(), ['b', 'c'])
})

test('renderReport groups by region, sorts by score and links each job', () => {
  const out = renderReport(
    '2026-12-08',
    [
      job('111111111', { score: 40, title: 'SQL Developer' }),
      job('222222222', { score: 80, title: '.NET Developer', matched: ['C#'], flags: ['may need local residency or a work permit'] }),
      job('333333333', { region: 'EU, remote', title: 'C# [Remote]' }),
    ],
    ['Belgrade', 'Novi Sad', 'EU, remote'],
    2,
  )
  assert.match(out, /3 new jobs \(Belgrade 2 · EU, remote 1\)/)
  assert.ok(out.indexOf('.NET Developer') < out.indexOf('SQL Developer'))
  assert.match(out, /- \[ \] \*\*\[\.NET Developer\]\(https:\/\/www\.linkedin\.com\/jobs\/view\/222222222\/\)\*\*/)
  assert.match(out, /C#, ⚠ may need local residency/)
  assert.match(out, /C# \\\[Remote\\\]/)
  assert.doesNotMatch(out, /## Novi Sad/)
})
