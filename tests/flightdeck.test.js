import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { newCampaign, act, readSave } from '../src/sol/campaign.js'
import { Draft } from '../src/sol/drafting.js'
import {
  cell,
  encode,
  decode,
  gridFit,
  validGrid,
  positionId,
  mirrorCell,
  editGrid,
  hazards,
  clearLanes,
  cellMap,
  axes,
  completeGrid,
  checkCells,
  systems,
} from '../src/sol/grid.js'
import { deckPlans, patterns } from '../src/sol/ships.js'
import { order, trialState, profile, carried, parts, fitFor, spare } from '../src/sol/yard.js'
import { vessel, breach } from '../src/sol/damage.js'
import { Flight, STEP, dist } from '../src/sol/flight.js'
import { mountOrigin, attitude, rotateBody } from '../src/sol/balance.js'
import { gap } from '../src/sol/departure.js'
import { moduleMesh } from '../src/sol/modules3d.js'
import { deckMount } from '../src/sol/bodies.js'
import { readHull, draftRoute, readDraftRoute } from '../src/sol/impact.js'
import { unpackSave, packSave, portable } from '../src/sol/portable.js'
import { readProfiles, packProfiles } from '../src/sol/cloud.js'

const career = () => {
  const s = readSave(readFileSync(new URL('../examples/07-Shipyard.json', import.meta.url), 'utf8'))
  delete s.yard
  return s
}
const start = () => ({ ...newCampaign(), alloy: 650, cores: 28 })
const hull = (cells, name = 'Tern') => gridFit({ name, paint: 0 }, cells)
const mount = (k = 'strike', d = 4) => ({ ...cell('drum', 1), port: { k, d } })
const starter = (k) =>
  hull([cell(), cell('battery', -1), mount(k), cell('main', 2, 0, 0, 1), cell('solar', 0, 0, -1, 5)])
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, [a, b].join(' vs '))
function check(s) {
  const raw = JSON.stringify(s)
  assert.deepEqual(readSave(raw), s)
  assert.deepEqual(unpackSave(packSave(s)), portable(s))
  assert.deepEqual(JSON.parse(readProfiles(packProfiles({ campaign: raw })).campaign), s)
}

test('Original hulls retain their exact encoding. Mounted gear is bounded and canonical.', () => {
  for (const f of patterns) {
    assert(!f.grid.includes('.'))
    assert.equal(encode(decode(f.grid)), f.grid)
  }
  for (const f of deckPlans) {
    const cells = decode(f.grid)
    assert.deepEqual(
      readHull(readFileSync(new URL(`../examples/flightdeck/${f.name}.ovhull`, import.meta.url), 'utf8')),
      f,
    )
    assert(validGrid(f))
    assert.equal(encode([...cells].reverse()), f.grid)
    assert.deepEqual(readHull(JSON.stringify(f)), f)
    assert.deepEqual(readDraftRoute(draftRoute(f)), f)
    const s = career()
    assert.equal(order(s, null, f).error, '')
    assert(act(s, 'plan', f))
    assert(act(s, 'outfit', { fit: f, id: null }))
    check(s)
  }
  const legacy = encode([cell(), cell('hull', 1), cell('drum', 2)])
  for (const bad of ['.', '.00', '.1', '.1-', '.1U', '.10.20', '.1010', '.2010', '.30', '.1$', '.12340'])
    assert.equal(decode(legacy + bad), null, bad)
  assert.equal(decode(encode([cell(), cell('battery', -1)]) + '.10'), null)
  assert(checkCells([cell(), mount('boost')]))
  assert(checkCells([cell(), mount('mixed', 6)]))
  assert.equal(
    gridFit({ name: 'Broken', paint: 0 }, [cell(), { ...cell('tank', 1), port: { k: 'mixed', d: 5 } }]),
    null,
  )
  assert(!validGrid({ ...deckPlans[0], bay: 'mixed' }))
  const rows = [cell()]
  for (let y = 0; y < 4; y++)
    for (let x = 0; x < 12; x++)
      if (y || x) rows.push({ ...cell('cargo', x, y), port: { k: 'hospital', d: 4 } })
  const dense = hull(rows)
  assert.equal(dense.grid.length, 283)
  assert.equal(decode(dense.grid).length, 48)
  assert.equal(encode(decode(dense.grid)), dense.grid)
})

