import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { Flight, systems, STEP, lead, dist } from '../src/sol/flight.js'
import { aim, location, exposed, patches, casualties, breach, linked } from '../src/sol/damage.js'
import {
  cell,
  gridFit,
  decode,
  encode,
  forms,
  axes,
  mirrorCell,
  cellMap,
  validGrid,
  structure,
  positionId,
} from '../src/sol/grid.js'
import { newCampaign, act, readSave } from '../src/sol/campaign.js'
import { packSave, unpackSave, portable } from '../src/sol/portable.js'
import { parts, profile, order, trialState, spare, fitFor, validPlan, hardware } from '../src/sol/yard.js'
import { mountOrigin } from '../src/sol/balance.js'
import { Draft } from '../src/sol/drafting.js'
import { patterns, showcase } from '../src/sol/ships.js'
import { deckMount, dockHull, raider } from '../src/sol/bodies.js'
import { moduleMesh } from '../src/sol/modules3d.js'
const career = () => {
  const s = readSave(readFileSync('examples/07-Shipyard.json', 'utf8'))
  delete s.yard
  return s
}
const flight = (s = newCampaign()) => new Flight(s, 'fight')
const custom = (path = false, s = newCampaign()) => {
  const cells = [
    cell(),
    cell('truss', -1),
    cell('battery', -2),
    cell('main', 1, 0, 0, 1),
    cell('solar', 0, 1, 0, 2),
    cell('mixed', 0, -1, 0, 3),
  ]
  if (path) cells.push(cell('drum', -1, 1), cell('orb', -2, 1))
  const fit = gridFit({ name: 'Mend', paint: 3 }, cells)
  return new Flight(trialState(s, null, fit), 'trial')
}
const breakOff = (g, b, i) => g.hit(b, b.sections[i].max + 1, i, 0, true)
const piece = (a, k) => a.sections.find((q) => q.k === k)
const roundtrip = (s) => {
  assert.deepEqual(readSave(JSON.stringify(s)), s)
  assert.deepEqual(unpackSave(packSave(s)), portable(s))
}
test('A single cut severs a weapon and halts the mount, point defense, salvos and a charged rail', () => {
  const g = custom(false, career()),
    a = g.ship
  a.shield = 0
  assert.ok(g.command(7))
  const link = piece(a, 'truss'),
    gun = piece(a, 'battery')
  const before = mountOrigin(a, piece(a, 'main').cell, 0)
  breakOff(g, a, link.i)
  assert.equal(g.lost, 2)
  assert.equal(gun.hp, gun.max)
  assert.ok(link.lost && gun.lost && a.disabled[1])
  assert.equal(g.rail, null)
  assert.equal(a.stats.grid.guns.length, 0)
  assert.equal(a.stats.firepower, 0)
  const after = mountOrigin(a, piece(a, 'main').cell, 0)
  assert.equal(dist(before, after), 0)
  for (const i of [0, 5, 6, 7]) assert.equal(g.command(i), false)
  g.fire(a, g.target, true)
  g.turrets(1)
  assert.deepEqual([g.rounds.length, g.missiles.length], [0, 0])
  assert.equal(g.debris.length, 2)
  assert.equal(g.craft.length, g.humans.length + g.enemies.length)
})
test('A second path prevents separation even with a destroyed truss. A second cut frees the branch.', () => {
  const g = custom(true),
    a = g.ship
  const gun = piece(a, 'battery'),
    truss = piece(a, 'truss')
  breakOff(g, a, truss.i)
  assert.ok(gun.hp && !gun.lost && linked(a.sections).has(gun.i))
  assert.ok(a.stats.grid.guns.includes(gun.cell))
  g.fire(a, g.target, true)
  assert.equal(g.rounds.length, 1)
  breakOff(g, a, piece(a, 'drum').i)
  assert.ok(gun.lost && piece(a, 'orb').lost)
  assert.equal(g.lost, 4)
  assert.equal(a.stats.grid.guns.length, 0)
})
test('Hits are absorbed by shields first, then select the exposed installed module in all three axes', () => {
  const g = custom(false, career()),
    a = g.ship
  for (const k of ['main', 'solar', 'mixed', 'battery']) {
    const q = piece(a, k),
      p = location(a, q, 0)
    assert.equal(exposed(a, 0, 0, p).k, k)
    g.hit(a, 10, 0, 0, false, p)
    assert.equal(q.hp, q.max)
    const shield = a.shield
    a.shield = 0
    g.hit(a, 15, 0, 0, false, p)
    assert.equal(q.hp, q.max - 15)
    a.shield = shield
  }
  assert.equal(patches(a).length, 4)
})
test('Fleet hardware fails by slot, hull life continues and repair drones honor an explicit priority', () => {
  const g = flight(),
    a = g.ship
  const old = a.stats.thrust
  g.hit(a, 45, 1)
  g.hit(a, 7, 4)
  g.priority = { ship: a, q: a.sections[4] }
  assert.ok(g.command(2))
  g.updateDrones(0.12)
  assert.ok(a.sections[4].hp > a.sections[4].max - 7)
  assert.equal(a.sections[1].hp, a.sections[1].max - 45)
  breakOff(g, a, 2)
  assert.ok(a.stats.thrust < old * 0.18 && a.hp > 0 && a.disabled[2])
  for (let n = 0; n < 200; n++) g.updateDrones(STEP)
  assert.ok(a.sections[1].hp === a.sections[1].max && !a.sections[2].hp)
  assert.equal(casualties(a).length, 1)
})
test('Removing a deck limits future orders, not deployed craft. Loss of power derates cooling and shields.', () => {
  const g = custom(false, career()),
    a = g.ship
  assert.ok(g.command(1))
  const n = g.drones.length
  a.shield = 0
  const cooling = a.stats.cooling,
    hp = a.maxShield
  breakOff(g, a, piece(a, 'solar').i)
  assert.ok(a.bus < 1 && a.stats.cooling < cooling && a.maxShield < hp)
  breakOff(g, a, piece(a, 'mixed').i)
  assert.equal(a.stats.fighters, 0)
  for (const i of [1, 2, 3, 4]) {
    g.cds[i] = 0
    assert.equal(g.command(i), false)
  }
  g.updateDrones(0.1)
  assert.equal(g.drones.length, n)
  assert.equal(g.jammed, 0)
  assert.equal(g.marked, 0)
})
test('Duplicate guns, bays and engines remain independent. A broken command core ends the sortie.', () => {
  const s = career(),
    g = new Flight(trialState(s, null, showcase[1]), 'trial'),
    a = g.ship
  a.shield = 0
  for (const [slot, key] of [
    ['gun', 'guns'],
    ['bay', 'bays'],
    ['engine', 'engines'],
  ]) {
    const q =
      a.sections.find((p) => p.slot === slot && p.links.length === 1 && !p.lost) ||
      a.sections.find((p) => p.slot === slot && !p.lost)
    const n = a.stats.grid[key].length
    assert.ok(n > 1)
    breakOff(g, a, q.i)
    assert.equal(a.stats.grid[key].length, n - 1)
    assert.ok(!a.stats.grid[key].includes(q.cell))
  }
  assert.ok(g.command(1) && g.command(0))
  const core = a.sections[0]
  breach(g, a, core, core.hp - 1)
  g.hit(a, 2, 0, 0, false, a)
  assert.equal(a.hp, 0)
  g.tick()
  assert.equal(g.phase, 'defeat')
})
test('Weapons fire at the chosen physical mount. A fired round keeps its order after retargeting.', () => {
  const g = flight(),
    a = g.ship,
    b = g.target
  const dirs = []
  for (let i = 0; i < systems.length; i++) {
    g.part = i
    g.fire(a, b, true)
    const r = g.rounds.at(-1)
    const v = lead(a, aim(b, i, g.elapsed), 510)
    assert.ok(Math.abs(r.vx - v.x * 510) < 1e-8 && Math.abs(r.vy - v.y * 510) < 1e-8)
    dirs.push([r.vx, r.vy, r.vz].join())
  }
  assert.equal(new Set(dirs).size, 6)
  assert.deepEqual(
    g.rounds.map((r) => r.part),
    [0, 1, 2, 3, 4, 5],
  )
  g.part = 4
  g.salvo(a, b, 3)
  g.part = 0
  assert.ok(g.missiles.every((m) => m.part === 4 && m.goal === b))
})
test('An enemy deck launches independently of its guns. Killing the deck and flak or jamming clear the threat.', () => {
  for (const jam of [true, false]) {
    const g = flight(),
      b = g.target
    b.deck = 0
    breakOff(g, b, 1)
    g.advanceFoe(b, STEP)
    assert.equal(g.swarm.length, 1)
    breakOff(g, b, 4)
    assert.equal(b.disabled[4], true)
    b.deck = 0
    g.advanceFoe(b, STEP)
    assert.equal(g.swarm.length, 1)
    if (jam) g.command(3)
    else {
      const d = g.swarm[0]
      g.command(6)
      const f = g.flak[0]
      Object.assign(f, { x: d.x, y: d.y, z: d.z, fuse: 0 })
      g.kinetics(STEP)
    }
    g.raiders(0.01)
    assert.equal(g.swarm.length, 0)
    assert.equal(g.rounds.length, 0)
  }
})
test('Spine separates drive and bay with inherited momentum. Their own HP and prize eligibility survive.', () => {
  const g = flight(),
    b = g.target
  Object.assign(b, { vx: 94, vy: -37, vz: 45 })
  const pre = location(b, b.sections[4], g.elapsed)
  breakOff(g, b, 5)
  assert.deepEqual(b.disabled, [false, false, true, false, true, true])
  assert.equal(g.debris.length, 3)
  const piece = g.debris.find((p) => p.section.i === 4)
  assert.ok(piece.section.hp === piece.section.max && dist(pre, piece) < 1e-8)
  const vx = b.vx,
    vy = b.vy
  g.tick()
  assert.ok(dist(pre, piece) > 0.5 && piece.age > 0 && Math.abs(piece.vx - vx) < 36)
  assert.ok(b.vx === vx && b.vy === vy && b.ax === 0)
  breakOff(g, b, 1)
  assert.ok(b.captured)
  assert.deepEqual(g.prizes, { boost: 1, strike: 1 })
  breakOff(g, b, 1)
  assert.equal(g.boarded, 1)
})
test('Scratched and destroyed equipment cannot be claimed. A successful capture also works on an unbroken spine.', () => {
  for (const damage of [0, 1, 200]) {
    const g = flight(),
      b = g.target
    if (damage) g.hit(b, damage, 4)
    breakOff(g, b, 2)
    breakOff(g, b, 1)
    assert.ok(b.captured)
    assert.deepEqual(g.prizes, damage ? {} : { strike: 1 })
  }
})
test('Wreck, including exact intact gear, survives save exchange. Both routes grant one usable copy. Trials stay isolated.', () => {
  for (const route of ['recover', 'dock']) {
    const s = newCampaign(),
      g = flight(s),
      b = g.target
    breakOff(g, b, 5)
    breakOff(g, b, 1)
    assert.equal(s.yard, undefined)
    const r = act(s, 'win', { loss: 0.2, boarded: 1, lost: 4, prizes: g.prizes })
    assert.equal(r.days, 4)
    assert.deepEqual(s.crates.earth, { boost: 1, strike: 1 })
    roundtrip(s)
    const saved = unpackSave(packSave(s))
    assert.deepEqual(act(saved, route).intact, g.prizes)
    assert.equal(saved.crates, undefined)
    assert.equal(act(saved, route), null)
    const f = { ...fitFor(saved), engine: 'boost', bay: 'strike' }
    assert.equal(spare(saved, parts.boost), 1)
    assert.equal(order(saved, 0, f).alloy, 0)
    const before = structuredClone(saved)
    const trial = new Flight(trialState(saved, 0, f), 'trial')
    trial.ship.shield = 0
    breakOff(trial, trial.ship, 2)
    assert.ok(trial.ship.disabled[2])
    assert.deepEqual(saved, before)
    const built = act(saved, 'outfit', { id: 0, fit: f })
    assert.ok(built)
    assert.equal(spare(saved, parts.boost), 0)
    assert.equal(saved.alloy, before.alloy + built.extra)
    assert.equal(flight(saved).ship.stats.thrust, profile(saved, f).thrust)
    roundtrip(saved)
  }
})
test('Unsupported or excessive cargo cannot enter the ledger. Full bins recycle surplus once.', () => {
  for (const bad of [
    { rift: 1 },
    { truss: 2 },
    { boost: 12 },
    { strike: 1.5 },
    { mixed: 1 },
    { evil: 1 },
    { hive: 0 },
    null,
  ]) {
    const s = newCampaign()
    act(s, 'win')
    s.crates = { earth: bad }
    assert.equal(readSave(JSON.stringify(s)), null)
    delete s.wreck.earth
    s.crates.earth = { boost: 1 }
    assert.equal(readSave(JSON.stringify(s)), null)
  }
  const s = newCampaign()
  s.yard = { made: { boost: 47 }, ships: {} }
  act(s, 'win', { prizes: { boost: 3 } })
  const r = act(s, 'recover')
  assert.equal(r.scrap, 2)
  assert.equal(r.intact.boost, 1)
  assert.equal(s.yard.made.boost, 48)
  roundtrip(s)
})

