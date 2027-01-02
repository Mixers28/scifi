// Cross-system tests use the same orders, physics ticks and checkpoint formats as the game.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { act, newCampaign } from '../src/sol/campaign.js'
import { fitFor } from '../src/sol/yard.js'
import { presets } from '../src/sol/airframe.js'
import { barred, interceptBlocker, stranded } from '../src/sol/recovery.js'
import { Flight, STEP } from '../src/sol/flight.js'
import { arrive, campaign, resume } from '../tools/linked-campaign.js'
import { breach, vessel } from '../src/sol/damage.js'
import { decks } from '../src/sol/departure.js'
import { assigned } from '../src/sol/airCondition.js'
import { crew, grade, post } from '../src/sol/pilots.js'
import { dispatch, beacons } from '../src/sol/lifeboat.js'
import { pilot } from '../src/sol/rescueTraining.js'

function convoy(craft) {
  const s = newCampaign()
  s.alloy = 100
  if (craft) assert.ok(act(s, 'assignWing', { id: 0, wing: [{ ...craft, n: 1 }] }))
  const fit = { ...fitFor(s), name: 'Patrol lead' }
  delete fit.wing
  assert.ok(act(s, 'outfit', { id: null, fit }))
  assert.equal(s.escort, 0)
  return resume(s)
}

for (const role of ['flagship', 'escort', 'reserve']) {
  test(
    'Drive loss on the ' + role + ' follows the convoy through withdrawal, save, repair and intercept',
    () => {
      let s = convoy()
      const g = new Flight(s, 'fight', arrive(s).transfer(s))
      const a = role === 'flagship' ? g.ship : g.wing
      const id = a.fleetId
      const engine = a.sections.find((q) => q.slot === 'engine')
      breach(g, a, engine, engine.max)
      assert.ok(a.disabled[2])
      assert.ok(act(s, 'withdraw', g))
      assert.equal(act(s, 'withdraw', g), null)
      if (role === 'reserve') assert.ok(act(s, 'escort', null))
      s = resume(s)
      assert.equal(stranded(s), id)
      assert.equal(interceptBlocker(s), id)
      assert.equal(barred(s, 'fight'), false)
      assert.equal(barred(s, 'fly'), true)
      const before = structuredClone(s)
      assert.equal(act(s, 'fly', { id: 'luna' }), null)
      assert.equal(arrive(s).transfer(s), null)
      assert.deepEqual(s, before)
      assert.ok(act(s, 'service', { id, mode: 'dock' }))
      assert.equal(s.day, before.day + 1)
      assert.equal(s.alloy, before.alloy - 2)
      s = resume(s)
      assert.equal(interceptBlocker(s), null)
      const approach = arrive(s)
      const next = new Flight(s, 'fight', approach.transfer(s))
      assert.ok(next.orbit)
      assert.equal(approach.transfer(s), null)
      assert.ok(next.humans.every((a) => !a.disabled[2]))
      assert.ok(act(s, 'withdraw', next))
    },
  )
}

test('Only a campaign encounter without pending salvage can accept a campaign approach', () => {
  const s = newCampaign()
  assert.ok(act(s, 'win'))
  assert.equal(arrive(s).transfer(s), null)
  assert.ok(act(s, 'recover'))
  assert.ok(arrive(s).transfer(s))
  assert.ok(act(s, 'fly', { id: 'luna' }))
  assert.equal(arrive(s).transfer(s), null)
  assert.ok(arrive(s, { practice: true }).transfer(s)?.practice)
})

test('A cycling escort wing holds the first shot for the commander, then launches on detection', () => {
  for (const craft of presets) {
    const s = convoy(craft)
    const g = new Flight(s, 'fight', arrive(s, { coast: true }).transfer(s))
    const delay = g.orbit.alert
    const [d] = g.air.units
    assert.ok(delay > 5 && d.cycle && d.source === g.wing)
    while (g.elapsed < delay - STEP) {
      g.tick()
      assert.ok(g.orbit.alert > 0)
      assert.equal(d.phase, 'ready')
      assert.equal(g.damage, 0)
    }
    for (let i = 0; i < 120 && !d.airborne; i++) g.tick()
    assert.equal(g.orbit.alert, 0)
    assert.ok(d.airborne)
  }
})

test('An explicit fighter launch still works in the sensor gap', () => {
  const s = convoy(presets[0])
  const g = new Flight(s, 'fight', arrive(s, { coast: true }).transfer(s))
  assert.ok(g.air.order(g, 'launch', g.air.units))
  g.tick()
  assert.ok(g.orbit.alert > 0)
  assert.ok(g.air.units[0].airborne)
})

test('Earn a hull and wing, lose the port over Mars, fit recovered equipment and fly the same crew against the raid', () => {
  const { damaged, rebuilt, final, trace } = campaign()
  const id = damaged.hull
  assert.deepEqual(damaged.owned, [0, id])
  assert.equal(damaged.here, 'mars')
  assert.equal(damaged.yard.plans[0].name, 'Wayfarer')
  assert.deepEqual(damaged.bases, ['luna'])
  assert.ok(damaged.tech.includes('ion'))
  assert.equal(decks(vessel(damaged)).length, 0)
  assert.equal(damaged.yard.frames, 1)
  assert.ok(assigned(damaged, id).every((d) => d.hp && d.hp < d.max))
  const [port] = decks(vessel(rebuilt))
  assert.ok(port.inset && port.k === 'strike')
  assert.equal(rebuilt.yard.frames, undefined)
  assert.deepEqual(rebuilt.airDamage, damaged.airDamage)
  assert.deepEqual(rebuilt.pilots, damaged.pilots)
  assert.equal(rebuilt.day, damaged.day + 3)
  assert.notEqual(fitFor(rebuilt).grid, fitFor(damaged).grid)
  assert.equal(rebuilt.yard.plans[0].grid, fitFor(damaged).grid)
  assert.equal(final.here, 'luna')
  assert.equal(final.battles, 3)
  assert.ok(crew(final).every((p) => p.missions === 2 && p.sorties >= 3 && grade(p.xp) > 0))
  const raid = trace.find((e) => e.action === 'raid')
  assert.ok(raid.serviced && raid.docked && raid.sorties > raid.docked)
})

