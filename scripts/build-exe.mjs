// Builds JobSearch.exe: bundle the app with esbuild, wrap it in a Node single
// executable (SEA), and mark the exe as a Windows GUI program so no console opens.
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { build } from 'esbuild'

const root = join(import.meta.dirname, '..')
const out = join(root, 'build')
const exe = join(root, 'JobSearch.exe')
const run = (cmd, args) => execFileSync(cmd, args, { cwd: root, stdio: 'inherit' })

rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })

// 1. One CommonJS file (SEA entry points must be CommonJS).
await build({
  entryPoints: [join(root, 'src/app.ts')],
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'cjs',
  outfile: join(out, 'app.cjs'),
  external: ['node:sea'],
  legalComments: 'none',
  logLevel: 'warning',
})

// 2. SEA blob with the UI and default config as assets.
writeFileSync(
  join(out, 'sea-config.json'),
  JSON.stringify({
    main: join(out, 'app.cjs'),
    output: join(out, 'sea-prep.blob'),
    disableExperimentalSEAWarning: true,
    useCodeCache: false,
    assets: { 'ui.html': join(root, 'src/ui/index.html'), 'config.json': join(root, 'config.json') },
  }),
)
run(process.execPath, ['--experimental-sea-config', join(out, 'sea-config.json')])

// 3. Copy node.exe and inject the blob.
const tmp = join(out, 'JobSearch.exe')
copyFileSync(process.execPath, tmp)
run(process.execPath, [
  join(root, 'node_modules/postject/dist/cli.js'),
  tmp,
  'NODE_SEA_BLOB',
  join(out, 'sea-prep.blob'),
  '--sentinel-fuse',
  'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2',
])

// 4. PE header: Subsystem 3 (console) -> 2 (Windows GUI), so double-clicking opens no console window.
const buf = readFileSync(tmp)
const pe = buf.readUInt32LE(0x3c)
if (buf.toString('latin1', pe, pe + 4) !== 'PE\0\0') throw new Error('not a PE file')
const subsystem = pe + 24 + 68
if (buf.readUInt16LE(subsystem) !== 3) throw new Error(`unexpected subsystem ${buf.readUInt16LE(subsystem)}`)
buf.writeUInt16LE(2, subsystem)
writeFileSync(tmp, buf)

copyFileSync(tmp, exe)
console.log(`Built ${exe} (${(buf.length / 1e6).toFixed(0)} MB)`)