test('A port reuses pressure volume, has its own cost, and survives moves, mirroring, undo and independent rotation', () => {
  const s = start(),
    c = cell('drum', 0, 0, 1),
    cells = [cell(), c, mirrorCell(c)]
  const d = new Draft(s, { fit: hull(cells) })
  d.select(positionId(c))
  const original = d.fit.grid,
    initial = d.stats
  d.mirror = true
  assert.equal(d.edit('port', { kind: 'strike', d: 4 }), '')
  assert.equal(d.cells.length, cells.length)
  assert.equal(d.stats.mass - initial.mass, 16)
  assert.equal(d.stats.draw - initial.draw, 6)
  assert.equal(d.stats.hull, initial.hull)
  assert.equal(d.stats.fighters, 10)
  assert.deepEqual(
    d.stats.grid.bays.map((b) => b.d),
    [5, 4],
  )
  assert.equal(carried(d.fit, parts.strike), 2)
  assert.equal(carried(d.fit, parts.mixed), 0)
  assert.equal(d.turn('roll'), '')
  assert.equal(d.selection.port.d, 4)
  assert.match(d.edit('replace', { kind: 'boost' }), /Remove/)
  assert.equal(d.edit('move', { target: cell('hull', -1, 0, 1) }).length > 0, true)
  d.back()
  d.back()
  assert.equal(d.fit.grid, original)
  d.back(true)
  assert.equal(d.selection.port.k, 'strike')
  assert.equal(d.edit('port', { kind: null }), '')
  assert.equal(d.fit.grid, original)
  const moved = editGrid([cell(), cell('hull', 0, 1), mount()], {
    action: 'move',
    at: positionId(mount()),
    target: cell('hull', 1, 1),
  })
  assert.equal(moved.cells.at(-1).port.k, 'strike')
  const automatic = completeGrid([cell(), cell('hull', 1)])
  assert.equal(automatic.length, 5)
  assert.equal(automatic.filter((c) => c.port).length, 1)
  assert.equal(
    automatic.some((c) => c.k === 'mixed'),
    false,
  )
  const legacy = editGrid([cell(), cell('mixed', 1, 0, 0, 4)], {
    action: 'port',
    at: positionId(cell('mixed', 1)),
    kind: 'strike',
    d: 2,
  })
  assert.equal(legacy.cells[1].k, 'hull')
  assert.equal(legacy.cells[1].port.k, 'strike')
})

test('Structural mirroring leaves asymmetric ports alone. A paired refit respects the other shell’s axis.', () => {
  const right = { ...cell('drum', 0, 0, 1), port: { k: 'strike', d: 4 } }
  const left = { ...cell('drum', 0, 0, -1, 7), port: { k: 'hospital', d: 2 } }
  const op = { at: positionId(right), mirror: true }
  const cells = [cell(), right, left]
  for (const action of ['move', 'replace', 'rotate']) {
    const move = action === 'move'
    const more = move
      ? { target: cell('drum', 0, 1, 1) }
      : action === 'replace'
        ? { kind: 'cargo' }
        : { d: 6 }
    const result = editGrid(move ? [...cells, cell('hull', 0, 1)] : cells, { ...op, action, ...more })
    assert(!result.error)
    assert.deepEqual(result.cells.find((c) => c.z === -1).port, left.port)
    assert.deepEqual(result.cells.find((c) => c.z === 1).port, right.port)
  }
  const fit = editGrid(cells, { ...op, action: 'port', kind: 'strike', d: 4 })
  assert.equal(fit.cells[2].d, 7)
  assert.deepEqual(fit.cells[2].port, { k: 'strike', d: 5 })
  const single = [cell(), cell('drum', 0, 0, 1), left]
  assert.match(editGrid(single, { ...op, action: 'replace', kind: 'tank' }).error, /Remove/)
})

test('Distant obstructions reject both sides and automatic clearance respects the grid', () => {
  const c = cell('hull', 0, 0, 1)
  const cells = [cell(), c, mirrorCell(c), cell('truss', 0, 0, -3)]
  const op = { action: 'port', kind: 'mixed', d: 4, at: positionId(c) }
  assert.match(editGrid(cells, { ...op, mirror: true }).error, /blocked/)
  const change = editGrid(cells, op)
  assert(!change.error)
  assert(!c.port)
  const blocked = [...change.cells, cell('solar', 0, 0, 4)]
  assert.match(hazards(blocked)[0].reason, /Launch lane/)
  assert.equal(hazards(clearLanes(blocked)).length, 0)
  assert.deepEqual(hazards(change.cells), [])
})

test('Fitted decks power weapons, repairs and mining. Yard locks still apply to every installed unit.', () => {
  for (const k of systems.bay) {
    const s = start(),
      fit = starter(k),
      stats = profile(s, fit),
      bill = order(s, null, fit)
    assert.equal(fit.bay, k)
    assert.equal(stats.grid.bays.length, 1)
    assert.equal(stats.draw, 5 + parts[k].draw)
    assert.equal(bill.alloy, 18 + parts[k].alloy)
    if (k === 'hive') {
      assert(bill.error)
      assert(!act(s, 'outfit', { id: null, fit }))
      continue
    }
    assert.equal(bill.error, '')
    if (k === 'drill') assert.equal(stats.mining, 4)
    if (k === 'hospital') assert(stats.repair > 1.5)
    assert(act(s, 'outfit', { id: null, fit }))
    check(s)
    if (parts[k].alloy) {
      assert.equal(spare(s, parts[k]), 0)
      assert.equal(s.yard.made[k], 1)
      const bad = structuredClone(s)
      delete bad.yard.made[k]
      assert.equal(readSave(JSON.stringify(bad)), null)
    }
  }
})