test('Shape codes round-trip in every orientation and full roll, including legacy blueprints.', () => {
  const old = patterns.slice(0, 5)
  for (const f of old) {
    assert.ok(validGrid(f))
    assert.equal(encode(decode(f.grid)), f.grid)
  }
  for (const k of ['drum', 'orb', 'prow', 'fin']) {
    for (let d = 0; d < 24; d++) {
      const part = cell(k, 1, 0, 0, d),
        cells = [cell(), part]
      const code = encode(cells)
      assert.deepEqual(decode(code), cells)
      assert.deepEqual(mirrorCell(mirrorCell(part)), part)
    }
  }
})
test('Research controls construction, trials, saves and hull form bonuses independently of core balance', () => {
  const a = newCampaign()
  a.alloy = 500
  const base = showcase[0]
  assert.ok(!order(a, null, base).error)
  const bare = profile(a, base)
  for (const form of ['rampart', 'delta', 'halo']) {
    const style = { ...base, form }
    const s = structuredClone(a)
    const bill = order(s, null, style)
    assert.ok(bill.trial && bill.locks.length && bill.error.includes('Research'))
    const temp = trialState(s, null, style)
    assert.equal(fitFor(temp).form, form)
    assert.ok(act(s, 'plan', style))
    roundtrip(s)
    assert.equal(act(s, 'outfit', { id: null, fit: style }), null)
    s.tech.push(forms[form].need)
    assert.ok(act(s, 'outfit', { id: null, fit: style }))
    const stats = profile(a, style)
    if (form === 'rampart') assert.ok(stats.hull > bare.hull && stats.mass > bare.mass)
    if (form === 'delta')
      assert.ok(stats.hull < bare.hull && stats.mass < bare.mass && stats.grid.turn > bare.grid.turn)
    if (form === 'halo') assert.ok(stats.shield > bare.shield && stats.grid.turn > bare.grid.turn)
    s.tech = []
    assert.equal(readSave(JSON.stringify(s)), null)
  }
  for (const [k, need] of [
    ['prow', 'fab'],
    ['fin', 'fusion'],
  ]) {
    const f = gridFit({ ...base, name: 'Latch' }, [...decode(base.grid), cell(k, 0, 1, 0, 2)])
    assert.match(order(a, null, f).error, /Research/)
    const b = structuredClone(a)
    b.tech = [need]
    assert.equal(order(b, null, f).error, '')
  }
  for (const bad of [55, '', 'toString', '__proto__', 'ark', false, null, {}])
    assert.ok(!validPlan({ ...base, form: bad }))
})
test('A builder style change is undoable, survives actual edits, and can be refitted without changing sockets.', () => {
  const s = career(),
    d = new Draft(s, { fit: showcase[0] })
  assert.equal(d.fit.form, undefined)
  d.load({ ...d.fit, form: 'delta' })
  assert.equal(d.fit.form, 'delta')
  d.back(false)
  assert.equal(d.fit.form, undefined)
  d.back(true)
  d.brush('orb')
  d.step(2)
  assert.equal(d.fit.form, 'delta')
  assert.equal(d.model.form, 'delta')
  const bill = act(s, 'outfit', { id: null, fit: d.fit })
  assert.ok(bill && s.hull === 4)
  roundtrip(s)
  const fit = { ...d.fit, form: 'rampart' }
  const upgrade = act(s, 'outfit', { id: 4, fit })
  assert.equal(upgrade.days, 2)
  assert.equal(fitFor(s).grid, d.fit.grid)
  assert.equal(fitFor(s).form, 'rampart')
  roundtrip(s)
})
test('The new yard examples all fly, cost real resources and retain individually named 3D module pivots.', () => {
  assert.equal(patterns.length, 9)
  for (const f of showcase) {
    const s = career()
    const plan = order(s, null, f)
    assert.ok(plan.trial && !plan.error && plan.alloy > 0, f.name + ' ' + plan.error)
    const p = profile(s, f),
      cells = decode(f.grid)
    assert.ok(p.grid.axial > 0 && p.firepower > 0 && p.draw <= p.supply && p.fighters > 0)
    assert.ok(act(s, 'outfit', { fit: f, id: null }))
    roundtrip(s)
    const g = flight(s)
    assert.equal(g.ship.sections.length, cells.length)
    assert.equal(linked(g.ship.sections).size, cells.length)
    const hull = dockHull(0, hardware(s, f))
    assert.equal(hull.children.length, cells.length)
    const step = 92 / p.grid.span.length
    for (const n of hull.children) {
      const b = new T.Box3().setFromObject(n, true)
      const q = cells.find((c) => positionId(c) === n.userData.cellId)
      assert.ok(q && n.userData.item === q.k)
      for (const point of [b.min, b.max])
        point.toArray().forEach((x, i) => {
          assert.ok(
            Number.isFinite(x) && Math.abs(x - n.userData.pivot[i]) <= 0.501 * step,
            f.name + ' ' + q.k + ' ' + x + ' ' + n.userData.pivot[i],
          )
        })
    }
  }
})
test('All hostile models provide exactly six detachable components and their geometry follows the targeting pivots', () => {
  for (const k of ['dart', 'skiff', 'frigate', 'cruiser', 'archon']) {
    const ship = raider(k)
    assert.deepEqual(
      ship.children.map((c) => c.name),
      systems,
    )
    for (let i = 0; i < systems.length; i++) {
      const q = ship.children[i]
      assert.equal(q.userData.section, i)
      assert.ok(q.children.length >= 1)
      const box = new T.Box3().setFromObject(q, true)
      assert.ok(box.distanceToPoint(q.position) < 3.5)
      assert.ok(box.getSize(new T.Vector3()).length() > 8)
    }
  }
})

