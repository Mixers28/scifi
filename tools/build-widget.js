import { build, transform } from 'esbuild'
import {
  readFileSync as file,
  readdirSync as ls,
  writeFileSync as write,
  mkdirSync as mkdir,
} from 'node:fs'
const assets = {}
for (const name of ls('assets/snap').sort()) {
  // Render ships from their plans and reuse the map's Earth for orbital views.
  if (!name.endsWith('.webp') || /^(unit|hero)\d/.test(name) || name === 'earth.webp') continue
  assets[name.slice(0, -5)] = 'data:image/webp;base64,' + file('assets/snap/' + name).toString('base64')
}
const js = (
  await build({
    entryPoints: ['src/sol/widget.js'],
    bundle: true,
    format: 'iife',
    write: false,
    minify: true,
    // Only ephemeral simulation and view properties, in this single bundle.
    // Never shorten a save field, DOM API or property accessed via a string.
    mangleProps:
      /^(airborne|altitude|angle|beamTimer|boarded|boostRate|captured|charge|collected|debris|derelict|destroyMissile|elapsed|enemies|gunTimer|human|humans|intercepts|jammed|launchPitch|marked|maxShield|missiles|particles|phase|priority|sections|since|stats|supportTimer|velocity|viewAngle)$/,

    legalComments: 'none',
    target: 'es2020',
    charset: 'utf8',
  })
).outputFiles[0].text
const css = (await transform(file('src/sol/widget.css', 'utf8'), { loader: 'css', minify: true })).code
const output = file('src/sol/widget.html', 'utf8')
  .replace('<!--STYLE-->', () => '<style>' + css + '</style>')
  .replace(
    '<!--SCRIPT-->',
    () =>
      '<script>(()=>{const assets=' +
      JSON.stringify(assets) +
      ';' +
      js.replaceAll('</script', '<\\/script') +
      '})();</script>',
  )
if (Buffer.byteLength(output) > 256 * 1024) throw Error('Embed too large: ' + Buffer.byteLength(output))
const target = process.env.OUT || 'page'
mkdir(target, { recursive: true })
write(target + '/orbital-vanguard.html', output)
console.log(
  Buffer.byteLength(output) + ' bytes · ' + js.length + ' JS · ' + Object.keys(assets).length + ' sprites',
)
