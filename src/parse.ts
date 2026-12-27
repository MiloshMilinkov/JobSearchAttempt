import { Text, type Element, type ParentNode } from 'domhandler'
import { existsOne, findAll, findOne, prepend, textContent } from 'domutils'
import { parseDocument } from 'htmlparser2'
import type { JobCard, JobDetail } from './types.ts'

const clean = (s: string) => s.replace(/\s+/g, ' ').trim()

const hasClass = (name: string) => (el: Element) => (el.attribs.class ?? '').split(/\s+/).includes(name)
const attrStarts = (name: string, prefix: string) => (el: Element) => (el.attribs[name] ?? '').startsWith(prefix)
/** Text of everything with this class under a node. */
const textOf = (root: ParentNode, className: string) => clean(textContent(findAll(hasClass(className), root)))

/** Parses the HTML fragment returned by the public jobs search endpoint. */
export function parseSearchCards(html: string): JobCard[] {
  const cards: JobCard[] = []
  for (const card of findAll(attrStarts('data-entity-urn', 'urn:li:jobPosting:'), parseDocument(html))) {
    const id = card.attribs['data-entity-urn']!.split(':').pop()!
    const title = textOf(card, 'base-search-card__title')
    if (!/^\d+$/.test(id) || !title) continue
    cards.push({
      id,
      title,
      company: textOf(card, 'base-search-card__subtitle'),
      location: textOf(card, 'job-search-card__location'),
      postedAt: findOne((el) => el.name === 'time', card)?.attribs.datetime || undefined,
    })
  }
  return cards
}

const BLOCKS = new Set(['br', 'p', 'li', 'div'])

/** Parses the public job posting page. */
export function parseJobDetail(html: string): JobDetail {
  const page = parseDocument(html)
  const criteria = new Map<string, string>()
  for (const item of findAll(hasClass('description__job-criteria-item'), page)) {
    const key = textOf(item, 'description__job-criteria-subheader')
    if (key) criteria.set(key, textOf(item, 'description__job-criteria-text'))
  }

  let easyApply: boolean | undefined
  if (existsOne((el) => el.attribs['data-tracking-control-name'] === 'public_jobs_apply-link-onsite', page)) easyApply = true
  else if (existsOne(attrStarts('data-tracking-control-name', 'public_jobs_apply-link-offsite'), page)) easyApply = false

  // Keep line breaks between blocks so the text stays readable for regexes.
  const markup = findOne(hasClass('show-more-less-html__markup'), page)
  if (markup) for (const block of findAll((el) => BLOCKS.has(el.name), markup)) prepend(block, new Text('\n'))
  return {
    description: markup ? textContent(markup).replace(/[ \t\u00a0]+/g, ' ').replace(/\n\s*/g, '\n').trim() : '',
    seniority: criteria.get('Seniority level'),
    employmentType: criteria.get('Employment type'),
    easyApply,
  }
}
