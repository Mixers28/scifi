// Accept geometry sources and verify the actual browser/Blender exports.
// This also produces a repeatable comparison of identical hardware mounted
// in two different places. Run at the project root after visual review.
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  cell,
  gridFit,
  decode,
  axes,
  faces,
  limit,
  pitch,
  reach,
  structure,
  slotsById,
  validGrid,
} from '../src/sol/grid.js'
import { blockMass } from '../src/sol/balance.js'
import { parts as catalogue, order, profile, trialState } from '../src/sol/yard.js'
import { Flight } from '../src/sol/flight.js'
import { readSave } from '../src/sol/campaign.js'
import { designs } from '../src/sol/ships.js'
import { sortie } from './sol-tour.js'
const root = 'game-dev/slices/freeform',
  ev = root + '/evidence/'
const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const accept = (path) => ({
  path,
  status: 'accepted',
  sha256: createHash('sha256').update(readFileSync(path)).digest('hex'),
})
const record = (file, data) => writeFileSync(file, JSON.stringify(data, null, 2) + '\n')
const rounded = (a) => Math.round(a * 1000) / 1000
const parts = []
function add(id, parent, motion, path, notes, extra = {}) {
  assert.ok(!parts.some((p) => p.id === id))
  assert.ok(!parent || parts.some((p) => p.id === parent))
  const item = {
    id,
    parent,
    motion,
    pivot: [0, 0, 0],
    axis: null,
    source: accept(path),
    references: [],
    notes,
    ...extra,
  }
  parts.push(item)
  return item
}
add(
  'lattice',
  null,
  'fixed',
  'src/sol/grid.js',
  'The core is implicit at cell zero. Neighbors meet at the centers of their shared faces.',
  {
    references: [
      'Supplied Drone Carrier sheet, orbital assembly and carrier variants',
      'Original Orbital Vanguard equipment and shipyard',
    ],
    pitch,
    limit,
    reach,
    ports: axes.map((v, i) => ({ face: faces[i], center: v.map((q) => (q * pitch) / 2), axis: v })),
    dependencies: [
      'src/sol/drafting.js',
      'src/sol/yard.js',
      'src/sol/balance.js',
      'src/sol/ships.js',
      'src/sol/projection.js',
      'src/sol/foundry.js',
      'src/sol/forge3d.js',
      'src/sol/snapView.js',
      'src/sol/widgetHull.js',
      'src/sol/modules3d.js',
      'src/sol/volume.js',
      'src/sol/lite.js',
      'src/sol/glb.js',
    ].map(accept),
  },
)
const descriptions = {
  structure: 'Fixed when the hull is assembled.',
  engine: 'Exhaust extends along the facing direction. The nozzle stays fixed to its mount.',
  gun: 'Turrets track live targets from this module and recoil along the barrel axis.',
  bay: 'Rigid housing with a flight exit at the active face.',
  power: 'Fixed during flight. Roll or turn in the yard to align panels.',
  extra: 'Rigid equipment. Moves with the connected hull.',
}
for (const [k, group] of Object.entries(slotsById)) {
  const def = structure[k] || catalogue[k]
  const anchor = k === 'bridge'
  add(
    'module-' + k,
    'lattice',
    anchor ? 'fixed' : group === 'gun' ? 'aim and recoil' : 'snap and separate',
    'src/sol/modules3d.js',
    descriptions[group],
    {
      item: k,
      group,
      definition: def,
      mass: blockMass(cell(k), catalogue),
      orientations: anchor ? 1 : 24,
      axis: anchor ? null : [1, 0, 0],
      references: [accept('assets/foundry/' + k + '.webp')],
      origin: 'Rigid group origin at cell center. Position measured from command core.',
    },
  )
}
const state = readSave(readFileSync('examples/07-Shipyard.json', 'utf8'))
delete state.yard
const ref = structuredClone(state)
const tested = read(ev + 'foundry-blender.json')
const proof = read(ev + 'foundry-scenes.json')
const browser = { ...read(ev + 'foundry-models.json'), ...read(ev + 'foundry-journey.json') }
const film = read(ev + 'film.json')
const source = accept('dist/index.html')
assert.equal(film.game, source.sha256)
assert.equal(tested.length, 6)
const shipResults = []
for (const record of tested) {
  const { name } = record
  const stem = 'models/foundry/' + name,
    fit = read(stem + '.ovhull')
  const file = accept(stem + '.glb')
  assert.deepEqual(fit, name === 'Pathfinder' ? film.plan : designs.find((f) => f.name === name))
  assert.ok(validGrid(fit))
  assert.equal(file.sha256, record.sha256)
  assert.equal(file.sha256, browser[name].digest)
  const cells = decode(fit.grid)
  const notes = proof.ships.find((s) => s.name === name)
  assert.equal(notes.animated_modules, cells.length - 1)
  const bill = order(state, null, fit),
    spec = profile(state, fit)
  assert.equal(bill.error, '')
  const trial = trialState(state, null, fit)
  const { g, counts } = sortie(trial, 'trial')
  assert.equal(g.phase, 'victory', name)
  assert.deepEqual(state, ref)
  const instance = (c) => ({
    part: 'module-' + c.k,
    cell: [c.x, c.y, c.z],
    face: faces[c.d % 6],
    roll_deg: Math.floor(c.d / 6) * 90,
  })
  const stats = {
    name,
    count: cells.length,
    length: record.nominal_m,
    dimensions: record.grid.map((x) => x * pitch),
    price: { alloy: bill.alloy, cores: bill.cores, days: bill.days },
    draw: spec.draw,
    supply: spec.supply,
    weapons: spec.grid.guns.length,
    engines: spec.grid.engines.length,
    bays: spec.grid.bays.length,
    fighters: spec.fighters,
    bonus_per_deposit: spec.mining,
    hull: spec.hull,
    mass: spec.mass,
    thrust: Math.round(spec.thrust),
    trim_pct: rounded(spec.grid.trim * 100),
    offset_m: rounded(spec.grid.offset * pitch),
    turn_pct: Math.round(spec.grid.turn * 100),
    seconds: rounded(g.elapsed),
    outcome: g.phase,
    events: counts,
  }
  shipResults.push(stats)
  add(
    'ship-' + name.toLowerCase(),
    'lattice',
    'rigid assembly',
    file.path,
    'Static glTF with named origins for every part. The Blender scene animates parent transforms.',
    {
      name,
      blueprint: accept(stem + '.ovhull'),
      triangles: record.triangles,
      meshes: record.meshes,
      references: notes.renders.map((n) => accept(ev + n)),
      layout: cells.map(instance),
      stats,
    },
  )
}
add(
  'assembly-study',
  null,
  'six-second assembly cycle',
  'models/foundry/Orbital-Vanguard-Foundry.blend',
  'Frames 1 and 130 show the assembled hull. Frame 60 places the modules at 1.62 times their rest offsets.',
  {
    references: [
      accept('tools/check-foundry-glb.py'),
      accept('tools/check-foundry-scenes.py'),
      accept(ev + 'foundry-scenes.json'),
    ],
  },
)
assert.equal(parts.at(-1).source.sha256, proof.sha256)
const comparison = []
for (const lateral of [0, 1]) {
  const cells = [
    cell(),
    cell('hull', 0, 0, 1),
    cell('hull', 0, 0, -1),
    cell('solar', 0, 1, 0, 2),
    cell('mixed', 0, -1, 0, 3),
    cell('battery', -1),
    cell('main', 1, 0, lateral, 1),
  ]
  const plan = gridFit({ name: lateral ? 'Outboard' : 'Axial', paint: 0 }, cells)
  const bill = order(state, null, plan)
  assert.equal(bill.error, '')
  const trial = trialState(state, null, plan)
  const log = (y) => {
    const g = new Flight(trial, 'free')
    g.steering[y ? 'y' : 'x'] = 1
    for (let i = 0; i < 18; i++) g.tick()
    const { vx, vy, angle } = g.ship
    return { vx: rounded(vx), vy: rounded(vy), angleDegrees: rounded((angle * 180) / Math.PI) }
  }
  const spec = profile(state, plan)
  comparison.push({
    name: plan.name,
    engine: [1, 0, lateral],
    plan,
    alloy: bill.alloy,
    mass: spec.mass,
    offset_m: rounded(spec.grid.offset * pitch),
    trim_pct: rounded(100 * spec.grid.trim),
    moment: rounded(spec.grid.moment),
    thrust: rounded(spec.thrust),
    ahead: log(false),
    turn: log(true),
  })
}
const [a, b] = comparison
assert.equal(a.alloy, b.alloy)
assert.equal(a.mass, b.mass)
assert.ok(b.offset_m > a.offset_m && b.ahead.vx < a.ahead.vx && b.turn.angleDegrees < a.turn.angleDegrees)
assert.deepEqual(state, ref)
record(ev + 'trials.json', {
  source,
  setup:
    'Fresh Neptune workshop with no prior purchases. Identical grade 3 weapon trials. The automated pilot gives orders every half second. No escort.',
  ships: shipResults,
  comparison_setup:
    'Fresh free flight for each input. Apply forward or lateral thrust for 18 ticks at 60 Hz. Only the engine position changes. Speed uses simulation units per second.',
  comparison,
})
record(root + '/parts.json', {
  schema_version: 1,
  author: 'Orbital Vanguard project, procedural geometry and original gameplay code',
  provenance:
    'Player supplied carrier diagram as visual direction. Existing game meshes and textures plus procedural fittings, rendered without external generation. See assets/NOTICE.txt for the sky.',
  coordinates:
    'Origin at command core. Separate layout and node transforms. Bow -X, top +Y, port +Z. Blender uses (x,-z,y) in metres. Every hull group is a direct child of the vessel.',
  parts,
})
console.log(parts.length, 'records,', shipResults.length, 'flight trials.')
console.table(
  shipResults.map(({ name, count, price, seconds, thrust, turn_pct }) => ({
    name,
    count,
    alloy: price.alloy,
    cores: price.cores,
    thrust,
    turn_pct,
    seconds,
  })),
)
console.table(
  comparison.map(({ name, mass, offset_m, trim_pct, ahead, turn }) => ({
    name,
    mass,
    offset_m,
    trim_pct,
    speed: ahead.vx,
    turn: turn.angleDegrees,
  })),
)