for (const immediate of [true, false]) {
  test(
    'An orbital ejection, ' +
      (immediate ? 'drone pickup in combat' : 'recovery from orbit') +
      ' and return to the replacement fighter survive a reload',
    () => {
      let s = JSON.parse(readFileSync('examples/wing/before.json', 'utf8'))
      const g = new Flight(s, 'fight', arrive(s).transfer(s))
      assert.ok(g.orbit && g.ship.z > 0)
      assert.ok(g.air.order(g, 'cycle', g.air.units))
      let pickups = 0
      for (let i = 0; i < 5400 && g.phase === 'active'; i++) {
        if (i % 30 === 0) pilot(g)
        if (immediate && beacons(g).length) assert.equal(dispatch(g), 1)
        g.tick()
        for (const q of g.drain()) if (q.type === 'rescued') pickups++
      }
      assert.equal(g.phase, 'victory')
      assert.equal(pickups, Number(immediate))
      assert.ok(act(s, 'battle', g))
      s = resume(s)
      const id = s.hull
      const [pod] = g.air.pods
      assert.ok(Number.isFinite(pod.z) && Math.abs(pod.z) > 1)
      const saved = crew(s)[pod.pilot.id]
      assert.equal(saved.post, -1)
      assert.equal(saved.at, immediate ? undefined : 'saturn')
      assert.ok(saved.xp > 0)
      assert.equal(saved.last, post(id, 2))
      assert.equal(assigned(s, id)[2].hp, 0)
      assert.equal(!!act(s, 'rescuePilots'), !immediate)
      assert.equal(act(s, 'rescuePilots'), null)
      assert.ok(act(s, 'recover'))
      s = resume(s)
      const alloy = s.alloy
      const bill = act(s, 'serviceWing', { id, index: 'all', where: immediate ? 'carrier' : 'yard' })
      assert.equal(bill.lost, 1)
      assert.equal(bill.damaged, 2)
      assert.equal(s.alloy, alloy - bill.alloy + bill.extra)
      assert.equal(act(s, 'assignPilot', { id: saved.id, post: saved.last }).ship, id)
      s = resume(s)
      const next = new Flight(s, 'fight', arrive(s).transfer(s))
      const d = next.air.units[2]
      assert.equal(d.hp, d.max)
      assert.equal(d.phase, 'ready')
      assert.equal(d.pilot.id, saved.id)
      assert.equal(d.pilot.xp, saved.xp)
      assert.equal(d.pilot.rescues, 1)
      assert.ok(next.air.order(next, 'launch', [d]))
      next.tick()
      assert.ok(d.airborne)
    },
  )
}

test('The last usable strike craft or an armed escort can cover a lost gun, grounded wings cannot', () => {
  let s = convoy(presets[0])
  const lead = s.hull
  assert.ok(act(s, 'flag', 0))
  const g = new Flight(s, 'fight', true)
  const gun = g.ship.sections.find((q) => q.slot === 'gun')
  breach(g, g.ship, gun, gun.hp)
  // Force a hit that leaves the only interceptor under its airworthiness limit.
  const [d] = g.air.units
  d.hp = d.ceiling = 16
  assert.ok(act(s, 'withdraw', g))
  s = resume(s)
  assert.equal(s.escort, lead)
  assert.equal(barred(s, 'fight'), false)
  assert.ok(act(s, 'escort', null))
  assert.equal(barred(s, 'fight'), true)
  assert.equal(interceptBlocker(s), 0)
  const strandedWing = new Flight(s, 'fight', true)
  assert.equal(strandedWing.air.units[0].phase, 'grounded')
  for (const i of [0, 1, 5, 6, 7]) assert.equal(strandedWing.command(i), false)

  // Reverse the roles to verify the escort's custom wing follows the same rule.
  const flipped = structuredClone(s)
  assert.ok(act(flipped, 'flag', lead))
  assert.ok(act(flipped, 'escort', 0))
  const other = new Flight(flipped)
  for (const q of other.ship.sections)
    if (q.slot === 'gun' || q.slot === 'bay') breach(other, other.ship, q, q.hp)
  assert.ok(act(flipped, 'withdraw', other))
  assert.equal(barred(flipped, 'fight'), true)
  for (const fleet of [s, flipped]) {
    assert.ok(act(fleet, 'serviceWing', { id: 0, where: 'carrier', index: 0 }))
    const ready = resume(fleet)
    assert.equal(barred(ready, 'fight'), false)
    const flight = new Flight(ready, 'fight', arrive(ready).transfer(ready))
    if (ready.hull === 0) assert.ok(flight.command(1))
    for (let i = 0; i < 540; i++) flight.tick()
    assert.ok(flight.air.units[0].shots > 0)
  }
})
