// Rebuild the assembly record and run the same hit on two otherwise identical hulls.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import {
  axes,
  faces,
  pitch,
  cell,
  positionId,
  limit,
  reach,
  structure,
  formOf,
  forms,
  slotsById,
  decode,
  validGrid,
  released,
} from '../src/sol/grid.js'
import { blockMass } from '../src/sol/balance.js'
import { parts as palette, order, profile, trialState } from '../src/sol/yard.js'
import { readSave } from '../src/sol/campaign.js'
import { Flight } from '../src/sol/flight.js'
import { systems, enemyPlan } from '../src/sol/damage.js'
import { showcase } from '../src/sol/ships.js'
import { braced } from '../src/sol/brace.js'
import { sortie } from './sol-tour.js'
const slice = 'game-dev/slices/breach/',
  ev = slice + 'evidence/'
const read = (p) => JSON.parse(readFileSync(p))
const record = (p, value) => writeFileSync(p, JSON.stringify(value, null, 2) + '\n')
const accepted = (path) => ({
  path,
  status: 'accepted',
  sha256: createHash('sha256').update(readFileSync(path)).digest('hex'),
})
const a = readSave(readFileSync('examples/07-Shipyard.json', 'utf8'))
delete a.yard
const control = structuredClone(a)
const parts = []
function add(id, parent, path, motion, notes, data = {}) {
  assert(!parts.some((p) => p.id === id))
  assert(!parent || parts.some((p) => p.id === parent))
  const item = {
    id,
    parent,
    motion,
    notes,
    pivot: [0, 0, 0],
    axis: null,
    references: [],
    source: accepted(path),
    ...data,
  }
  parts.push(item)
  return item
}
const index = add(
  'carrier',
  null,
  'src/sol/grid.js',
  'rigid assembly',
  'Negative X is the bow. Positive Y is up. Positive Z is port. The command core anchors each grid.',
  {
    pitch,
    limit,
    reach,
    units: 'metres',
    references: [
      'User-provided Drone Carrier sheet, orbital assembly and early pressure vessels.',
      'Original Orbital Vanguard carriers and equipment.',
    ],
    ports: axes.map((axis, i) => ({ name: faces[i], axis, pivot: axis.map((q) => (q * pitch) / 2) })),
    dependencies: [
      'brace',
      'grid',
      'balance',
      'drafting',
      'modules3d',
      'ships',
      'yard',
      'damage',
      'impact',
      'impactView',
      'workshop',
      'flight',
      'watch',
      'scope',
      'fireControl',
      'volume',
      'lite',
      'foundry',
      'handles',
      'snapView',
      'forge3d',
      'widget',
      'library',
      'campaign',
      'glb',
    ].map((id) => accepted('src/sol/' + id + '.js')),
  },
)
for (const [id, group] of Object.entries(slotsById)) {
  const fixed = id === 'bridge'
  add(
    'cell-' + id,
    index.id,
    'src/sol/modules3d.js',
    fixed ? 'fixed' : group === 'gun' ? 'aim, recoil, detach' : 'snap, rotate, detach',
    'Origin at the cell center. Rigid parts have six facings and four roll settings. The core stays at zero.',
    {
      group,
      item: id,
      definition: palette[id] || structure[id],
      axis: fixed ? null : [1, 0, 0],
      orientations: fixed ? 1 : 24,
      mass: blockMass(cell(id), palette),
      references: [accepted('assets/foundry/' + id + '.webp')],
    },
  )
}
add(
  'contact',
  null,
  'src/sol/bodies.js',
  'inertial flight',
  'The hostile hull uses a separate hierarchy. Weapons, engines and drone bays can be recovered if undamaged.',
  { units: 'fraction of flight diameter', references: [accepted('src/sol/damage.js')] },
)
for (const [i, [pivot, integrity, links]] of enemyPlan.entries()) {
  add('contact-' + i, 'contact', 'src/sol/bodies.js', i ? 'separate and tumble' : 'anchor', systems[i], {
    pivot,
    integrity,
    links: links.map((n) => 'contact-' + n),
    recoverable: [1, 2, 4].includes(i),
  })
}
const imported = read(ev + 'breach-blender.json')
const scenes = read(ev + 'breach-scenes.json')
const motion = read(ev + 'breach-motion.json')
const ui = read(ev + 'models.json').exports
assert.equal(motion.checked_frames_per_scene, 144)
assert.equal(imported.length, 4)
const trialResults = []
for (const f of [...showcase, braced]) {
  const name = f.name,
    key = name.toLowerCase().replace(' ', '-')
  const stem = 'models/breach/' + name.replace(' ', '-')
  const file = accepted(stem + '.ovhull')
  assert.deepEqual(read(file.path), f)
  assert(validGrid(f))
  const cells = decode(f.grid)
  const stats = profile(a, f)
  const quote = order(a, null, f)
  assert(!quote.error, name + ' ' + quote.error)
  const state = trialState(a, null, f)
  const assembled = new Flight(state, 'trial').ship
  const layout = assembled.sections.map((q) => ({
    part: 'cell-' + q.k,
    hp: q.max,
    id: positionId(q.cell),
    cell: [q.cell.x, q.cell.y, q.cell.z],
    pivot_m: [q.cell.x * pitch, q.cell.y * pitch, q.cell.z * pitch],
    facing: faces[q.cell.d % 6],
    roll: Math.floor(q.cell.d / 6) * 90,
    attached: q.links.map((i) => positionId(assembled.sections[i].cell)),
    failure: released(assembled.sections, q.i).map((p) => positionId(p.cell)),
  }))
  const { g, counts } = sortie(state, 'trial')
  const summary = {
    name,
    style: forms[formOf(f)].name,
    count: cells.length,
    nominal_m: stats.grid.span.length * pitch,
    dimensions: stats.grid.span.size.map((q) => q * pitch),
    hull: stats.hull,
    mass: stats.mass,
    thrust: +stats.thrust.toFixed(1),
    turn: +stats.grid.turn.toFixed(3),
    power: [stats.draw, stats.supply],
    guns: stats.grid.guns.length,
    drives: stats.grid.engines.length,
    bays: stats.grid.bays.length,
    fighters: stats.fighters,
    alloy: quote.alloy,
    cores: quote.cores,
    largest_branch: Math.max(...layout.map((q) => q.failure.length)),
    outcome: g.phase,
    seconds: +g.elapsed.toFixed(2),
    lost: g.lost,
    events: counts,
  }
  assert(['defeat', 'victory'].includes(g.phase))
  assert.deepEqual(a, control)
  trialResults.push(summary)
  console.log(
    name,
    summary.count,
    summary.hull,
    summary.thrust,
    summary.alloy,
    summary.cores,
    summary.outcome,
    summary.seconds,
  )
  const record = add(
    'hull-' + key,
    index.id,
    file.path,
    'modular ship',
    'Each section is a child of the assembly. The face graph supplies physical connections independently of the render tree.',
    { name, layout, stats: summary },
  )
  if (f === braced) continue
  const model = accepted(stem + '.glb')
  const check = imported.find((h) => h.name === name)
  const shot = scenes.ships.find((h) => h.name === name)
  const frames = motion.ships.find((h) => h.name === name)
  assert.equal(shot.animated_modules, layout.length - 1)
  assert(frames.minimum_margin > 0)
  assert.equal(check.sha256, model.sha256)
  assert.equal(ui.find((h) => h.name === name).sha256, model.sha256)
  assert.equal(check.parts, layout.length)
  assert.equal(check.nominal_m, summary.nominal_m)
  for (const entry of check.pivots) {
    const match = layout.find((p) => p.cell.join() === entry.cell.join())
    assert.equal(match.part, 'cell-' + entry.item)
    const [x, y, z] = match.pivot_m
    // Blender converts glTF's Y-up frame to Z-up on import.
    assert(Math.hypot(...entry.center.map((v, k) => v - [x, -z, y][k])) < 0.0001)
  }
  Object.assign(record, {
    geometry: model,
    meshes: check.meshes,
    triangles: check.triangles,
    references: shot.renders.map((n) => accepted(ev + n)),
  })
}
const firstHull = read('examples/breach/Magpie.ovhull')
const firstAssembly = read(ev + 'magpie-blender.json')[0]
const firstModel = accepted('examples/breach/Magpie.glb')
const firstScene = accepted('examples/breach/Orbital-Vanguard-Magpie.blend')
assert.equal(firstAssembly.sha256, firstModel.sha256)
assert.equal(firstAssembly.parts, 8)
assert.equal(firstModel.sha256, read(ev + 'starter.json').model)
assert.equal(firstScene.sha256, read(ev + 'magpie-motion.json').sha256)
const firstCells = decode(firstHull.grid)
const salvagePath = add(
  'hull-magpie',
  index.id,
  'examples/breach/Magpie.ovhull',
  'modular ship',
  'Eight modules built after the first Earth victory. The Torch cluster and Strike deck are marked as recovered in Blender.',
  {
    name: firstHull.name,
    geometry: firstModel,
    triangles: firstAssembly.triangles,
    meshes: firstAssembly.meshes,
    layout: firstCells.map((c) => {
      const pivot = firstAssembly.pivots.find((p) => p.cell.join() === [c.x, c.y, c.z].join())
      assert.equal(pivot.item, c.k)
      assert.equal(pivot.facing, c.d)
      return {
        part: 'cell-' + c.k,
        cell: pivot.cell,
        pivot_m: pivot.cell.map((n) => n * pitch),
        facing: faces[c.d % 6],
        roll: Math.floor(c.d / 6) * 90,
        source: ['boost', 'strike'].includes(c.k) ? 'Earth salvage' : 'Shipyard',
      }
    }),
    references: [
      'tools/breach-starter.js',
      'examples/breach/Magpie.json',
      ev + 'pending-salvage.ov',
      ev + 'first-salvo.json',
    ].map(accepted),
  },
)
add(
  'magpie-assembly',
  salvagePath.id,
  firstScene.path,
  '6 second loop',
  'The Earth collection identifies the two acquired modules.',
  {
    references: [
      ev + 'magpie-motion.json',
      ev + 'assembly-magpie-001.png',
      ev + 'assembly-magpie-060.png',
    ].map(accepted),
  },
)

