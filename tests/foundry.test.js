import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { packSave, portable, unpackSave } from '../src/sol/portable.js'
import { newCampaign, readSave, act } from '../src/sol/campaign.js'
import { Flight, dist } from '../src/sol/flight.js'
import { sortie } from '../tools/sol-tour.js'
import {
  isGrid,
  gridFit,
  validGrid,
  encode,
  decode,
  cell,
  available,
  positionId,
  neighbor,
  axes,
  checkCells,
  editGrid,
  modelSpan,
  completeGrid,
  hazards,
  occupied,
  clearLanes,
  coreId,
  pitch,
  limit,
  reach,
  slotsById,
  structure,
  cellMap,
  mirrorCell,
} from '../src/sol/grid.js'
import {
  fitFor,
  fromPlan,
  spare,
  newGrid,
  parts,
  order,
  profile,
  validPlan,
  hardware,
  newFit,
  stock,
  plans,
  trialState,
  maxShips,
  hullSize,
  hullLabel,
} from '../src/sol/yard.js'
import { attitude, rotateBody, mountOrigin } from '../src/sol/balance.js'
import { Draft } from '../src/sol/drafting.js'
import { Projection } from '../src/sol/projection.js'
import { designs } from '../src/sol/ships.js'
import { moduleMesh, orientation } from '../src/sol/modules3d.js'
import { dockHull, deckMount, hullModel } from '../src/sol/bodies.js'

const game = () => {
  const s = readSave(readFileSync('examples/07-Shipyard.json', 'utf8'))
  delete s.yard
  return s
}
const fit = (cells) => gridFit({ paint: 1, name: 'Da Vinci' }, cells)
const check = (s) => {
  assert.deepEqual(readSave(JSON.stringify(s)), s)
  assert.deepEqual(unpackSave(packSave(s)), portable(s))
}
const near = (x, y, delta = 1e-5) => assert.ok(Math.abs(x - y) < delta, x + ' ≠ ' + y)
const assemble = (s, f, id = null) => act(s, 'outfit', { id, fit: f })

test('A single core and any connected 3D branch are valid blueprints, including a blank plan', () => {
  const bare = newGrid(newCampaign())
  assert.equal(bare.grid, '')
  assert.ok(isGrid(bare) && validGrid(bare) && validPlan(bare))
  assert.deepEqual(decode(''), [cell()])
  assert.equal(hullLabel(bare), 'Custom hull')
  assert.equal(hullSize(bare), pitch)
  const sockets = available([cell()])
  assert.equal(new Set(sockets.map(positionId)).size, 6)
  let cells = [cell()]
  for (let d = 0; d < 6; d++) {
    const change = editGrid(cells, { action: 'add', target: sockets[d], kind: 'hull' })
    assert.ok(!change.error)
    cells = change.cells
    assert.equal(change.active, positionId(neighbor(cell(), d)))
  }
  assert.equal(available(cells, cell()).length, 0)
  assert.equal(available(cells).length, 18)
  assert.deepEqual(modelSpan(cells), { center: [0, 0, 0], size: [3, 3, 3], length: 3 })
  assert.equal(encode(cells), encode([...cells].reverse()))
  assert.equal(encode(decode(encode(cells))), encode(cells))
  assert.equal(checkCells(cells), '')
  assert.ok(validPlan(fit(cells)))
})

