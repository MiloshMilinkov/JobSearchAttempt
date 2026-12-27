import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import type { Settings } from '../src/types.ts'

// Runs the real app server in an empty folder, without a window. No test starts a search, so nothing goes to LinkedIn.
const root = join(import.meta.dirname, '..')
let dir: string
let app: ChildProcess
let origin: string
let token: string

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'jobsearch-app-'))
  mkdirSync(join(dir, 'src/ui'), { recursive: true })
  cpSync(join(root, 'config.json'), join(dir, 'config.json'))
  cpSync(join(root, 'src/ui/index.html'), join(dir, 'src/ui/index.html'))
  app = spawn(process.execPath, [join(root, 'src/app.ts'), '--no-window'], { cwd: dir, stdio: ['ignore', 'pipe', 'inherit'] })
  const [line] = (await once(app.stdout!, 'data')) as [Buffer]
  const url = new URL(line.toString().trim())
  origin = url.origin
  token = url.searchParams.get('t')!
})
after(async () => {
  app.kill()
  await once(app, 'exit')
  rmSync(dir, { recursive: true, force: true })
})

const call = async (method: string, path: string, body?: unknown) => {
  const res = await fetch(origin + path, { method, headers: { 'x-token': token }, body: body === undefined ? undefined : JSON.stringify(body) })
  return { status: res.status, data: (await res.json()) as any }
}

test('the server refuses callers without the token', async () => {
  for (const path of ['/', '/?t=wrong', '/api/state', '/api/events?t=wrong']) assert.equal((await fetch(origin + path)).status, 403, path)
})

test('the page gets its token and loads nothing from outside', async () => {
  const res = await fetch(`${origin}/?t=${token}`)
  const html = await res.text()
  assert.ok(html.includes(`'${token}'`) && !html.includes('__TOKEN__'))
  assert.match(res.headers.get('content-security-policy') ?? '', /default-src 'self'/)
  assert.doesNotMatch(html, /(?:src|href)="https?:/)
})

test('settings are cleaned, saved to disk and checked for what is missing', async () => {
  const { data: state } = await call('GET', '/api/state')
  assert.equal(state.problem.field, 'titles')
  assert.equal(state.catalog.limits.locations, 12)
  assert.deepEqual(state.catalog.ranges.maxMinutes, [1, 600])
  assert.equal((await call('POST', '/api/start')).status, 400)

  const change: Partial<Settings> = { ...state.settings, titles: ['QA Engineer'], maxMinutes: 9999 }
  const { data } = await call('PUT', '/api/settings', change)
  assert.equal(data.problem.field, 'locations')
  assert.equal(data.settings.maxMinutes, 600)
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'data/settings.json'), 'utf8')), data.settings)
})

test('opening something that is not there is an error, not a silent success', async () => {
  assert.equal((await call('POST', '/api/open', { target: 'file' })).status, 400)
  assert.equal((await call('POST', '/api/open', { target: 'job', id: '../x' })).status, 400)
})
