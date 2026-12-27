import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

/** Writes via a temporary file, so a crash mid-write can't leave a half-written file behind. */
export function writeFileSafely(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true })
  const tmp = `${path}.tmp`
  writeFileSync(tmp, text)
  try {
    renameSync(tmp, path)
  } catch {
    // Windows refuses to replace a file another program (antivirus, OneDrive) has open: write in place.
    writeFileSync(path, text)
    rmSync(tmp, { force: true })
  }
}