test('Support removal, occupied targets, mirror collisions and disjoint moves reject the whole edit', () => {
  const source = [cell(), cell('truss', 1), cell('main', 2, 0, 0, 1)]
  const saved = structuredClone(source),
    at = positionId(source[1])
  const reject = (op) => {
    const out = editGrid(source, { at, ...op })
    assert.ok(out.error)
    assert.deepEqual(source, saved)
  }
  reject({ action: 'remove' })
  reject({ action: 'move', target: cell('truss', 0, 1) })
  reject({ action: 'replace', at: coreId, kind: 'solar' })
  reject({ action: 'add', target: cell(), kind: 'main' })
  reject({ action: 'add', target: cell('truss', reach + 1), kind: 'hull' })
  reject({ action: 'add', target: cell('truss', 1.5), kind: 'hull' })
  reject({ action: 'rotate', d: 24 })
  const wing = cell('solar', 1, 0, -1, 5)
  const result = editGrid(source, { action: 'add', target: wing, kind: 'solar', mirror: true })
  assert.deepEqual(result.cells.slice(-2), [wing, mirrorCell(wing)])
  assert.ok(
    editGrid([...source, wing], { action: 'add', kind: 'solar', target: mirrorCell(wing), mirror: true })
      .error,
  )
  const move = editGrid(result.cells, {
    action: 'move',
    at: positionId(wing),
    mirror: true,
    target: cell('solar', 0, 0, -1),
  })
  assert.ok(!move.error)
  assert.equal(move.cells.length, 5)
  assert.deepEqual(editGrid(move.cells, { action: 'remove', at: move.active, mirror: true }).cells, source)
})

test('Exhaust is clear to infinity, bays and guns require a clear face, an aft engine is required', () => {
  const base = completeGrid([cell()])
  assert.equal(base.length, 5)
  const engine = base.find((c) => c.k === 'main')
  assert.equal(engine.d, 1)
  assert.equal(hazards(base).length, 0)
  const remote = cell('hull', 4, 0, 0)
  assert.ok(occupied([...base, remote], engine))
  for (const k of ['battery', 'mixed']) {
    const item = base.find((c) => c.k === k)
    assert.equal(occupied([...base, neighbor(item, item.d, 2)], item), false)
    assert.ok(occupied([...base, neighbor(item, item.d)], item))
  }
  const turned = base.map((c) => (c === engine ? { ...c, d: 4 } : c))
  const warning = hazards(turned)[0]
  assert.match(warning.reason, /aft/)
  assert.equal(warning.at, positionId(engine))
  assert.deepEqual(clearLanes(turned), base)
  assert.equal(order(game(), null, fit(turned)).trial, false)
  const extra = [...base, cell('truss', 2)]
  assert.ok(hazards(extra).length)
  assert.ok(hazards(clearLanes(extra)).length)
  assert.equal(hazards(clearLanes([...extra, cell('main', 3, 0, 0, 1)])).length, 0)
})

test('Play the opening defense and build a hull from the actual salvage reward', () => {
  const s = newCampaign(),
    f = designs[0]
  assert.equal(s.alloy, 10)
  const before = structuredClone(s)
  assert.equal(assemble(s, f), null)
  assert.deepEqual(s, before)
  assert.ok(trialState(s, null, f))
  const { g } = sortie(s)
  assert.equal(g.phase, 'victory')
  act(s, 'win', { loss: 1 - g.ship.hp / g.ship.max })
  act(s, 'recover')
  assert.ok(s.drops >= 2)
  const stage = structuredClone(s)
  const result = assemble(s, f)
  assert.equal(result.alloy, 22)
  assert.equal(result.days, 8)
  assert.equal(s.hull, 4)
  assert.equal(s.escort, 0)
  assert.deepEqual(fitFor(s), f)
  assert.equal(s.alloy, stage.alloy + result.extra - 22)
  check(s)
})

test('All five editor samples are valid, distinct and capable of a complete deterministic trial', () => {
  const s = game()
  for (const f of designs) {
    assert.ok(validPlan(f))
    const quote = order(s, null, f)
    assert.equal(quote.error, '')
    assert.equal(quote.trial, true)
    const original = structuredClone(s)
    const trial = trialState(s, null, f)
    const { g, counts } = sortie(trial, 'trial')
    assert.equal(g.phase, 'victory', f.name)
    assert.deepEqual(g.ship.stats.grid.cells, decode(f.grid))
    assert.ok(counts.gun > 0 && g.damage > 0)
    assert.deepEqual(s, original)
    const r = assemble(s, f)
    assert.ok(r.id === s.hull)
    check(s)
  }
  assert.equal(s.yard.ships[s.escort].name, 'Auriga')
  assert.ok(new Set(designs.map((f) => f.grid)).size === 5)
})