test('High and low detail launch tunnels have physical depth on every face, including curved hulls', () => {
  for (const k of ['hull', 'drum', 'orb', 'cargo'])
    for (let d = 0; d < 6; d++)
      for (const detail of [true, false]) {
        const c = { ...cell(k, 1), port: { k: 'strike', d } }
        const node = moduleMesh(c, { paint: 0, form: 'rampart' }, cellMap([c]), deckMount, {
          detail,
          fast: !detail,
        })
        assert.deepEqual(node.userData.launchPort.direction, axes[d])
        assert(node.children.length <= 3)
        const box = new T.Box3().setFromObject(node, true)
        for (const x of [...box.min.toArray(), ...box.max.toArray()])
          assert(Math.abs(x) <= 10.01, k + ' ' + d + ' ' + x)
        const axis = new T.Vector3(...axes[d])
        const ray = new T.Raycaster(axis.clone().multiplyScalar(11), axis.clone().negate())
        const hits = ray.intersectObject(node)
        assert(hits.length > 0)
        assert(hits[0].distance > 9 && hits[0].distance < 11, k + ' ' + d + ' ' + hits[0].distance)
        for (const m of node.children) {
          assert(m.geometry.attributes.normal.array.every(Number.isFinite))
          m.geometry.dispose()
          m.material.dispose()
        }
      }
})

test('Simulated departures leave the actual port, inherit the moving host velocity, then guide independently', () => {
  const s = career()
  for (const f of deckPlans) {
    const g = new Flight(trialState(s, null, f), 'trial'),
      a = g.ship
    Object.assign(a, { vx: 47, vy: 31, vz: 13, angle: 1.38, ax: 26, ay: 18 })
    assert(g.command(1))
    const wing = g.drones,
      live = wing.filter((d) => !d.wait)
    assert.equal(wing.length, a.stats.fighters)
    assert.equal(live.length, a.stats.grid.bays.length)
    if (f.name === 'Vigil') assert.equal(wing.filter((d) => d.fighter).length, 10)
    for (const d of live) {
      near(dist(d, mountOrigin(a, d.bay, g.elapsed, 0.49)), 0)
      const dir = rotateBody(axes[d.bay.d], attitude(a, g.elapsed))
      const speed = Math.hypot(d.vx - a.vx, d.vy - a.vy, d.vz - a.vz)
      for (const key of ['x', 'y', 'z']) near(d['v' + key] - a['v' + key], speed * dir[key])
      assert(d.d < (0.43 * a.d) / a.stats.grid.span.length)
    }
    const next = wing.find((d) => d.wait)
    near(next.wait, gap)
    for (let i = 0; i < 20; i++) g.tick()
    assert(next.age > 0)
    for (let i = 0; i < 240; i++) g.tick()
    assert(g.drain().some((e) => e.type === 'droneFire' && !e.enemy))
  }
})

test('Blowing off an integrated deck halts its queue, leaves launched craft free and persists through salvage and dock repair', () => {
  const s = start()
  const f = hull([
    cell(),
    cell('truss', 1),
    { ...mount(), x: 2 },
    cell('main', 0, 1, 0, 1),
    cell('battery', -1),
    cell('solar', 0, 0, 1, 4),
  ])
  assert(act(s, 'outfit', { fit: f, id: null }))
  const g = new Flight(s),
    a = g.ship
  const joint = a.sections.find((q) => q.k === 'truss'),
    q = a.sections.find((q) => q.k === 'strike')
  assert.equal(q.slot, 'bay')
  assert.equal(q.cell.k, 'drum')
  assert(g.command(1))
  breach(g, a, joint, joint.max)
  assert(q.lost && q.hp === q.max)
  g.updateDrones(STEP)
  assert.equal(g.drones.length, 1)
  assert.equal(a.disabled[4], true)
  assert.equal(a.stats.grid.bays.length, 0)
  for (const b of g.enemies) g.hit(b, 1000000)
  g.tick()
  assert(act(s, 'battle', g))
  check(s)
  assert.equal(vessel(s).disabled[4], true)
  assert.equal(s.drift.earth.returns.strike, 1)
  assert.equal(spare(s, parts.strike), 0)
  assert(act(s, 'recover'))
  assert.equal(spare(s, parts.strike), 1 + (g.prizes.strike || 0))
  assert(act(s, 'service', { id: s.hull, mode: 'part', i: joint.i }))
  const repaired = act(s, 'service', { id: s.hull, mode: 'part', i: q.i })
  assert.equal(repaired.spares.strike, 1)
  assert.equal(fitFor(s).grid, f.grid)
  assert.equal(vessel(s).disabled[4], false)
  check(s)
})