test('The yard stress test predicts which branches detach for every possible single cut in all nine hulls', () => {
  const s = career()
  let cuts = 0,
    branches = 0
  for (const fit of patterns) {
    const d = new Draft(s, { fit })
    const test = trialState(s, null, fit)
    for (const c of d.cells.slice(1)) {
      const g = new Flight(test, 'trial'),
        a = g.ship
      const id = positionId(c)
      const sever = a.sections.find((q) => positionId(q.cell) === id)
      const expected = (d.risks.get(id) || []).map(positionId).sort((a, b) => a - b)
      breach(g, a, sever, sever.max)
      const actual = casualties(a)
        .filter((q) => q !== sever)
        .map((q) => positionId(q.cell))
        .sort((a, b) => a - b)
      assert.deepEqual(actual, expected, fit.name + ' ' + id)
      cuts++
      if (actual.length) branches++
    }
  }
  assert.ok(cuts > 200 && branches > 12)
})
test('Tracking holds an impact briefly, follows the next live contact, and respects manual target changes', async () => {
  const { tracked } = await import('../src/sol/watch.js')
  const g = flight()
  const r = { watch: false, twist: 0, tilt: 0, zoom: 1, overlay: { g, w: 400, top: 90, bottom: 618 } }
  assert.equal(tracked(r), null)
  r.watch = true
  const a = g.target,
    b = g.enemies[1]
  assert.equal(tracked(r).ship, a)
  g.target = b
  assert.equal(tracked(r).ship, b)
  b.captured = true
  g.target = a
  assert.equal(tracked(r).ship, b)
  g.elapsed += 1.4
  assert.equal(tracked(r).ship, a)
  assert.equal(tracked(r).diameter, 276)
})