test('All 24 orientations survive serialization and correctly rotate the active face in 3D', () => {
  const d = new Draft(game())
  d.brush('mixed')
  assert.equal(d.step(4), '')
  const up = new T.Vector3(0, 1, 0),
    right = new T.Vector3(1, 0, 0)
  for (let i = 0; i < 6; i++) {
    d.turn(i)
    const options = new Set()
    for (let j = 0; j < 4; j++) {
      const v = d.selection
      assert.equal(v.d, i + j * 6)
      const q = orientation(v.d)
      assert.ok(
        right
          .clone()
          .applyQuaternion(q)
          .distanceTo(new T.Vector3(...axes[i])) < 1e-7,
      )
      options.add(up.clone().applyQuaternion(q).toArray().map(Math.round).join())
      assert.deepEqual(mirrorCell(mirrorCell(v)), v)
      assert.deepEqual(
        decode(d.fit.grid).find((c) => c.k === 'mixed'),
        v,
      )
      d.turn('roll')
    }
    assert.equal(options.size, 4)
  }
})

test('Trial returns to a stable working draft. Undo can cross multiple mirrored and repaired edits', () => {
  const s = game(),
    initial = structuredClone(s)
  const d = new Draft(s)
  d.mirror = true
  d.brush('vector')
  d.step(4)
  d.turn(2)
  assert.equal(d.bill.issues[0].reason, 'Face one engine aft')
  d.edit('align')
  assert.equal(d.cells.filter((c) => c.k === 'vector' && c.d === 1).length, 2)
  d.mirror = false
  d.edit('fit')
  assert.ok(d.bill.trial)
  const f = structuredClone(d.fit)
  const trial = trialState(s, null, f)
  assert.equal(trial.hull, maxShips)
  const other = new Draft(s, d.seed)
  assert.deepEqual(other.fit, d.fit)
  assert.equal(other.active, d.active)
  other.back()
  assert.equal(other.cells.length, 3)
  assert.equal(other.bill.trial, false)
  other.back()
  assert.equal(other.bill.issues.length, 1)
  other.back(true)
  other.back(true)
  assert.deepEqual(other.fit, f)
  assert.deepEqual(s, initial)
})

test('Unfinished hull, overdraw, blocked and locked blueprints survive without being commissionable', () => {
  const s = newCampaign(),
    d = new Draft(s)
  const list = [d.fit]
  d.edit('fit')
  d.brush('bastion')
  d.select(coreId)
  d.step(2)
  d.select(coreId)
  d.step(3)
  list.push({ ...d.fit, name: 'No power' })
  assert.ok(d.bill.draw > d.bill.supply)
  const cells = completeGrid([cell()])
  list.push({ ...fit([...cells, cell('cargo', 2)]), name: 'Plume' })
  list.push(designs[3])
  for (const f of list) {
    assert.ok(act(s, 'plan', f))
    const saved = structuredClone(s)
    assert.equal(assemble(s, f), null)
    assert.deepEqual(s, saved)
    assert.equal(!!trialState(s, null, f), f === designs[3])
    check(s)
  }
  assert.deepEqual(plans(s), list)
  assert.equal(s.day, 0)
  assert.equal(s.alloy, 10)
  assert.equal(s.drops, 0)
})

test('Only one recovered drive can be installed for free. Reposition and reuse cost no duplicate alloy', () => {
  const s = game()
  const old = designs[1],
    f = fit(decode(old.grid))
  const bill = order(s, null, f)
  assert.equal(bill.make.filter((k) => k === 'vector').length, 1)
  const result = assemble(s, f)
  assert.equal(result.id, 4)
  assert.equal(spare(s, parts.vector), 0)
  assert.equal(s.yard.made.vector, 1)
  const attached = decode(f.grid)
  const engines = attached.filter((c) => c.k === 'vector')
  const next = editGrid(attached, {
    action: 'move',
    mirror: true,
    at: positionId(engines[0]),
    target: cell('vector', 2, 0, engines[0].z * 2, 1),
  })
  // The detached endpoints must remain attached through the solar wing.
  assert.equal(next.error, undefined)
  const moved = fit(next.cells)
  const refit = assemble(s, moved, 4)
  assert.deepEqual([refit.alloy, refit.cores, refit.days], [0, 0, 2])
  assert.deepEqual(refit.make, [])
  assert.deepEqual(refit.stow, [])
  const single = fit(next.cells.filter((c) => c !== next.cells.find((v) => v.k === 'vector')))
  const trim = assemble(s, single, 4)
  assert.equal(trim.refund, 1)
  assert.deepEqual(trim.stow, ['vector'])
  assert.equal(spare(s, parts.vector), 1)
  assert.equal(assemble(s, moved, 4).alloy, 2)
  assert.equal(spare(s, parts.vector), 0)
  act(s, 'flag', 0)
  act(s, 'escort', null)
  const price = act(s, 'recycle', 4)
  assert.equal(price.amount, 19)
  assert.equal(spare(s, parts.vector), 2)
  check(s)
})

