import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseJobDetail, parseSearchCards } from '../src/parse.ts'

const card = (id: string, title: string) => `
  <li><div class="base-card base-search-card job-search-card" data-entity-urn="urn:li:jobPosting:${id}">
    <div class="base-search-card__info">
      <h3 class="base-search-card__title">
        ${title}
      </h3>
      <h4 class="base-search-card__subtitle"><a href="#"> Acme d.o.o. </a></h4>
      <div class="base-search-card__metadata">
        <span class="job-search-card__location"> Belgrade, Serbia </span>
        <time class="job-search-card__listdate" datetime="2026-12-07">1 day ago</time>
      </div>
    </div>
  </div></li>`

test('parseSearchCards reads id, title, company, location and date', () => {
  const cards = parseSearchCards(card('4496465701', '.NET Developer (C#)') + card('123456789', 'SQL Developer'))
  assert.equal(cards.length, 2)
  assert.deepEqual(cards[0], {
    id: '4496465701',
    title: '.NET Developer (C#)',
    company: 'Acme d.o.o.',
    location: 'Belgrade, Serbia',
    postedAt: '2026-12-07',
  })
})

test('parseSearchCards returns nothing for an empty page', () => {
  assert.deepEqual(parseSearchCards(''), [])
})

const detail = (applyControl: string) => `
  <button class="apply-button" data-tracking-control-name="${applyControl}">Apply</button>
  <div class="show-more-less-html__markup"><p>We build payments software.</p><ul><li>C# and .NET</li><li>SQL Server</li></ul></div>
  <ul>
    <li class="description__job-criteria-item">
      <h3 class="description__job-criteria-subheader">Seniority level</h3>
      <span class="description__job-criteria-text description__job-criteria-text--criteria"> Mid-Senior level </span>
    </li>
    <li class="description__job-criteria-item">
      <h3 class="description__job-criteria-subheader">Employment type</h3>
      <span class="description__job-criteria-text description__job-criteria-text--criteria"> Full-time </span>
    </li>
  </ul>`

test('parseJobDetail reads description, criteria and Easy Apply', () => {
  const d = parseJobDetail(detail('public_jobs_apply-link-onsite'))
  assert.equal(d.easyApply, true)
  assert.equal(d.seniority, 'Mid-Senior level')
  assert.equal(d.employmentType, 'Full-time')
  assert.match(d.description, /payments software\.\nC# and \.NET\nSQL Server/)
})

test('parseJobDetail marks company-site applications as not Easy Apply', () => {
  assert.equal(parseJobDetail(detail('public_jobs_apply-link-offsite_sign-up-modal')).easyApply, false)
  assert.equal(parseJobDetail('<div></div>').easyApply, undefined)
})

test('messy HTML: entities, comments, nested blocks, other urns and unclosed tags', () => {
  const cards = parseSearchCards(
    card('111111111', 'C#/.NET &lt;Dev&gt; <!-- hidden --> &amp; <i>more</i>') +
      card('not-a-number', 'Bad id') +
      card('222222222', '') +
      '<div data-entity-urn="urn:li:company:5">x</div>' +
      '<div data-entity-urn="urn:li:jobPosting:333333333"><h3 class="big base-search-card__title">Unclosed',
  )
  assert.deepEqual(cards.map((c) => [c.id, c.title]), [['111111111', 'C#/.NET <Dev> & more'], ['333333333', 'Unclosed']])
  assert.equal(cards[1]?.postedAt, undefined)

  const d = parseJobDetail('<div class="show-more-less-html__markup"><p>One<br>Two</p><ul><li>A&nbsp;&nbsp;<b>b</b></li></ul></div><div class="show-more-less-html__markup">Second</div>')
  assert.equal(d.description, 'One\nTwo\nA b')
})