import { clearHandles } from '../src/sol/handles.js'
test('Small landscape snap guides stay reachable beside the style and stress tools', () => {
  const controls = [
    { left: 74, right: 159, top: 6, bottom: 33 },
    { left: 227, right: 358, top: 99, bottom: 126 },
  ]
  const markers = [
    [142, 37],
    [222, 95],
    [182, 20],
    [182, 111],
    [132, 82],
    [230, 48],
  ].map(([x, y], i) => ({ x, y, i }))
  clearHandles(markers, { x: 182, y: 65 }, 364, 130, 12.5, controls)
  for (const a of markers) {
    assert.ok(a.x >= 13 && a.x <= 351 && a.y >= 13 && a.y <= 117)
    for (const b of controls)
      assert.ok(a.x <= b.left - 13 || a.x >= b.right + 13 || a.y <= b.top - 13 || a.y >= b.bottom + 13)
    for (const b of markers) if (a !== b) assert.ok(Math.abs(a.x - b.x) >= 25 || Math.abs(a.y - b.y) >= 25)
  }
  assert.deepEqual(markers[4], { x: 132, y: 82, i: 4 })
})

import { braced } from '../src/sol/brace.js'
test('Calypso II can be assembled by hand. Two trusses retain the aft drive on the same hit.', () => {
  const s = career(),
    d = new Draft(s, { fit: showcase[0] })
  assert.equal(d.step(4), '')
  assert.equal(d.step(1), '')
  assert.deepEqual({ ...d.fit, name: braced.name }, braced)
  assert.deepEqual(JSON.parse(readFileSync('models/breach/Calypso-II.ovhull')), braced)
  const test = (f) => {
    const g = new Flight(trialState(s, null, f), 'trial')
    const sphere = g.ship.sections.find((q) => q.cell.k === 'orb' && q.cell.x === 1)
    const n = sphere.max
    g.ship.shield = 0
    g.hit(g.ship, n, sphere.i)
    return [order(s, null, f).alloy, n, g.debris.length, g.ship.stats.grid.engines.length]
  }
  assert.deepEqual(test(showcase[0]), [44, 138, 10, 0])
  assert.deepEqual(test(braced), [48, 138, 1, 1])
})