test('Untrusted layouts cannot hide inventory, spoof the primary system or replace a standard vessel', () => {
  const s = game(),
    f = designs[1]
  assert.equal(assemble(s, f, 0), null)
  assert.equal(fromPlan(s, 0, f), null)
  assert.ok(assemble(s, f))
  const bad = { ...newFit(s), ...stock }
  assert.equal(assemble(s, bad, 4), null)
  assert.equal(fromPlan(s, 4, bad), null)
  check(s)
  for (const change of [
    { grid: 0 },
    { grid: null },
    { grid: '*?!+' },
    { grid: 'zzzz' },
    { grid: f.grid + '-' },
    { grid: f.grid.repeat(5) },
    { grid: encode([cell(), cell('hull', 4)]) },
    { grid: encode([cell(), cell('gun', 0, 0, 1)]) },
    { grid: encode([cell(), cell('hull', 1), cell('hull', 1)]) },
    { grid: encode([cell(), cell('main', 0, 1, 0, 25)]) },
    { grid: '' },
    { engine: 'rift' },
    { bay: null },
    { frame: 1 },
    { paint: -1 },
    { name: '<script>' },
  ]) {
    const modified = structuredClone(s)
    Object.assign(modified.yard.ships[4], change)
    assert.equal(readSave(JSON.stringify(modified)), null, JSON.stringify(change))
    assert.equal(unpackSave(packSave(modified)), null)
  }
  const other = structuredClone(s)
  delete other.yard.made.vector
  assert.equal(readSave(JSON.stringify(other)), null)
})

test('Position affects trim and moment even with identical inventory and total mass', () => {
  const s = game()
  const mounts = [
    cell(),
    cell('hull', 0, 0, 1),
    cell('hull', 0, 0, -1),
    cell('solar', 0, 1, 0, 2),
    cell('mixed', 0, -1, 0, 3),
    cell('battery', -1),
  ]
  const centered = profile(s, fit([...mounts, cell('main', 1, 0, 0, 1)]))
  const off = profile(s, fit([...mounts, cell('main', 1, 0, 1, 1)]))
  assert.equal(off.mass, centered.mass)
  assert.ok(off.grid.offset > centered.grid.offset)
  assert.ok(off.thrust < centered.thrust)
  assert.ok(off.grid.turn < centered.grid.turn)
  const lateral = profile(s, fit([...mounts, cell('main', 1, 0, 1, 1), cell('main', 1, 0, -1, 5)]))
  assert.ok(lateral.grid.lateral > 0)
  assert.equal(lateral.grid.axial, 1)
  assert.ok(lateral.grid.trim < off.grid.trim)
})

