import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { act, newCampaign, readSave } from '../src/sol/campaign.js'
import { fitFor, trialState, validPlan, sameFit, fromPlan } from '../src/sol/yard.js'
import { Draft } from '../src/sol/drafting.js'
import { readHull, draftRoute, readDraftRoute } from '../src/sol/impact.js'
import { decks, exitPose, ejectionSpeed, railShift } from '../src/sol/departure.js'
import { Flight, STEP, dist } from '../src/sol/flight.js'
import { breach } from '../src/sol/damage.js'
import { performanceOf, occupied, presets, validWing, maxDesigns } from '../src/sol/airframe.js'
import { canLaunch, flightRange } from '../src/sol/airOps.js'
import { airModel } from '../src/sol/airModel.js'
import { packProfiles, readProfiles } from '../src/sol/cloud.js'
import { packSave, unpackSave } from '../src/sol/portable.js'
import { deckPlans, patterns } from '../src/sol/ships.js'
import { decode, gridFit, positionId } from '../src/sol/grid.js'

const flight = (i, n = 1) => ({ ...presets[i], n })
const wing = [flight(1), flight(2)]
const fit = (s, wing, id = s.hull) => act(s, 'assignWing', { id, wing })
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-5, a + ' ≉ ' + b)
function save(s) {
  const raw = JSON.stringify(s)
  assert.deepEqual(readSave(raw), s)
  assert.deepEqual(unpackSave(packSave(s)), s)
  const profiles = readProfiles(packProfiles({ campaign: raw, workshop: raw }))
  for (const key of ['campaign', 'workshop']) assert.deepEqual(JSON.parse(profiles[key]), s)
}
function range(assigned = wing, plan) {
  const s = newCampaign()
  const state = plan ? trialState(s, null, { ...plan, wing: assigned }) : s
  if (!plan) assert(fit(s, assigned))
  const g = new Flight(state, 'trial')
  flightRange(g)
  return g
}
function until(g, fn, seconds = 28) {
  for (let i = 0; i < seconds / STEP; i++) {
    if (fn()) return
    g.tick()
  }
  assert.fail(
    'Timed out at ' +
      g.elapsed +
      ': ' +
      g.air.units.map((d) => d.phase + '/' + d.ammo + '/' + d.hp).join(' '),
  )
}

