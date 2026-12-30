import { catalog } from './widget-catalog.js'
import { build, transform } from 'esbuild'
import {
  readFileSync as file,
  readdirSync as ls,
  writeFileSync as write,
  mkdirSync as mkdir,
} from 'node:fs'
// Chromium embeds a duplicate sRGB profile on every canvas export. WebP
// defaults to sRGB without a profile. Preserve other profiles and leave
// the compressed image and alpha payloads untouched.
function inlineSprite(bytes) {
  if (bytes.toString('ascii', 12, 16) !== 'VP8X' || bytes.toString('ascii', 30, 34) !== 'ICCP') return bytes
  const size = bytes.readUInt32LE(34)
  const end = 38 + size + (size % 2)
  if (
    end >= bytes.length ||
    !bytes.subarray(38, 38 + size).includes(Buffer.from([0, 115, 0, 82, 0, 71, 0, 66]))
  )
    return bytes
  const packed = Buffer.concat([bytes.subarray(0, 30), bytes.subarray(end)])
  packed[20] &= ~0x20
  packed.writeUInt32LE(packed.length - 8, 4)
  return packed
}
const assets = {}
for (const name of ls('assets/snap').sort()) {
  // Other small disks are drawn in widgetWorlds. No external requests.
  if (!/^world_(earth|luna|saturn|galaxy)\.webp$/.test(name)) continue
  assets[name.slice(0, -5)] = inlineSprite(file('assets/snap/' + name)).toString('base64')
}
const main = (
  await build({
    entryPoints: ['src/sol/widget.js'],
    bundle: true,
    format: 'iife',
    write: false,
    minify: true,
    // Only ephemeral simulation and view properties, in this single bundle.
    // Never shorten a save field, DOM API or property accessed via a string.
    // In particular, Fire control looks up ship, wing and target by name.
    mangleProps:
      /^(airborne|altHold|altitude|angle|assistBurn|attitudeJets|beamTimer|behind|boarded|boostDelay|boostRate|boosting|bump|captured|charge|clearance|closing|collected|craft|debris|derelict|dest|destroyMissile|direct|elapsed|enemies|event|flightPath|flip|formation|framing|gunTimer|hazard|human|humans|impacts|inertial|intercepts|jammed|job|jobs|lateral|launchPitch|marked|maxShield|missiles|omega|particles|phase|pilotReport|pitch|pitchJet|pitchRate|prediction|priority|revision|rocks|rounds|sections|since|slide|stats|steering|supportTimer|swarm|targetVelocity|throttle|torque|velocity|viewAngle|volleys|volume|acceleration|armed|available|corrections|coastTrack|diverted|endDay|entrySpeed|epoch|facing|flight|inSpeed|initial|manual|mismatch|nodes|original|outSpeed|pass|practice|propagate|remaining|replot|settled|sourcesAt|struck|track|untilBurn|untilFlip|point|lost|combat|fleetId|fighters|inertialView|field|sample|orbits|objective|steeringRate|coasting|derelicts|trail|near|advance|muzzle|trails|plume|terrain|sourceId|cooldownSeconds|goal|launchTimer|magazine|orderBlock|recalled)$/,

    legalComments: 'none',
    target: 'es2020',
    charset: 'utf8',
  })
).outputFiles[0].text
const js = catalog(main)
const css = (await transform(file('src/sol/widget.css', 'utf8'), { loader: 'css', minify: true })).code
const output = file('src/sol/widget.html', 'utf8')
  .replace('<!--STYLE-->', () => '<style>' + css + '</style>')
  .replace(
    '<!--SCRIPT-->',
    () =>
      '<script>(()=>{const assets=' +
      JSON.stringify(assets) +
      // Store the common data URL prefix just once in the offline fragment.
      ';for(const k of Object.keys(assets))assets[k]="data:image/webp;base64,"+assets[k];' +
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
