import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { getAsset, isSea } from 'node:sea'
import type { Paths } from './engine.ts'
import type { BaseConfig } from './types.ts'

/** JobSearch.exe's folder when packaged, else the project folder (npm scripts run there). */
export const APP_ROOT = isSea() ? dirname(process.execPath) : process.cwd()
export const DATA_DIR = join(APP_ROOT, 'data')
export const SETTINGS_FILE = join(DATA_DIR, 'settings.json')

export const PATHS: Paths = {
  resultsDir: join(APP_ROOT, 'JobSearchResult'),
  storeFile: join(DATA_DIR, 'jobs.json'),
  appliedFile: join(DATA_DIR, 'applied.txt'),
}

/** Reads a file next to the exe (or in the project), falling back to the copy bundled into the exe. */
export function readAppFile(name: string, devPath = name): string {
  const local = join(APP_ROOT, devPath)
  if (existsSync(local)) return readFileSync(local, 'utf8')
  if (isSea()) return getAsset(name, 'utf8')
  throw new Error(`Missing ${local}`)
}

export const loadBaseConfig = (): BaseConfig => JSON.parse(readAppFile('config.json')) as BaseConfig
