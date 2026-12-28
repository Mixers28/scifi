// Equipment identity, transform origins and accepted asset provenance.
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { modules, sockets, frameCost, order } from '../src/sol/yard.js'
import { anchors, gunSeats, extraSeats } from '../src/sol/fittings.js'
import { fleet } from '../src/fleet.js'
import { hullPlans } from '../src/sol/atlas.js'
import { readSave } from '../src/sol/campaign.js'

const root = 'game-dev/slices/shipyard'
const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const accepted = (path) => ({
  status: 'accepted',
  path,
  sha256: createHash('sha256').update(readFileSync(path)).digest('hex'),
})
const parts = []
function part(id, parent, path, motion, notes, extra = {}) {
  const data = {
    id,
    parent,
    motion,
    pivot: [0, 0, 0],
    axis: null,
    source: accepted(path),
    references: [],
    notes,
    ...extra,
  }
  assert.ok(!parent || parts.some((p) => p.id === parent))
  assert.ok(!parts.some((p) => p.id === id))
  parts.push(data)
  return data
}
const origin = 'Player’s Drone Carrier sheet, variants 1 to 4 and orbital assembly'
const workshop = read(root + '/evidence/workshop.json')
const imported = read(root + '/evidence/blender.json')
const designs = read('examples/ships.json')
const game = readSave(readFileSync('examples/07-Shipyard.json', 'utf8'))
part(
  'keel',
  null,
  'src/model.js',
  'fixed',
  'Procedural carrier frames. Hull proportions, decks, trusses and arrays follow the supplied reference.',
  { references: [origin] },
)
for (const [i, f] of fleet.entries()) {
  const p = part('frame-' + i, 'keel', 'models/' + f.name + '.glb', 'fixed', f.name + ' standard hull.', {
    name: f.name,
    length_m: f.length,
    frame_cost: frameCost(i),
    prerequisite: hullPlans[i].need,
    references: [origin, 'tools/export-fleet.js'],
  })
  p.mounts = { ...anchors[i], gun: gunSeats[i], extra: [extraSeats[i], 0, 0] }
}
for (const socket of sockets) {
  part(
    socket.id,
    'keel',
    'src/sol/fittings.js',
    'fixed',
    socket.name + ' mounting group. Frame-specific guides are in mounts.',
    { standard: socket.standard, references: [origin] },
  )
  for (const { id, slot, ...definition } of modules.filter((m) => m.slot === socket.id)) {
    part(
      'module-' + id,
      slot,
      'src/sol/fittings.js',
      id === 'bare' ? 'fixed' : 'linear',
      'Moves as a rigid subassembly along its assembly guide. Per-frame group pivots are recorded in the exported designs.',
      {
        item: id,
        definition,
        references: ['src/sol/yard.js', 'src/sol/assembly.js', 'src/sol/construction.js'],
      },
    )
  }
}
part(
  'assembly',
  'keel',
  'src/sol/assembly.js',
  'linear',
  'Group offsets and hit testing for separated and isolated parts.',
)
part(
  'assembly-drones',
  'assembly',
  'src/sol/construction.js',
  'path',
  'Two maintenance craft, animated tools, weld sparks and engine flares. Full WebGL view only.',
)
part(
  'compact',
  'keel',
  'src/sol/miniature.js',
  'fixed',
  'Simplified 3D builder and flight models for the compact and software paths.',
)
part(
  'viewer',
  'keel',
  'src/sol/yardView.js',
  'orbit',
  'Drag, zoom, projected attachment points, selection and construction timing.',
)
part(
  'sky',
  null,
  'assets/worlds/galaxy.webp',
  'fixed',
  'Solar System Scope sky map adapted with additional stars, CC BY 4.0.',
  { references: ['assets/NOTICE.txt', 'tools/worlds.js'] },
)
const reports = ['models', 'artist', 'shared'].map(
  (s) => read(root + '/evidence/yard-' + s + '.json').results,
)
// Three's exporter finishes the two hull decal images asynchronously.
// The two PNGs are identical. An export may refer to them in reverse order.
// For this one case, prove that swapping just these two equivalent references
// reproduces the browser export byte for byte. Do not ignore other changes.
function checkExport(data, originalHash, exported) {
  assert.equal(data.length, exported.bytes)
  if (originalHash === exported.sha256) return 'identical'
  const headSize = data.readUInt32LE(12)
  const binary = data.subarray(28 + headSize)
  const doc = JSON.parse(data.subarray(20, 20 + headSize))
  assert.equal(doc.images.length, 2)
  const [a, b] = doc.images
  assert.equal(a.mimeType, 'image/png')
  assert.equal(a.mimeType, b.mimeType)
  function decal(id) {
    const { byteOffset = 0, byteLength } = doc.bufferViews[id]
    return binary.subarray(byteOffset, byteOffset + byteLength)
  }
  assert.ok(decal(a.bufferView).length > 0)
  assert.ok(decal(a.bufferView).equals(decal(b.bufferView)))
  const previous = a.bufferView
  a.bufferView = b.bufferView
  b.bufferView = previous
  const candidate = Buffer.from(data)
  const revised = Buffer.from(JSON.stringify(doc))
  assert.ok(headSize >= revised.length && headSize - revised.length <= 3)
  revised.copy(candidate, 20)
  assert.equal(createHash('sha256').update(candidate).digest('hex'), exported.sha256)
  return 'identical after exchanging references to the two identical decal PNGs'
}
for (const fit of designs) {
  const path = 'models/shipyard/' + fit.name + '.glb',
    data = readFileSync(path)
  assert.equal(data.readUInt32LE(8), data.length)
  const gltf = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)))
  const ship = gltf.nodes.find((n) => n.extras?.vessel)
  const pivots = ship.children
    .filter((i) => gltf.nodes[i].children)
    .map((i) => {
      const n = gltf.nodes[i]
      return {
        name: n.name,
        socket: n.extras?.socket ?? null,
        pivot: n.translation ?? [0, 0, 0],
        children: n.children.length,
      }
    })
  const k = ship.extras.kit
  for (const key in fit) assert.equal(k[key], fit[key], key)
  const entry = imported.find((row) => row.name === fit.name)
  const scene = workshop.ships.find((row) => row.name === fit.name)
  const exported = reports.find((q) => q[fit.name])[fit.name]
  const bill = order(game, null, fit)
  assert.equal(bill.error, '')
  assert.equal(entry.triangles, scene.triangles)
  const p = part(
    'ship-' + fit.name.toLowerCase(),
    'frame-' + fit.frame,
    path,
    'fixed',
    'Exported from the browser. Full scale in metres with transform parents for grouped parts.',
    {
      references: ['src/sol/glb.js', 'examples/ships.json'],
      kit: k,
      mesh_count: entry.meshes,
      triangles: entry.triangles,
      scale: ship.scale,
      extents_m: entry.dimensions,
      mount_pivots: pivots,
      bearing_axis: [0, 1, 0],
      alloy_first_build: bill.alloy,
      cores_first_build: bill.cores,
      previews: scene.images,
    },
  )
  assert.equal(p.source.sha256, entry.sha256)
  p.repeat_export = { sha256: exported.sha256, comparison: checkExport(data, p.source.sha256, exported) }
}
const blend = part(
  'workshop',
  null,
  'models/shipyard/Orbital-Vanguard-Shipyard.blend',
  'keyframes',
  'Eight centered scenes. Keyed locations and cameras separate and reassemble each ship over six seconds.',
  { references: ['tools/yard-workshop.py', 'tools/orbital_studio.py'] },
)
assert.equal(blend.source.sha256, workshop.sha256)
const record = {
  schema_version: 1,
  coordinates:
    'Mating guides are in carrier coordinates before scale. For each GLB apply the root scale to group origins. Positive Y is up in glTF and positive Z in Blender. The bow is negative X.',
  parts,
  inputs: [
    'src/sol/yard.js',
    'src/sol/campaign.js',
    'src/sol/flight.js',
    'src/sol/shipyard.js',
    'src/sol/glb.js',
    'src/sol/workshop.js',
    'src/sol/workshop.css',
    'examples/07-Shipyard.json',
    ...designs.map(({ name }) => `assets/blueprints/${name.toLowerCase()}.webp`),
    'tools/yard-workshop.py',
    'tools/orbital_studio.py',
    'examples/ships.json',
    'assets/NOTICE.txt',
    'game-dev/slices/sol/planet-inputs.sha256',
  ].map(accepted),
}
writeFileSync(root + '/parts.json', JSON.stringify(record, null, 2) + '\n')
console.log(parts.length, 'records,', designs.length, 'browser exports and', modules.length, 'modules.')