test('Motion, displayed pivots, cannon and fighter origins agree in the 3D flight transform', () => {
  const s = game()
  const f = designs[3]
  const g = new Flight(trialState(s, null, f), 'trial'),
    a = g.ship
  Object.assign(a, { x: 63.11, y: 22, z: 18, ax: 19, ay: -8, angle: 1.01, vz: 128 })
  g.elapsed = 2.161
  const angle = attitude(a, g.elapsed),
    rot = new T.Euler(...angle, 'YZX')
  for (const v of [...axes, [1, 2, 3]]) {
    const expected = new T.Vector3(...v).applyEuler(rot)
    const actual = rotateBody(v, angle)
    near(actual.x, expected.x)
    near(actual.y, expected.z)
    near(actual.z, expected.y)
  }
  const model = hullModel(a, 'distant')
  const { guns, bays, span } = a.stats.grid
  assert.equal(model.children.length, 25)
  for (const c of [...bays, ...guns]) {
    const node = model.children.find((n) => n.userData.cellId === positionId(c))
    const point = mountOrigin(a, c, g.elapsed)
    const expected = new T.Vector3(...node.userData.pivot).applyEuler(rot)
    near(point.x - a.x, expected.x)
    near(point.z - a.z, expected.y)
    near(point.y - a.y, expected.z)
  }
  g.fire(a, g.target, true)
  assert.equal(g.rounds.length, guns.length)
  near(
    g.rounds.reduce((n, b) => n + b.damage, 0),
    a.stats.firepower,
  )
  for (const [i, v] of guns.entries())
    near(dist(g.rounds[i], mountOrigin(a, v, g.elapsed)), (0.39 * a.d) / span.length)
  g.launchWing(a, 1, 6)
  for (const [i, d] of g.drones.entries())
    near(dist(d, mountOrigin(a, bays[i % bays.length], g.elapsed, 0.49)), 0)
  assert.ok(dist(g.drones[0], g.drones[1]) > 20)
  g.command(6)
  assert.equal(g.flak.length, 9)
  g.command(7)
  g.command(5)
  g.command(0)
  for (let i = 0; i < 60; i++) g.tick()
  assert.ok(g.drain().some((o) => o.type === 'rail'))
  assert.ok(Number.isFinite(a.x + a.y + a.z))
})

test('Huge plans stay compact and the 49th piece fails atomically', () => {
  const s = game()
  const cells = completeGrid([cell()])
  for (const y of [-1, 0, 1])
    for (const x of [-2, -1, 0, 1, 2])
      for (const z of [-1, 0, 1]) {
        const c = cell('hull', x, y, z)
        if (cells.some((p) => positionId(p) === positionId(c))) continue
        cells.push(c)
      }
  for (let i = 1; cells.length < limit; i++) cells.push(cell('hull', 2 + i))
  assert.equal(encode(cells).length, 4 * (limit - 1))
  assert.ok(!checkCells(cells))
  const result = editGrid(cells, { action: 'add', kind: 'tank', target: available(cells)[0] })
  assert.match(result.error, /48/)
  const f = fit(cells)
  assert.ok(validPlan(f))
  for (let j = 0; j < 8; j++) assert.ok(act(s, 'plan', { ...f, name: 'Huge ' + j }))
  check(s)
  assert.ok(new TextEncoder().encode(JSON.stringify(portable(s))).length < 14336)
})

test('Every modeled part fits its socket, and each design exports one independently named group per module', () => {
  const f = { paint: 3, twin: true, batteryRail: true }
  const map = cellMap([cell()])
  for (const k of Object.keys(slotsById)) {
    const part = cell(k, 0, 0, 0, k === 'bridge' ? 0 : 17)
    const node = moduleMesh(part, f, map, deckMount)
    const box = new T.Box3().setFromObject(node, true)
    for (const n of [...box.min.toArray(), ...box.max.toArray()])
      assert.ok(Number.isFinite(n) && Math.abs(n) <= pitch / 2 + 0.01, k + ' ' + n)
    assert.equal(node.userData.item, k)
    assert.ok(node.children.length >= 1)
  }
  for (const plan of designs) {
    const groups = dockHull(0, hardware(game(), plan)).children
    const cells = decode(plan.grid)
    assert.equal(groups.length, cells.length)
    assert.equal(new Set(groups.map((m) => m.name)).size, cells.length)
    assert.deepEqual(
      groups.map((m) => m.userData.item),
      cells.map((c) => c.k),
    )
  }
})