test('Named blueprints and carrier complements survive campaign, profile and portable checkpoints independently', () => {
  const s = newCampaign(),
    legacy = JSON.stringify(s)
  save(s)
  assert.equal(JSON.stringify(readSave(legacy)), legacy)
  const input = structuredClone(wing)
  assert(act(s, 'craft', input[0]))
  assert(fit(s, input))
  input[0].name = 'Changed externally'
  assert.deepEqual(fitFor(s).wing, wing)
  assert.deepEqual(s.hangar, [presets[1]])
  assert(act(s, 'craft', { name: 'PEREGRINE', kit: '102003', damage: 1e6 }))
  assert.deepEqual(s.hangar, [{ name: 'PEREGRINE', kit: '102003' }])
  assert.deepEqual(fitFor(s).wing, wing)
  assert.equal(s.alloy, 10)
  assert.equal(s.day, 0)
  save(s)
  assert(act(s, 'scrapCraft', 0))
  assert.equal(s.hangar, undefined)
  assert.deepEqual(fitFor(s).wing, wing)
  save(s)
  assert(fit(s, []))
  assert.equal(s.yard.ships[0], undefined)
  const g = new Flight(s)
  assert.equal(g.air, undefined)
  assert(g.command(1))
  assert.equal(g.drones.length, 3)
  assert(g.drones.every((d) => d.life === 8))
})
test('Malformed equipment, duplicate flights and unauthorized assignments fail atomically', () => {
  const s = newCampaign(),
    good = flight(1)
  for (const c of [
    null,
    {},
    { ...good, name: '<button>' },
    { ...good, name: ' toad' },
    ...['', '0000000', '311000', '01-210', '111116', '１２３１２１', '20000x', 210001].map((kit) => ({
      ...good,
      kit,
    })),
  ]) {
    assert.equal(act(s, 'craft', c), null)
    assert.equal(fit(s, [c]), null)
    assert.equal(readSave(JSON.stringify({ ...s, hangar: [c] })), null)
  }
  assert.equal(act(s, 'assignWing', null), null)
  assert.equal(fit(s, [good], 3), null)
  assert.equal(fit(s, [good], '0'), null)
  for (const bad of [
    null,
    {},
    [flight(2, 2)],
    [good, good],
    [good, { ...good, name: good.name.toUpperCase() }],
    ...[0, -1, 1.5, 17, '2'].map((n) => [flight(1, n)]),
  ])
    assert.equal(fit(s, bad), null)
  assert.deepEqual(s, newCampaign())
  assert(fit(s, wing))
  const bad = { ...fitFor(s), wing: [flight(1, 19)] }
  assert.equal(validPlan(bad), false)
  assert.equal(trialState(s, 0, bad), null)
  assert.equal(readSave(JSON.stringify({ ...s, yard: { ...s.yard, ships: { 0: bad } } })), null)
  for (let i = 0; i < maxDesigns; i++) assert(act(s, 'craft', { ...good, name: 'Rune ' + i }))
  assert.equal(act(s, 'craft', good), null)
  assert.equal(act(s, 'scrapCraft', -1), null)
  save(s)
})
test('Carrier drafts, undo, trial, blueprint refits and portable hulls preserve the exact manifest', () => {
  const s = newCampaign()
  const p = structuredClone(deckPlans[0])
  const f = { ...p, wing: [flight(0, 5), flight(1, 3), flight(2, 4)] }
  assert.equal(occupied(f.wing), 16)
  assert(validPlan(f))
  assert(!sameFit(f, p))
  assert(act(s, 'plan', f))
  assert.deepEqual(fromPlan(s, null, s.yard.plans[0]), f)
  assert.deepEqual(readHull(JSON.stringify(f)), f)
  assert.deepEqual(readDraftRoute(draftRoute(f)), f)
  const draft = new Draft(s, { fit: f })
  draft.load({ ...f, paint: 3 })
  draft.back()
  assert.deepEqual(draft.fit, f)
  const edited = gridFit(f, decode(f.grid))
  assert.deepEqual(edited, f)
  assert.notEqual(edited.wing[0], f.wing[0])
  const original = JSON.stringify(s)
  const g = range(f.wing, p)
  assert.equal(g.air.units.length, 12)
  assert.equal(g.air.units.filter(canLaunch).length, 12)
  assert.equal(JSON.stringify(s), original)
  save(s)
  const large = {
    ...f,
    wing: Array.from({ length: 6 }, (_, i) => ({ ...flight(1), name: 'あ'.repeat(17) + i })),
  }
  assert.deepEqual(readDraftRoute(draftRoute(large)), large)
})
test('All 1,458 legal loadouts derive finite combat values. Craft hardpoints and meters remain independent.', () => {
  const keys = new Set()
  for (let i = 0; i < 243; i++)
    for (let c = 0; c < 6; c++) {
      const kit = i.toString(3).padStart(5, '0') + c
      const spec = performanceOf(kit)
      assert(validWing([{ name: 'Pike', kit, n: 1 }]))
      for (const key of [
        'hp',
        'speed',
        'force',
        'damage',
        'ammo',
        'repair',
        'range',
        'service',
        'cost',
        'size',
      ])
        assert(spec[key] > 0 && Number.isFinite(spec[key]))
      keys.add(kit)
    }
  assert.equal(keys.size, 1458)
  const baseline = performanceOf('110000')
  assert(baseline.force > performanceOf('110100').force)
  assert(baseline.speed < performanceOf('110100').speed)
  assert(baseline.repair > performanceOf('110010').repair)
  assert(baseline.hp < performanceOf('110010').hp)
  assert(baseline.ammo < performanceOf('110020').ammo)
  assert(baseline.range < performanceOf('111000').range)
})
test('All model sections have finite, indexed geometry, common dimensions, live drive sockets and bounded flight draws', () => {
  for (const kit of ['000101', '111020', '222212', '202211', '120012', '010205']) {
    for (const detail of [true, false]) {
      const group = airModel(kit, detail)
      const box = new T.Box3().setFromObject(group, true)
      near(box.max.x - box.min.x, 24)
      assert.equal(group.children.length, detail ? 9 : 1)
      const sockets = group.userData.nozzles
      assert(sockets.length >= 2)
      for (const [x, y, z, r] of sockets) assert(x > 10 && Number.isFinite(y + z + r) && r > 0)
      let draws = 0
      group.traverse((obj) => {
        if (!obj.isMesh) return
        draws++
        const geo = obj.geometry
        for (const attr of Object.values(geo.attributes)) assert(attr.array.every(Number.isFinite))
        assert(geo.index.array.every((i) => i < geo.attributes.position.count))
        geo.dispose()
        obj.material.dispose()
      })
      if (!detail) assert.equal(draws, 2)
    }
  }
})
test('The nose clears the launch rail before flight and the tail crosses the sill before stowage', () => {
  const value = (phase, clock) => railShift({ phase, clock })
  near(value('launch', 0), -0.5)
  near(value('launch', 0.1), 0)
  near(value('attack', 0.6), 0)
  near(value('dock', 0.4), 0)
  assert(value('dock', 0.6) > 0 && value('dock', 0.6) < 0.5)
  assert(value('dock', 0.74) > 0.5)
})
test('Launch inherits the live port velocity and position. Launch spam cannot duplicate a hull or bypass service.', () => {
  const g = range(),
    a = g.ship
  a.vx = 51
  a.vy = 17
  a.vz = 11
  assert(g.command(1))
  assert(!g.command(1))
  g.tick()
  for (const d of g.air.units) {
    assert.equal(d.phase, 'launch')
    assert.equal(d.sorties, 1)
    assert(g.drones.includes(d))
    const { point, dir, step } = exitPose(a, d.bay, g.elapsed)
    near(dist(point, d), 0)
    for (const k of ['x', 'y', 'z']) near(d['v' + k], a['v' + k] + dir[k] * ejectionSpeed(step))
  }
  assert(g.command(4))
  assert(g.drones.some((d) => !d.craft && d.kind === 4))
  const target = g.air.units[0]
  const other = g.air.units[1]
  assert(g.air.order(g, 'recall', [target]))
  until(g, () => target.phase === 'service')
  assert(!g.drones.includes(target))
  assert(g.drones.includes(other))
  assert(!g.command(1))
  near(dist(target, exitPose(a, target.bay, g.elapsed).point), 0)
  until(g, () => canLaunch(target))
  assert(g.command(1))
  g.tick()
  assert.equal(target.sorties, 2)
  assert.equal(other.sorties, 1)
})
test('Live point defense damages a named craft. It returns, repairs and reloads progressively, then flies again.', () => {
  const g = range([flight(1)])
  const d = g.air.units[0]
  const saved = JSON.stringify(g.state)
  assert(g.command(1))
  until(g, () => d.phase === 'return')
  assert(d.hp < d.max && d.shots > 0 && d.ammo < d.spec.ammo)
  assert(d.hp <= 0.35 * d.max || d.ammo === 0)
  const n = d.ammo
  until(g, () => d.phase === 'service')
  const hp = d.hp
  assert(d.recoveries === 1 && !d.airborne)
  assert.equal(g.drones.length, 0)
  assert(!g.command(1))
  until(g, () => d.hp > hp && d.ammo > n, 4)
  assert(d.phase === 'service' && d.ammo < d.spec.ammo)
  until(g, () => canLaunch(d))
  assert.equal(d.hp, d.max)
  assert.equal(d.ammo, d.spec.ammo)
  assert.equal(JSON.stringify(g.state), saved)
  assert(g.command(1))
  g.tick()
  assert.equal(g.drones[0], d)
  assert.equal(d.sorties, 2)
  assert(g.damage > 0)
})
test('Kinetic guns and torpedoes use real projectiles, target the current subsystem and consume a round', () => {
  for (const [i, gun] of ['autocannon', 'rail', 'torpedo'].entries()) {
    const g = range([flight(i)])
    g.part = 2
    assert(g.command(1))
    const d = g.air.units[0]
    until(g, () => d.shots > 0)
    const p = i === 2 ? g.missiles[0] : g.rounds[0]
    assert(p, gun)
    assert.equal(p.part, 2)
    assert.equal(p.goal, g.target)
    assert.equal(p.damage, d.spec.damage)
    assert.equal(!!p.rail, i === 1)
    assert.equal(d.ammo, d.spec.ammo - 1)
  }
})
test('An empty magazine initiates autonomous recovery. Auto-cycle returns a fully serviced gunship. Recall cancels cycling.', () => {
  const g = range([flight(2)])
  const d = g.air.units[0]
  assert(g.air.order(g, 'cycle', [d]))
  until(g, () => d.phase === 'return')
  assert.equal(d.ammo, 0)
  until(g, () => d.sorties === 2)
  assert.equal(d.ammo, d.spec.ammo)
  assert.equal(d.hp, d.max)
  assert(g.air.order(g, 'recall', [d]))
  assert(!d.cycle)
  until(g, () => canLaunch(d))
  for (let i = 0; i < 240; i++) g.tick()
  assert.equal(d.sorties, 2)
  assert.equal(d.recoveries, 2)
})
test('A moving, banking carrier recovers its original airframes through an attached port with serial final approaches', () => {
  const g = range([flight(1, 3)], patterns[0])
  g.command(1)
  g.level(1)
  g.order(-10, 110)
  const order = []
  for (let i = 0; i < 60 * 18; i++) {
    g.tick()
    if (i === 107) g.air.order(g, 'recall', g.air.units)
    const docked = g.air.units.filter((d) => d.phase === 'dock')
    assert(docked.length <= 1)
    for (const e of g.drain()) {
      if (e.type === 'sortie') order.push(g.elapsed)
      if (e.type === 'docked') {
        const d = e.craft
        near(dist(d, exitPose(g.ship, d.bay, g.elapsed).point), 0)
      }
    }
  }
  assert.equal(order.length, 3)
  assert(order[2] - order[0] > 0.5)
  assert(g.ship.x > -200 && g.ship.z > 10)
  assert(g.air.units.every((d) => d.recoveries === 1 && canLaunch(d)))
})
test('Destroying one port diverts returning craft. Losing every bay blocks launches and interrupts service.', () => {
  const g = range([flight(1, 3)], deckPlans[0])
  g.command(1)
  const d = g.air.units[0]
  until(g, () => d.phase === 'attack')
  const first = d.bay
  const destroy = (b) =>
    breach(
      g,
      g.ship,
      g.ship.sections.find((q) => q.cell && positionId(q.cell) === positionId(b)),
      1e5,
    )
  destroy(first)
  g.air.order(g, 'recall', [d])
  until(g, () => d.phase === 'service')
  assert.notEqual(positionId(d.bay), positionId(first))
  for (const b of [...decks(g.ship)]) destroy(b)
  g.air.order(g, 'recall', g.air.units)
  for (let i = 0; i < 100; i++) g.tick()
  assert(d.reserve)
  assert.equal(d.phase, 'service')
  assert(g.air.units.slice(1).every((d) => d.phase === 'hold'))
  assert(!g.command(1))
})
test('Destroyed craft cannot respawn during the battle. Surviving members and the next engagement are independent.', () => {
  const g = range([flight(0, 2)])
  g.command(1)
  until(g, () => g.air.units[0].phase === 'attack')
  const [d, other] = g.air.units
  g.airRange = false
  d.hp = 1
  d.x = g.target.x
  d.y = g.target.y
  d.z = g.target.z
  g.target.aa = 0
  g.tick()
  assert.equal(d.phase, 'lost')
  assert(!g.drones.includes(d))
  assert(!g.air.order(g, 'launch', [d]))
  assert(other.airborne)
  const next = new Flight(g.state, 'trial')
  assert(next.air.units.every((a) => canLaunch(a) && a.hp === a.max))
})
test('Custom escorts can auto-launch independently, accept individual recall, and retain their own assignments', () => {
  const s = { ...newCampaign(), owned: [0, 1], escort: 1 }
  assert(fit(s, [flight(0, 2)]))
  assert(fit(s, [flight(2)], 1))
  save(s)
  const g = new Flight(s)
  const [a, b] = g.air.for(g.ship),
    [c] = g.air.for(g.wing)
  until(g, () => c.airborne)
  assert(!a.airborne && !b.airborne)
  assert(g.command(1))
  g.tick()
  assert(g.drones.includes(a) && g.drones.includes(b))
  g.air.order(g, 'recall', [c])
  until(g, () => canLaunch(c))
  assert(a.airborne && b.airborne && !c.cycle)
  assert.deepEqual(fitFor(s, 1).wing, [flight(2)])
})

