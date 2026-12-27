import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { Client } from '../src/linkedin.ts'

const realFetch = globalThis.fetch
afterEach(() => void (globalThis.fetch = realFetch))

/** Answers each request with the next status; the last one repeats. */
function respond(...statuses: number[]) {
  globalThis.fetch = async () => new Response('page', { status: statuses.length > 1 ? statuses.shift() : statuses[0] })
}

test('Client waits and retries when LinkedIn refuses, and slows down', async () => {
  respond(429, 200)
  const messages: string[] = []
  const client = new Client(2, { backoffMs: [1, 1], onBlocked: (m) => messages.push(m) })
  assert.equal(await client.get('https://example.test/'), 'page')
  assert.deepEqual([client.requests, client.blocked, client.delayMs], [2, 1, 3])
  assert.match(messages[0] ?? '', /limiting requests/)
})

test('Client gives up on a missing page at once and on a blocked one after the last wait', async () => {
  respond(404)
  const gone = new Client(0, { backoffMs: [1, 1] })
  assert.equal(await gone.get('https://example.test/'), undefined)
  assert.equal(gone.requests, 1)

  respond(429)
  const blocked = new Client(0, { backoffMs: [1, 1] })
  assert.equal(await blocked.get('https://example.test/'), undefined)
  assert.equal(blocked.requests, 3)
})

test('Client stops waiting when the run is stopped', async () => {
  respond(429)
  const stop = new AbortController()
  const client = new Client(0, { signal: stop.signal, backoffMs: [60_000], onBlocked: () => stop.abort() })
  assert.equal(await client.get('https://example.test/'), undefined)
  assert.equal(client.requests, 1)
})