test('Move uses a destination module independent of the part being moved and preserves its orientation', () => {
  const d = new Draft(game())
  d.step(1)
  d.select(coreId)
  d.brush('vector')
  d.step(4)
  d.turn('roll')
  const engine = d.selection,
    initial = d.fit.grid
  d.move = true
  d.step(5)
  d.step(1)
  assert.equal(d.selection, engine)
  assert.equal(d.anchor.k, 'truss')
  const port = d.ports.find((p) => p.d === 1)
  const preview = d.preview(d.candidate(port))
  assert.equal(preview.alloy, 0)
  assert.equal(preview.power, 0)
  assert.equal(d.fit.grid, initial)
  const restored = new Draft(d.s, d.seed)
  assert.equal(restored.host, d.host)
  assert.equal(restored.step(1), '')
  assert.deepEqual(restored.selection, cell('vector', 2, 0, 0, engine.d))
  restored.back()
  assert.equal(restored.fit.grid, initial)
  restored.back(true)
  assert.equal(restored.selection.k, 'vector')
  assert.equal(restored.anchor, restored.selection)
})
test('Hover quotes include mirror costs, spare salvage and obstructions on previously mounted parts', () => {
  const s = game(),
    d = new Draft(s)
  d.brush('vector')
  d.mirror = true
  const port = d.ports.find((p) => p.d === 4)
  const orbit = d.candidate(port)
  const peek = d.preview(orbit)
  assert.equal(peek.alloy, 20)
  assert.equal(peek.cores, 1)
  assert.equal(peek.power, -6)
  assert.equal(d.cells.length, 1)
  assert.equal(d.undo.length, 0)
  assert.equal(d.commit(orbit), '')
  d.brush('cargo')
  const impact = d.preview(d.candidate(d.ports.find((p) => p.d === 1)))
  assert.equal(impact.warning, 'Exhaust blocked')
  assert.equal(d.bill.issues.length, 0)
})
test('All six snap targets stay reachable from either pole, plan, elevation and corner views', () => {
  const p = new Projection(),
    d = new Draft(newCampaign())
  for (const [w, h] of [
    [310, 205],
    [320, 240],
    [490, 160],
    [660, 390],
    [1100, 530],
  ]) {
    for (const tilt of [0, 0.5, 1.561, -1.561])
      for (const yaw of [0, -0.61, Math.PI / 2, -Math.PI / 4, Math.PI])
        for (const zoom of [0.45, 1, 3]) {
          Object.assign(p, { yaw, tilt, zoom })
          p.set(w, h, d.cells, 9)
          const ports = p.sockets(d, 44)
          assert.equal(ports.length, 6)
          for (const a of ports) {
            assert.ok(a.x >= 22 && a.y >= 22 && a.x <= w - 22 && a.y <= h - 22)
            for (const b of ports)
              if (b !== a)
                assert.ok(
                  Math.hypot(b.x - a.x, b.y - a.y) >= 44,
                  JSON.stringify([w, h, tilt, yaw, zoom, a, b]),
                )
          }
        }
  }
})
test('A full eight-ship fleet and eight 48-module plans stay inside the Page state allowance', () => {
  const s = game(),
    cells = decode(designs[4].grid)
  assert.equal(cells.length, 48)
  assert.equal(profile(s, designs[4]).grid.bays.length, 6)
  // Test a large real fleet paid for by the regular outfitting ledger.
  // Use replaceable stock equipment to keep within the late game balance.
  const fit48 = fit(
    cells.map((c) => ({
      ...c,
      k: structure[c.k] ? c.k : stock[slotsById[c.k]] === 'bare' ? 'hull' : stock[slotsById[c.k]],
    })),
  )
  for (let i = 0; i < 8; i++) {
    const plan = { ...fit48, name: '亜'.repeat(17) + i }
    assert.ok(assemble(s, plan), order(s, null, plan).error)
    assert.ok(act(s, 'plan', plan))
  }
  check(s)
  assert.equal(plans(s).length, 8)
  // Keep every commissioned copy at partial health to exercise the
  // largest possible condition vector, including 48 connected parts.
  s.damage = Object.fromEntries(
    Array.from({ length: 8 }, (_, i) => [i + 4, [998877, ...Array(48).fill(1_000_000)]]),
  )
  check(s)
  const payload = JSON.stringify({
    privateContent: { campaign: portable(s) },
    modelContent: { objective: 'Defense', day: s.day },
  })
  assert.ok(new TextEncoder().encode(payload).length < 16384)
})