test('A destroyed flight deck stays offline across checkpoints. Reassigning cannot restore hardware.', () => {
  const s = newCampaign()
  assert(fit(s, wing))
  const g = new Flight(s)
  g.ship.shield = 0
  g.hit(g.ship, g.ship.sections[4].max, 4)
  assert(g.ship.disabled[4])
  for (const b of g.enemies) g.hit(b, 1e6)
  g.tick()
  assert.equal(g.phase, 'victory')
  assert(act(s, 'battle', g))
  const damaged = structuredClone(s.damage)
  save(s)
  assert(fit(s, [flight(1)]))
  assert.deepEqual(s.damage, damaged)
  assert.equal(fit(s, [flight(1, 2)]), null)
  assert.equal(fit(s, [flight(0)]), null)
  const next = new Flight(readSave(JSON.stringify(s)), 'fight')
  assert(next.ship.disabled[4])
  assert.equal(next.air.units.length, 1)
  assert(next.air.units[0].reserve)
  assert(!next.command(1))
  assert(fit(s, []))
  assert.deepEqual(s.damage, damaged)
  save(s)
})

test('A full two-carrier formation cycles 32 physical craft without sharing a port or swapping ships', () => {
  const fit = { ...deckPlans[0], wing: [flight(0, 8), flight(1, 8)] }
  const s = readSave(readFileSync(new URL('../examples/07-Shipyard.json', import.meta.url), 'utf8'))
  delete s.yard
  assert(act(s, 'outfit', { id: null, fit }))
  assert(act(s, 'outfit', { id: null, fit: { ...fit, name: 'Vigil Two' } }))
  assert.notEqual(s.escort, s.hull)
  s.log = s.log.slice(0, 15)
  save(s)
  const g = new Flight(s, 'trial')
  flightRange(g)
  const units = g.air.units
  assert.equal(units.length, 32)
  assert(g.command(1))
  until(g, () => units.every((d) => d.airborne))
  for (const d of units) {
    d.ammo--
    d.hp -= 10
  }
  assert(g.air.order(g, 'recall', units))
  let peak = 0
  until(
    g,
    () => {
      const lanes = new Set()
      for (const d of units.filter((d) => d.phase === 'dock' || d.phase === 'launch')) {
        const lane = d.source.fleetId + '/' + positionId(d.bay)
        assert(!lanes.has(lane))
        lanes.add(lane)
      }
      peak = Math.max(peak, lanes.size)
      assert.equal(g.drones.length, new Set(g.drones).size)
      return units.every(canLaunch)
    },
    45,
  )
  assert(peak >= 2)
  for (const [i, d] of units.entries()) {
    assert.equal(d.source, i < 16 ? g.ship : g.wing)
    assert.equal(d.recoveries, 1)
    assert.equal(d.hp, d.max)
    assert.equal(d.ammo, d.spec.ammo)
    assert(!d.cycle)
  }
  assert(g.air.order(g, 'launch', units))
  until(g, () => units.every((d) => d.sorties === 2))
})

test('The portable squadrons fill the correct berths, launch and recover from an imported workshop draft', () => {
  for (const [file, size, count] of [
    ['Wayfarer-Pair', 3, 2],
    ['Shearwater-Lance', 5, 4],
    ['Vigil-Wing', 16, 13],
  ]) {
    const text = readFileSync(new URL('../examples/wing/' + file + '.ovhull', import.meta.url), 'utf8')
    const plan = readHull(text)
    assert.deepEqual(JSON.parse(text), plan)
    assert.deepEqual(readDraftRoute(draftRoute(plan)), plan)
    const g = range(plan.wing, plan)
    assert.equal(g.ship.stats.fighters, size)
    assert.equal(occupied(plan.wing), size)
    assert.equal(g.air.units.length, count)
    assert(g.command(1))
    until(g, () => g.air.units.every((d) => d.airborne))
    assert(g.air.order(g, 'recall', g.air.units))
    until(g, () => g.air.units.every(canLaunch))
    assert(g.air.units.every((d) => d.recoveries === 1))
  }
})
