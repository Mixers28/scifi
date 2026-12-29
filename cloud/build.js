// Prepare a self-contained Worker checkout. The public game and the signed-in
// player both use the same Pages release. No account data goes into the build.
import { build } from 'esbuild'
import { copyFile, cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = fileURLToPath(new URL('.', import.meta.url))
if (!process.argv[2]) throw Error('Specify a Site checkout with .openai/hosting.json')
const out = resolve(process.argv[2])
const manifest = JSON.parse(await readFile(resolve(out, '.openai/hosting.json'), 'utf8'))
if (!manifest.project_id || manifest.d1 !== 'DB' || manifest.static)
  throw Error('Expected a Worker with a DB binding')
await mkdir(resolve(out, 'worker'), { recursive: true })
await build({
  entryPoints: [resolve(dir, 'worker.js')],
  outfile: resolve(out, 'worker/index.js'),
  bundle: true,
  platform: 'browser',
  format: 'esm',
  target: 'es2022',
})
await cp(resolve(dir, 'drizzle'), resolve(out, 'drizzle'), { recursive: true })
await writeFile(
  resolve(out, 'package.json'),
  JSON.stringify(
    {
      name: 'orbital-vanguard-cloud',
      private: true,
      type: 'module',
      scripts: { build: 'bash scripts/build.sh' },
    },
    null,
    2,
  ) + '\n',
)
await mkdir(resolve(out, 'scripts'), { recursive: true })
await copyFile(resolve(dir, 'build.sh'), resolve(out, 'scripts/build.sh'))
await writeFile(resolve(out, '.gitignore'), 'dist/\n.wrangler/\nnode_modules/\n')