// Use a coordinate flood fill and walk the exhaust lane one step at a time.
// The editor itself checks a map of integer IDs and projects onto axes.
test('Mixed edits preserve a connected lattice and correctly flag every blocked opening', () => {
  let seed = 0x35a701
  const next = (size) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor((seed / 2 ** 32) * size)
  }
  const choose = (items) => items[next(items.length)]
  const kinds = Object.keys(slotsById).filter((kind) => kind !== 'bridge')
  const key = (x, y, z) => x + ',' + y + ',' + z
  const activity = new Set()
  const material = new Set()
  let blocked = 0,
    refused = 0
  for (let run = 0; run < 12; run++) {
    let cells = run % 2 ? [cell()] : decode(designs[run % designs.length].grid)
    for (let j = 0; j < 200; j++) {
      const action =
        cells.length === 1 ? 'add' : choose(['add', 'add', 'add', 'move', 'replace', 'rotate', 'remove'])
      const op = { action, mirror: !!next(2), at: positionId(choose(cells)) }
      if (action === 'add' || action === 'move') op.target = choose(available(cells))
      if (action === 'add' || action === 'replace') op.kind = choose(kinds)
      if (action === 'rotate') op.d = next(24)
      const before = JSON.stringify(cells)
      const change = editGrid(cells, op)
      assert.equal(JSON.stringify(cells), before)
      if (change.error) {
        assert.equal(change.cells, undefined)
        refused++
        continue
      }
      cells = change.cells
      activity.add(action)
      const layout = fit(cells)
      assert.ok(validPlan(layout))
      assert.deepEqual(fit(decode(layout.grid)), layout)
      const map = new Map(cells.map((c) => [key(c.x, c.y, c.z), c]))
      assert.equal(map.size, cells.length)
      assert.ok(cells.length <= limit)
      const pending = [map.get('0,0,0')]
      assert.equal(pending[0].k, 'bridge')
      const seen = new Set(pending)
      for (const c of pending) {
        material.add(c.k)
        for (const [x, y, z] of axes) {
          const n = map.get(key(c.x + x, c.y + y, c.z + z))
          if (n && !seen.has(n)) {
            seen.add(n)
            pending.push(n)
          }
        }
        const slot = slotsById[c.k]
        if (!['gun', 'bay', 'engine'].includes(slot)) continue
        const [x, y, z] = axes[c.d % 6]
        let collision = false
        for (let k = 1; k <= (slot === 'engine' ? 2 * reach : 1); k++) {
          if (map.has(key(c.x + x * k, c.y + y * k, c.z + z * k))) {
            collision = true
            blocked++
            break
          }
        }
        assert.equal(occupied(cells, c), collision)
      }
      assert.equal(seen.size, cells.length)
    }
  }
  assert.equal(activity.size, 5)
  assert.equal(material.size, Object.keys(slotsById).length)
  assert.ok(blocked > 0 && refused > 0 && refused < 2000)
})

test('Two different custom hulls preserve their own hardpoints when they fly in formation', () => {
  const s = game()
  assemble(s, designs[1])
  assemble(s, designs[3])
  check(s)
  const full = unpackSave(packSave(s))
  const g = new Flight(full, 'fight')
  for (const [ship, plan] of [
    [g.ship, designs[3]],
    [g.wing, designs[1]],
  ]) {
    assert.equal(ship.fit.name, plan.name)
    assert.deepEqual(ship.stats.grid.cells, decode(plan.grid))
    const start = g.rounds.length
    g.fire(ship, g.target, true)
    const rounds = g.rounds.slice(start)
    assert.equal(rounds.length, ship.stats.grid.guns.length)
    for (const [i, gun] of ship.stats.grid.guns.entries()) {
      const at = mountOrigin(ship, gun, g.elapsed)
      near(dist(at, rounds[i]), (0.39 * ship.d) / ship.stats.grid.span.length)
    }
  }
  const old = { ...g.wing }
  g.form = 2
  for (let tick = 0; tick < 48; tick++) g.tick()
  assert.ok(dist(old, g.wing) > 5)
  assert.notEqual(g.wing.stats.grid, g.ship.stats.grid)
  assert.deepEqual(portable(s), unpackSave(packSave(s)))
})
