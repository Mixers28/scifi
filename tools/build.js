import { build } from 'esbuild'
import { readdirSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs'
const read = (p) => readFileSync(p, 'utf8')
const data = (path, type) => 'data:' + type + ';base64,' + readFileSync(path).toString('base64')
const library = { crew: data('assets/pilots/crew.webp', 'image/webp') }
for (const file of [
  'earth.png',
  'foe4.webp',
  ...Array.from({ length: 4 }, (_, i) => ['hero', 'unit', 'card'].map((use) => use + i + '.webp')).flat(),
]) {
  const path = 'assets/' + file
  library[file.split('.')[0]] = data(path, 'image/' + file.split('.')[1])
}
for (const f of readdirSync('assets/worlds').sort())
  if (f.endsWith('.webp')) library['world_' + f.slice(0, -5)] = data('assets/worlds/' + f, 'image/webp')
for (const f of readdirSync('assets/surfaces').sort())
  if (f.endsWith('.webp')) library['terrain_' + f.slice(0, -5)] = data('assets/surfaces/' + f, 'image/webp')
for (const file of readdirSync('assets/blueprints').sort()) {
  if (file.endsWith('.webp'))
    library['plan_' + file.slice(0, -5)] = data('assets/blueprints/' + file, 'image/webp')
}
for (const file of readdirSync('assets/foundry').sort()) {
  if (file.endsWith('.webp'))
    library['part_' + file.slice(0, -5)] = data('assets/foundry/' + file, 'image/webp')
}
const fontFiles = {
  Space: '@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal',
  Oxanium: '@fontsource-variable/oxanium/files/oxanium-latin-wght-normal',
  Orbitron: '@fontsource/orbitron/files/orbitron-latin-900-normal',
  Plex: '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal',
}
let fonts = ''
for (const [name, file] of Object.entries(fontFiles)) {
  const src = data('node_modules/' + file + '.woff2', 'font/woff2')
  fonts +=
    '@font-face{font-family:' +
    name +
    ';src:url(' +
    src +
    ') format("woff2");font-weight:' +
    (name === 'Orbitron' ? '900' : name === 'Plex' ? '500' : '100 900') +
    ';font-display:swap}'
}
const licenses =
  read('assets/NOTICE.txt') +
  '\n' +
  ['three', ...Object.values(fontFiles).map((f) => f.split('/files/')[0])]
    .map((pkg) => pkg + '\n' + read('node_modules/' + pkg + '/LICENSE'))
    .join('\n\n')
const js = (
  await build({
    entryPoints: ['src/main.js'],
    bundle: true,
    write: false,
    minify: true,
    format: 'iife',
    target: 'es2020',
  })
).outputFiles[0].text
const html = read('src/index.html')
  .replace(
    '<!--CSS-->',
    () =>
      '<style>' +
      fonts +
      read('src/game.css') +
      read('src/sol/sol.css') +
      read('src/sol/panelStyle.css') +
      read('src/sol/sortieStyle.css') +
      read('src/sol/fireControl.css') +
      read('src/sol/yard.css') +
      read('src/sol/workshop.css') +
      read('src/sol/foundry.css') +
      read('src/sol/deck.css') +
      read('src/sol/cloud.css') +
      read('src/sol/air.css') +
      read('src/sol/wingBench.css') +
      read('src/sol/pilotRoom.css') +
      read('src/sol/navConsole.css') +
      read('src/sol/orbital.css') +
      read('src/sol/rings/rings.css') +
      read('src/sol/fleetDeck.css') +
      read('src/sol/recovery.css') +
      '</style>',
  )
  .replace(
    '<!--CODE-->',
    () =>
      '<script>const assets=' +
      JSON.stringify(library) +
      ';' +
      js.replaceAll('</script', '<\\/script') +
      '</script><script type="text/plain" id="licenses">' +
      licenses +
      '</script>',
  )
const out = process.env.OUT || 'dist'
mkdirSync(out, { recursive: true })
writeFileSync(out + '/index.html', html)
if (process.argv.includes('--rings')) {
  const expedition = html
    .replace('<body>', '<body data-rings>')
    .replace(
      '<title>Orbital Vanguard • Solar Campaign</title>',
      '<title>Orbital Vanguard • Into the Rings</title>',
    )
  writeFileSync(out + '/Into-the-Rings.html', expedition)
}
console.log(
  'Built ' +
    out +
    '/index.html • ' +
    Math.round(html.length / 1024) +
    ' KiB • ' +
    Object.keys(library).length +
    ' images',
)