const project = add(
  'assembly',
  null,
  'models/breach/Orbital-Vanguard-Breach.blend',
  '6 second loop',
  'One animated scene per hull style. Frames 1 and 130 are assembled, frame 60 is separated.',
  {
    references: [
      'tools/check-foundry-glb.py',
      'tools/check-foundry-scenes.py',
      ev + 'breach-motion.json',
    ].map(accepted),
  },
)
assert.equal(project.source.sha256, scenes.sha256)
assert.equal(project.source.sha256, motion.sha256)
const pairs = [showcase[0], braced].map((f) => {
  const g = new Flight(trialState(a, null, f), 'trial')
  const target = g.ship.sections.find((p) => p.k === 'orb' && p.cell.x === 1)
  const expected = released(g.ship.sections, target.i)
  assert.equal(target.max, 138)
  g.ship.shield = 0
  g.ship.vx = 23
  g.ship.vy = 37
  g.ship.vz = -2
  g.hit(g.ship, target.max, target.i)
  assert.equal(expected.length + 1, g.debris.length)
  return {
    name: f.name,
    alloy: order(a, null, f).alloy,
    unshielded_damage: 138,
    coordinate: [1, 0, 0],
    additional_detached: expected.length,
    attached: g.ship.sections.length - g.debris.length,
    main_drives: g.ship.stats.grid.engines.length,
    thrust: +g.ship.stats.thrust.toFixed(1),
    debris: g.debris.map((p) => ({
      id: positionId(p.section.cell),
      v: [p.vx, p.vy, p.vz].map((v) => +v.toFixed(2)),
    })),
  }
})
assert.deepEqual(
  pairs.map((p) => [p.alloy, p.additional_detached, p.attached, p.main_drives]),
  [
    [44, 9, 8, 0],
    [48, 0, 19, 1],
  ],
)
record(ev + 'trials.json', { ships: trialResults, comparison: pairs })
record(slice + 'parts.json', {
  schema_version: 1,
  author: 'Orbital Vanguard project, procedural geometry and original designs',
  provenance:
    'Local Three.js geometry, game materials and Blender assembly. No external generation service. See assets/NOTICE.txt for maps and sky.',
  parts,
})
console.log(parts.length, 'unique part records. Same hit, different attachment paths verified.')
