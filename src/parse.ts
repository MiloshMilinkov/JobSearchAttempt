import * as cheerio from 'cheerio/slim'
import type { JobCard, JobDetail } from './types.ts'

const clean = (s: string) => s.replace(/\s+/g, ' ').trim()

/** Parses the HTML fragment returned by the public jobs search endpoint. */
export function parseSearchCards(html: string): JobCard[] {
  const $ = cheerio.load(html)
  const cards: JobCard[] = []
  $('[data-entity-urn^="urn:li:jobPosting:"]').each((_, el) => {
    const card = $(el)
    const id = card.attr('data-entity-urn')!.split(':').pop()!
    const title = clean(card.find('.base-search-card__title').text())
    if (!/^\d+$/.test(id) || !title) return
    cards.push({
      id,
      title,
      company: clean(card.find('.base-search-card__subtitle').text()),
      location: clean(card.find('.job-search-card__location').text()),
      postedAt: card.find('time').attr('datetime') || undefined,
    })
  })
  return cards
}

/** Parses the public job posting page. */
export function parseJobDetail(html: string): JobDetail {
  const $ = cheerio.load(html)
  const criteria = new Map<string, string>()
  $('.description__job-criteria-item').each((_, el) => {
    const key = clean($(el).find('.description__job-criteria-subheader').text())
    const value = clean($(el).find('.description__job-criteria-text').text())
    if (key) criteria.set(key, value)
  })

  let easyApply: boolean | undefined
  if ($('[data-tracking-control-name="public_jobs_apply-link-onsite"]').length) easyApply = true
  else if ($('[data-tracking-control-name^="public_jobs_apply-link-offsite"]').length) easyApply = false

  // Keep line breaks between blocks so the text stays readable for regexes.
  const markup = $('.show-more-less-html__markup').first()
  markup.find('br, p, li, div').before('\n')
  return {
    description: markup.text().replace(/[ \t ]+/g, ' ').replace(/\n\s*/g, '\n').trim(),
    seniority: criteria.get('Seniority level'),
    employmentType: criteria.get('Employment type'),
    easyApply,
  }
}
