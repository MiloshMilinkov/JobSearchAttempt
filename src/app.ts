/*
 * JobSearchAttempt
 * Copyright (c) 2026 Miloš Milinkov. All rights reserved.
 * Proprietary. Free for personal use; copying, modification or distribution
 * without written permission is prohibited. See the LICENSE file.
 */
// Desktop app: a local server on 127.0.0.1 plus an Edge app window that shows the UI.
import { spawn, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { runSearch, type RunEvent, type RunStats, type RunSummary } from './engine.ts'
import { jobUrl } from './linkedin.ts'
import { DATA_DIR, loadBaseConfig, PATHS, readAppFile, SETTINGS_FILE } from './paths.ts'
import { LIST_LIMITS, loadSettings, normalizeSettings, NUMBER_LIMITS, saveSettings, settingsProblem, toRunConfig } from './settings.ts'

const LOG_FILE = join(DATA_DIR, 'app.log')
const INSTANCE_FILE = join(DATA_DIR, 'app.json')
/** UI state that is not a search choice: whether the first-run intro was closed. */
const UI_FILE = join(DATA_DIR, 'ui.json')
mkdirSync(DATA_DIR, { recursive: true })

function logError(where: string, err: unknown): void {
  try {
    appendFileSync(LOG_FILE, `${new Date().toISOString()} ${where}: ${(err as Error)?.stack ?? String(err)}\n`)
  } catch {
    // nowhere left to report it
  }
}
process.on('uncaughtException', (err) => logError('uncaught', err))
process.on('unhandledRejection', (err) => logError('unhandled rejection', err))

// ---------- window ----------

const EDGE = [
  join(process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)', 'Microsoft\\Edge\\Application\\msedge.exe'),
  join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Microsoft\\Edge\\Application\\msedge.exe'),
].find(existsSync)

/** Opens the UI in its own Edge window (own profile, so its process is ours), or the default browser. */
function openWindow(url: string): ChildProcess | undefined {
  if (EDGE) {
    const profile = join(process.env.LOCALAPPDATA ?? DATA_DIR, 'JobSearch', 'edge-profile')
    return spawn(EDGE, [`--app=${url}`, `--user-data-dir=${profile}`, '--window-size=1320,900', '--no-first-run', '--no-default-browser-check'], {
      stdio: 'ignore',
    })
  }
  openExternal(url)
  return undefined
}

/** Opens a URL or file with its default Windows program, without a shell. */
function openExternal(target: string): void {
  spawn('rundll32.exe', ['url.dll,FileProtocolHandler', target], { stdio: 'ignore', detached: true }).unref()
}

// ---------- single instance ----------

async function reuseRunningInstance(): Promise<boolean> {
  try {
    const { port, token } = JSON.parse(readFileSync(INSTANCE_FILE, 'utf8')) as { port: number; token: string }
    const res = await fetch(`http://127.0.0.1:${port}/api/ping`, { headers: { 'x-token': token }, signal: AbortSignal.timeout(1500) })
    if (!res.ok) return false
    openWindow(`http://127.0.0.1:${port}/?t=${token}`)
    return true
  } catch {
    return false
  }
}

// ---------- run state ----------

const base = loadBaseConfig()
let settings = loadSettings(SETTINGS_FILE, base)
let introSeen = (() => {
  try {
    return JSON.parse(readFileSync(UI_FILE, 'utf8')).introSeen === true
  } catch {
    return false
  }
})()
let run: { controller: AbortController; done: Promise<RunSummary> } | undefined
let stats: RunStats | undefined
let lastSummary: RunSummary | undefined
/** Why the last run broke off without a result, if it did. */
let runError: string | undefined
/** Events of the current or last run, replayed to a page that (re)connects. */
let history: RunEvent[] = []
const clients = new Set<ServerResponse>()

const stateEvent = (running = !!run) => ({ type: 'state' as const, running, error: runError })

function broadcast(event: RunEvent | ReturnType<typeof stateEvent>): void {
  if (event.type !== 'state' && event.type !== 'progress') {
    history.push(event)
    if (history.length > 2000) history = history.filter((e, i) => e.type === 'job' || i > history.length - 1000)
  }
  const data = `data: ${JSON.stringify(event)}\n\n`
  for (const res of clients) res.write(data)
}

function startRun(): string | undefined {
  if (run) return 'A search is already running.'
  const problem = settingsProblem(settings)
  if (problem) return problem.text
  const controller = new AbortController()
  history = []
  lastSummary = undefined
  runError = undefined
  stats = undefined
  // Announced first: the page clears its lists on it, and runSearch emits events before it returns.
  broadcast(stateEvent(true))
  const done = runSearch(toRunConfig(base, settings), PATHS, {
    signal: controller.signal,
    onEvent: (e) => {
      if (e.type === 'progress') stats = e.stats
      if (e.type === 'done') lastSummary = e.summary
      broadcast(e)
    },
  })
  run = { controller, done }
  done
    .catch((err) => {
      logError('run', err)
      runError = (err as Error).message
      broadcast({ type: 'log', level: 'error', text: `The search failed: ${runError}` })
    })
    .finally(() => {
      run = undefined
      broadcast(stateEvent())
    })
  return undefined
}

// ---------- HTTP ----------

const token = randomBytes(18).toString('hex')
let port = 0

const json = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  let size = 0
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > 100_000) throw new Error('body too large')
    chunks.push(chunk as Buffer)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  return text ? JSON.parse(text) : {}
}

