import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pickJobs, quotas, searchPlan } from '../src/plan.ts'
import type { Search, StoredJob } from '../src/types.ts'

const search = (region: string, share: number, keywords: string[]): Search => ({ region, location: region, workplaces: ['remote'], keywords, share })

test('searchPlan runs page 1 of every query before page 2', () => {
  const plan = searchPlan([search('A', 1, ['x', 'y'])], 2)
  assert.deepEqual(plan.map((t) => `${t.keywords}${t.page}`), ['x0', 'y0', 'x1', 'y1'])
})

test('searchPlan gives regions turns in proportion to their share', () => {
  const plan = searchPlan([search('A', 75, ['a1', 'a2', 'a3', 'a4', 'a5', 'a6']), search('B', 25, ['b1', 'b2']), search('Off', 0, ['z'])], 1)
  const firstFour = plan.slice(0, 4).map((t) => t.search.region)
  assert.deepEqual(firstFour.sort(), ['A', 'A', 'A', 'B'])
  assert.equal(plan.length, 8)
  assert.ok(!plan.some((t) => t.search.region === 'Off'))
})

test('quotas split slots by share and always add up', () => {
  assert.deepEqual(Object.fromEntries(quotas(new Map([['A', 35], ['B', 15], ['C', 15], ['D', 35]]), 100)), { A: 35, B: 15, C: 15, D: 35 })
  const q = quotas(new Map([['A', 1], ['B', 1], ['C', 1]]), 10)
  assert.equal([...q.values()].reduce((a, b) => a + b, 0), 10)
})

const job = (id: string, region: string, score: number) => ({ id, region, score, title: id, company: 'x', location: '', firstSeen: '', status: 'pending' }) as StoredJob

test('pickJobs honours quotas, then fills free slots with the best of the rest', () => {
  const jobs = [job('a1', 'A', 90), job('a2', 'A', 80), job('a3', 'A', 70), job('b1', 'B', 10), job('off', 'Gone', 99)]
  // A and B get 2 slots each; B has only one job, so its free slot goes to A's next best.
  assert.deepEqual(pickJobs(jobs, new Map([['A', 50], ['B', 50]]), 4).map((j) => j.id), ['a1', 'a2', 'a3', 'b1'])
  // With 2 slots, B's quota keeps its weak job in.
  assert.deepEqual(pickJobs(jobs, new Map([['A', 50], ['B', 50]]), 2).map((j) => j.id), ['a1', 'b1'])
})