const catalog = () => ({
  jobTitles: base.jobTitles,
  skills: base.skills.map((g) => ({ group: g.group, items: g.items.map((t) => t.label) })),
  skipWordSuggestions: base.skipWordSuggestions,
  locationSuggestions: base.locationSuggestions,
  levels: base.levels.map(({ id, label }) => ({ id, label })),
  languages: base.languages,
  presets: base.presets ?? [],
  limits: LIST_LIMITS,
  ranges: NUMBER_LIMITS,
  defaults: normalizeSettings(base.defaults, base),
})

const lightSummary = (s?: RunSummary) => s && { ...s, listed: s.listed.length }

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  // Only this machine, and only pages that know the per-launch token, may talk to the app.
  if (req.headers.host !== `127.0.0.1:${port}`) return json(res, 403, { error: 'forbidden' })
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`)

  if (url.pathname === '/' && req.method === 'GET') {
    if (url.searchParams.get('t') !== token) return json(res, 403, { error: 'forbidden' })
    const html = readAppFile('ui.html', 'src/ui/index.html').replace('__TOKEN__', token)
    res.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'content-security-policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'",
    })
    return void res.end(html)
  }

  const authed = req.headers['x-token'] === token || (url.pathname === '/api/events' && url.searchParams.get('t') === token)
  if (!authed) return json(res, 403, { error: 'forbidden' })

  switch (`${req.method} ${url.pathname}`) {
    case 'GET /api/ping':
      return json(res, 200, { ok: true })
    case 'GET /api/state':
      return json(res, 200, {
        catalog: catalog(),
        settings,
        problem: settingsProblem(settings),
        introSeen,
        running: !!run,
        stats,
        lastSummary: lightSummary(lastSummary),
        resultsDir: PATHS.resultsDir,
      })
    case 'PUT /api/settings': {
      if (run) return json(res, 409, { error: 'Settings are locked while a search runs.' })
      settings = normalizeSettings(await readBody(req), base)
      saveSettings(SETTINGS_FILE, settings)
      return json(res, 200, { settings, problem: settingsProblem(settings) })
    }
    case 'POST /api/intro-seen':
      introSeen = true
      writeFileSync(UI_FILE, JSON.stringify({ introSeen }) + '\n')
      return json(res, 200, { ok: true })
    case 'POST /api/start': {
      const error = startRun()
      return error ? json(res, 400, { error }) : json(res, 200, { ok: true })
    }
    case 'POST /api/stop':
      run?.controller.abort()
      return json(res, 200, { ok: true })
    case 'POST /api/open': {
      const body = (await readBody(req)) as { target?: string; id?: string }
      const file = lastSummary?.filePath
      if (body.target === 'folder') {
        mkdirSync(PATHS.resultsDir, { recursive: true })
        spawn('explorer.exe', file && existsSync(file) ? [`/select,${file}`] : [PATHS.resultsDir], { stdio: 'ignore', detached: true }).unref()
      } else if (body.target === 'file' && file) {
        if (!existsSync(file)) return json(res, 404, { error: 'The result file was moved or deleted.' })
        openExternal(file)
      } else if (body.target === 'job' && /^\d{6,}$/.test(body.id ?? '')) openExternal(jobUrl(body.id!))
      else return json(res, 400, { error: 'nothing to open' })
      return json(res, 200, { ok: true })
    }
    case 'GET /api/events': {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' })
      const replay = [stateEvent(), ...history, ...(stats ? [{ type: 'progress', stats }] : [])]
      res.write(replay.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''))
      clients.add(res)
      clearTimeout(idleTimer)
      req.on('close', () => {
        clients.delete(res)
        if (!clients.size) armIdleTimer()
      })
      return
    }
  }
  return json(res, 404, { error: 'not found' })
}

// ---------- lifetime ----------

let idleTimer: NodeJS.Timeout | undefined
/** Without an Edge process to watch, quit once no page has been connected for a while. */
function armIdleTimer(): void {
  clearTimeout(idleTimer)
  idleTimer = setTimeout(() => void shutdown(), 20_000)
}

let shuttingDown = false
async function shutdown(): Promise<void> {
  if (shuttingDown) return
  shuttingDown = true
  if (run) {
    run.controller.abort()
    await run.done.catch(() => {})
  }
  rmSync(INSTANCE_FILE, { force: true })
  process.exit(0)
}

async function main(): Promise<void> {
  if (await reuseRunningInstance()) process.exit(0)
  const server = createServer((req, res) => {
    handle(req, res).catch((err) => {
      logError(req.url ?? '', err)
      if (!res.headersSent) json(res, 500, { error: (err as Error).message })
    })
  })
  server.listen(0, '127.0.0.1', () => {
    port = (server.address() as AddressInfo).port
    writeFileSync(INSTANCE_FILE, JSON.stringify({ port, token, pid: process.pid }))
    const url = `http://127.0.0.1:${port}/?t=${token}`
    // --no-window: for testing, keep running without opening a window.
    if (process.argv.includes('--no-window')) return console.log(url)
    // Quit when no page has been connected for a while. Edge's own exit is not enough: when an
    // Edge with this profile already runs, the new process hands the window over and exits at once.
    const window = openWindow(url)
    armIdleTimer()
    window?.on('exit', () => {
      if (!clients.size) armIdleTimer()
    })
  })
}

main().catch((err) => {
  logError('startup', err)
  process.exit(1)
})
