import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { act, newCampaign, readSave } from '../src/sol/campaign.js'
import { packProfiles, readProfiles } from '../src/sol/cloud.js'
import { Flight } from '../src/sol/flight.js'
import { flightRange, canLaunch } from '../src/sol/airOps.js'
import { assigned, airStatus, tail } from '../src/sol/airCondition.js'
import { presets, performanceOf } from '../src/sol/airframe.js'
import { wingOrder } from '../src/sol/wingService.js'
import { port } from '../src/sol/recovery.js'
import { fitFor, trialState, order } from '../src/sol/yard.js'
import { deckPlans } from '../src/sol/ships.js'
import { packSave, portable, unpackSave } from '../src/sol/portable.js'
import { pilot, sortie } from '../tools/sol-tour.js'

const checkpoint = (name = 'after') =>
  readSave(readFileSync(new URL('../examples/wing/' + name + '.json', import.meta.url), 'utf8'))
const flight = (p, n = 1) => ({ ...presets[p], n })
const assign = (s, wing, id = s.hull) => act(s, 'assignWing', { id, wing })
function fresh(wing = [flight(0, 2)]) {
  const s = newCampaign()
  assert(assign(s, wing))
  return s
}
const fix = (s, index = 'all', where = 'yard', kits = false, id = s.hull) =>
  act(s, 'serviceWing', { id, where, index, kits })
const save = (s) => {
  const raw = JSON.stringify(s)
  assert.deepEqual(readSave(raw), s)
  assert.deepEqual(unpackSave(packSave(s)), portable(s))
  const data = readProfiles(packProfiles({ campaign: raw, workshop: raw }))
  for (const key of ['campaign', 'workshop']) assert.deepEqual(JSON.parse(data[key]), s)
  return readSave(raw)
}
const until = (g, fn) => {
  for (let i = 0; i < 60 * 40 && g.phase === 'active' && !fn(); i++) g.tick()
  assert(fn())
}
function raid() {
  const s = fresh()
  s.raiders = [{ id: 'earth', grade: 7, eta: 10 }]
  const g = new Flight(s)
  assert(g.command(1))
  assert(g.air.order(g, 'cycle', g.air.units))
  return { s, g }
}

test('A Saturn victory, salvage, repair on the carrier, shipyard replacement and relaunch use the same tail numbers', () => {
  const s = checkpoint('before')
  const { g, counts } = sortie(s, 'fight', (g, i) => {
    if (i < 210) return
    if (i === 210) g.air.order(g, 'cycle', g.air.units)
    const priority = g.target.disabled[1] ? 2 : 1
    if (!g.target.disabled[priority]) while (g.part !== priority) g.subsystem()
    pilot(g)
  })
  assert.equal(g.phase, 'victory')
  assert.equal(counts.craftLost, 1)
  assert(!s.airDamage)
  assert(act(s, 'battle', g))
  assert.equal(act(s, 'battle', g), null)
  assert.deepEqual(s.airDamage, { 1: [68, 16, 0] })
  const recovered = act(s, 'recover')
  assert.equal(recovered.gain[0], 58)
  assert.equal(recovered.frames, 5)
  assert.deepEqual(portable(s), checkpoint())
  const loaded = save(s)
  const upcoming = new Flight(loaded)
  assert.deepEqual(upcoming.air.units.map(tail), ['Peregrine 01', 'Shrike 01', 'Shrike 02'])
  assert.deepEqual(upcoming.air.units.map(airStatus), ['Damaged', 'Grounded', 'Lost'])
  assert.deepEqual(
    upcoming.air.units.map((d) => d.hp),
    [68, 16, 0],
  )
  assert.deepEqual(
    upcoming.air.units.map((d) => d.phase),
    ['ready', 'grounded', 'lost'],
  )
  assert(upcoming.command(1))
  assert(upcoming.air.order(upcoming, 'cycle', upcoming.air.units))
  for (let i = 0; i < 60; i++) upcoming.tick()
  assert.deepEqual(
    upcoming.air.units.map((d) => d.sorties),
    [1, 0, 0],
  )
  assert(!upcoming.air.order(upcoming, 'cycle', upcoming.air.units.slice(1)))
  const carrier = structuredClone(loaded.damage)
  assert(fix(loaded, 0, 'carrier'))
  assert.deepEqual(loaded.airDamage[1], [92, 16, 0])
  assert(fix(loaded, 1))
  assert.deepEqual(loaded.airDamage[1], [92, 50, 0])
  const parts = loaded.yard.frames
  const rebuilt = fix(loaded, 2, 'yard', true)
  assert.equal(rebuilt.lost, 1)
  assert.equal(rebuilt.frames, 1)
  assert.equal(rebuilt.alloy, 0)
  assert.equal(loaded.yard.frames, parts - 1)
  assert(!('airDamage' in loaded))
  assert.deepEqual(loaded.damage, carrier)
  assert.deepEqual(portable(loaded), checkpoint('restored'))
  const patrol = new Flight(save(loaded))
  assert(patrol.air.units.every((d) => canLaunch(d) && d.hp === d.max && d.ammo === d.spec.ammo))
  assert(patrol.command(1))
  until(patrol, () => patrol.air.units.every((d) => d.sorties))
})

test('A tactical retreat records enemy fire, leaves a vacant slot and never charges a second day for the same flight', () => {
  const { s, g } = raid()
  until(g, () => g.air.units.some((d) => !d.hp))
  const current = g.air.units.map((d) => Math.round(d.hp))
  assert(current[0] > 0 && current[0] < 50)
  assert(act(s, 'withdraw', g))
  const old = save(s)
  assert(!act(s, 'withdraw', g))
  assert.deepEqual(old, s)
  const next = new Flight(old)
  assert.deepEqual(
    next.air.units.map((d) => d.hp),
    current,
  )
  assert(!next.air.order(next, 'launch', [next.air.units[1]]))
  assert.equal(next.air.units[1].ammo, 0)
  assert(act(old, 'withdraw', next))
  assert.deepEqual(old.airDamage, s.airDamage)
})

test('Defeat saves surviving fighters on the disabled ship. Dock service can rebuild while a carrier deck is out.', () => {
  const { s, g } = raid()
  until(g, () => g.phase === 'defeat')
  assert(act(s, 'battle', g))
  assert.deepEqual(s.airDamage[0], [11, 0])
  assert.equal(s.damage[0][0], 0)
  const old = save(s)
  assert(!fix(s, 1, 'carrier'))
  assert.deepEqual(s, old)
  assert(fix(s, 1, 'yard'))
  assert.deepEqual(s.airDamage[0], [11, 50])
  assert.deepEqual(s.damage, old.damage)
  assert(act(s, 'service', { mode: 'reserve', id: 0 }))
  assert.deepEqual(s.airDamage[0], [11, 50])
  assert(fix(s, 0, 'carrier'))
  assert(!s.airDamage)
  save(s)
})

test('A ship towed home retains its parked wing. A hull replacement does not pay for a fighter twice.', () => {
  const s = checkpoint()
  assert(act(s, 'research', 'fold'))
  assert(act(s, 'fly', { id: 'uranus' }))
  const g = new Flight(s)
  g.hit(g.ship, 1e6)
  g.tick()
  assert.equal(g.phase, 'defeat')
  assert(act(s, 'battle', g))
  const hp = structuredClone(s.airDamage)
  assert.deepEqual(hp, { 1: [68, 16, 0] })
  assert(!fix(s, 'all', 'carrier'))
  assert(!fix(s, 'all', 'yard'))
  assert(act(s, 'tow', { id: 1, dest: 'saturn' }))
  assert.deepEqual(s.airDamage, hp)
  assert(act(s, 'service', { id: 1, mode: 'dock' }))
  assert.deepEqual(s.airDamage, hp)
  save(s)
})

test('Field patches restore fresh damage up to the wear limit. Auto-cycle cannot remove structural damage.', () => {
  const s = fresh([flight(0)])
  const g = new Flight(s),
    [d] = g.air.units
  assert(g.command(1))
  until(g, () => d.phase === 'service')
  assert(d.hp < d.ceiling && d.ceiling < d.max)
  until(g, () => canLaunch(d))
  assert.equal(d.ammo, d.spec.ammo)
  assert.equal(d.hp, d.ceiling)
  assert(act(s, 'withdraw', g))
  const next = new Flight(save(s))
  const [again] = next.air.units
  assert.equal(again.hp, d.hp)
  assert.equal(again.ceiling, d.hp)
  assert.equal(again.ammo, again.spec.ammo)
  assert(next.command(1))
  until(next, () => again.phase === 'attack')
  next.air.order(next, 'recall', [again])
  until(next, () => canLaunch(again))
  assert(again.hp <= d.hp)
})

test('Pristine practice uses the same fitted plans and cannot commit mission damage', () => {
  const s = checkpoint(),
    old = structuredClone(s)
  const t = trialState(s, s.hull, fitFor(s))
  for (const candidate of [s, t]) {
    const g = new Flight(candidate, 'trial')
    flightRange(g)
    assert(g.air.units.every((d) => canLaunch(d) && d.hp === d.max))
    g.command(1)
    until(g, () => g.air.units.some((d) => d.hp < d.max))
    assert(!act(s, 'withdraw', g))
    assert(!act(s, 'battle', g))
  }
  assert.deepEqual(s, old)
})

test('The same plan on two carriers has independent damage, commands and repairs after a command change', () => {
  const s = fresh()
  s.owned.push(1)
  assert(act(s, 'escort', 1))
  assert(assign(s, [flight(0, 2)], 1))
  const g = new Flight(s)
  g.air.for(g.ship)[1].hp = 17
  g.air.for(g.wing)[1].hp = 0
  assert(act(s, 'withdraw', g))
  assert.deepEqual(s.airDamage, { 0: [50, 17], 1: [50, 0] })
  assert(act(s, 'flag', 1))
  const rematch = new Flight(save(s))
  assert.deepEqual(rematch.air.for(rematch.ship).map(airStatus), ['Ready', 'Lost'])
  assert.deepEqual(rematch.air.for(rematch.wing).map(airStatus), ['Ready', 'Grounded'])
  assert(fix(s, 1, 'carrier'))
  assert.deepEqual(s.airDamage, { 0: [50, 17] })
  assert(act(s, 'escort', null))
  const short = new Flight(s)
  assert(act(s, 'withdraw', short))
  assert.deepEqual(s.airDamage, { 0: [50, 17] })
  assert(fix(s, 1, 'carrier', false, 0))
  assert(!s.airDamage)
  save(s)
})

test('Moving healthy flights, repainting or editing a blueprint cannot heal, swap or discard damaged tails', () => {
  const s = fresh([flight(0), flight(1)])
  const g = new Flight(s)
  g.air.units[1].hp = 0
  assert(act(s, 'withdraw', g))
  assert(assign(s, [flight(1), flight(0, 2)]))
  assert.deepEqual(s.airDamage, { 0: [0, 50, 50] })
  const repainted = { ...flight(1), kit: '111023' }
  assert(assign(s, [flight(0), repainted]))
  assert.deepEqual(s.airDamage, { 0: [50, 0] })
  assert(act(s, 'craft', { name: 'Peregrine', kit: '111003' }))
  assert(act(s, 'scrapCraft', 0))
  const old = save(s)
  for (const list of [
    [],
    [flight(0)],
    [flight(0), { ...repainted, kit: '111003' }],
    [{ ...repainted, name: 'New' }],
  ]) {
    assert(!assign(s, list))
    const fit = { ...fitFor(s), wing: list }
    assert.match(order(s, 0, fit).error, /Service/)
    assert(!act(s, 'outfit', { id: 0, fit }))
    assert.deepEqual(s, old)
  }
  assert(act(s, 'outfit', { id: 0, fit: { ...fitFor(s), name: 'Resolute', wing: [repainted, flight(0)] } }))
  assert.deepEqual(s.airDamage[0], [0, 50])
  assert(fix(s, 0))
  assert(assign(s, []))
  assert(!s.airDamage)
  save(s)
})

test('Fitted grid ships protect lost positions during hull design and recycling, including slot reuse', () => {
  const s = checkpoint()
  const fit = { ...deckPlans[0], wing: [flight(0, 2)] }
  const id = act(s, 'outfit', { id: null, fit }).id
  const g = new Flight(s)
  g.air.for(g.ship)[0].hp = 0
  assert(act(s, 'withdraw', g))
  assert.deepEqual(s.airDamage[id], [0, 50])
  assert(!act(s, 'outfit', { id, fit: { ...fit, wing: [] } }))
  assert(act(s, 'flag', 1))
  assert(act(s, 'escort', null))
  assert(!act(s, 'recycle', id))
  assert(fix(s, 'all', 'yard', false, id))
  assert(act(s, 'recycle', id))
  assert.equal(act(s, 'outfit', { id: null, fit }).id, id)
  assert(assigned(s, id).every((d) => d.hp === d.max))
  assert.deepEqual(s.airDamage, { 1: [68, 16, 0] })
  save(s)
})

test('An invalid formation aborts settlement before a carrier or an earlier wing can change', () => {
  const s = fresh()
  s.owned.push(1)
  assert(act(s, 'escort', 1))
  assert(assign(s, [flight(1)], 1))
  const initial = save(s)
  for (const bad of [
    { hp: -1 },
    { hp: NaN },
    { hp: 999 },
    { start: 0 },
    { name: 'Other' },
    { kit: '001001' },
    { number: 2 },
  ]) {
    const g = new Flight(s)
    g.hit(g.ship, 130)
    g.air.units[0].hp = 0
    Object.assign(g.air.units.at(-1), bad)
    assert.equal(act(s, 'withdraw', g), null)
    assert.deepEqual(initial, s)
    assert(!g.resolved)
  }
})

test('Save validation rejects orphaned, overfull or malformed condition rows and preserves old checkpoints', () => {
  const s = fresh([flight(0), flight(1)])
  const raw = JSON.stringify(s)
  assert.equal(JSON.stringify(readSave(raw)), raw)
  for (const airDamage of [
    null,
    {},
    [],
    false,
    { '00': [50, 0] },
    { 0: [50, 92] },
    { 1: [50, 25] },
    { 0: [null, 0] },
    { 0: [-1, 50] },
    { 0: [51, 10] },
    { 0: [1.5, 0] },
    { 0: ['0', 20] },
    { 0: [0] },
    { 0: [0, 0, 0] },
    { 0: {} },
    { 0: [0, 0], constructor: [0] },
    { 0: [0, 0], 1: [] },
  ]) {
    assert.equal(readSave(JSON.stringify({ ...s, airDamage })), null, JSON.stringify(airDamage))
  }
  assert(!readSave(JSON.stringify({ ...newCampaign(), airDamage: { 0: [0] } })))
  s.airDamage = { 0: [0, 0] }
  save(s)
})

test('Both work sites require a valid job and sufficient stock. A retry cannot overdraft or consume another kit.', () => {
  const s = checkpoint()
  const carrier = { id: 1, where: 'carrier', index: 'all' }
  const yard = { ...carrier, where: 'yard' }
  const order = wingOrder(s, carrier),
    berth = wingOrder(s, yard)
  assert.deepEqual([order.alloy, order.days, berth.alloy, berth.days], [6, 5, 4, 2])
  const saved = save(s)
  for (const args of [
    null,
    {},
    [],
    { ...yard, index: null },
    { ...yard, index: -1 },
    { ...yard, index: '2' },
    { ...yard, index: 9 },
    { ...yard, where: 'fake' },
    { ...yard, id: '1' },
    { ...yard, kits: 1 },
    { ...yard, id: 99 },
    { ...yard, id: 0 },
  ]) {
    assert.equal(act(s, 'serviceWing', args), null)
    assert.deepEqual(s, saved)
  }
  s.alloy = 1
  const before = save(s)
  assert(!act(s, 'serviceWing', { ...yard, kits: true, alloy: 0 }))
  assert.deepEqual(s, before)
  s.alloy = 2
  const r = act(s, 'serviceWing', { ...yard, kits: true, frames: 5, alloy: 0, days: 0 })
  assert.equal(r.alloy, 2)
  assert.equal(r.frames, 1)
  assert.equal(s.yard.frames, 4)
  assert.equal(s.day, before.day + 2)
  assert.equal(s.alloy, r.extra)
  const after = save(s)
  assert(!act(s, 'serviceWing', { ...yard, kits: true }))
  assert.deepEqual(s, after)
})

test('An open shipyard or working carrier is required. Blockades, mine deliveries and repair time matter.', () => {
  const s = checkpoint()
  s.day += 5 // two days before the next weekly convoy
  const day = s.day
  s.raiders = [{ id: 'saturn', grade: 2, eta: day + 2 }]
  assert(port(s))
  const result = fix(s, 2, 'carrier')
  assert.equal(s.day, day + 3)
  assert.equal(s.yard.frames, 5)
  assert(result.extra > 0)
  assert.equal(result.news.length, 1)
  assert(!port(s))
  assert(!fix(s, 0))
  assert(fix(s, 0, 'carrier'))
  assert.deepEqual(s.airDamage[1], [92, 16, 50])
  assert(act(s, 'fly', { id: 'luna' }))
  assert(port(s))
  assert(fix(s, 1))
  assert(!s.airDamage)
  save(s)
})

test('Unserviceable decks and deployed supplies are independent of reserve hulls', () => {
  const s = fresh()
  const g = new Flight(s)
  g.ship.shield = 0
  g.hit(g.ship, g.ship.sections[4].max, 4)
  g.air.units[0].hp = 1
  g.air.units[1].hp = 0
  assert(act(s, 'withdraw', g))
  assert(!fix(s, 0, 'carrier'))
  assert(!fix(s, 1, 'carrier'))
  assert(fix(s, 0, 'yard'))
  assert(fix(s, 1, 'yard'))
  const next = new Flight(save(s))
  assert(!next.command(1))
  assert(next.air.units.every((d) => d.hp === d.max && d.reserve))
})

test('A lost gunship occupies both berths until rebuilt. Spending one recovered kit never changes its saved specification.', () => {
  const s = fresh([flight(2)])
  const g = new Flight(s)
  g.air.units[0].hp = 0
  assert(act(s, 'withdraw', g))
  s.yard.frames = 1
  assert(!assign(s, [flight(0, 3)]))
  assert.equal(wingOrder(s, { id: 0, where: 'carrier', index: 0, kits: false }).alloy, 6)
  const r = fix(s, 0, 'carrier', true)
  assert.equal(r.alloy, 4)
  assert.equal(r.days, 5)
  assert.equal(s.yard.frames, undefined)
  assert.equal(assigned(s, 0)[0].hp, performanceOf(presets[2].kit).hp)
  assert.deepEqual(fitFor(s).wing, [flight(2)])
  save(s)
})

test('Away from port, a carrier takes the three damaged and missing craft to Europa and launches all three after service', () => {
  const s = checkpoint()
  const original = fitFor(s).wing
  assert(act(s, 'fly', { id: 'europa' }))
  assert(!port(s))
  const arrived = save(s)
  assert(!fix(s, 'all', 'yard', true))
  assert.deepEqual(s, arrived)
  const order = fix(s, 'all', 'carrier', true)
  assert.deepEqual([order.damaged, order.lost, order.alloy, order.frames, order.days], [2, 1, 4, 1, 5])
  assert.equal(s.alloy, arrived.alloy - 4 + order.extra)
  assert.equal(s.yard.frames, arrived.yard.frames - 1)
  assert.equal(s.day, arrived.day + 5)
  assert.deepEqual(s.damage, arrived.damage)
  const next = new Flight(save(s))
  assert.deepEqual(fitFor(s).wing, original)
  assert(next.command(1))
  until(next, () => next.air.units.every((d) => d.airborne))
  assert.equal(next.air.units.length, 3)
  assert(next.air.units.every((d) => d.start === d.max))
})

test('One kit covers only one of three lost interceptors. No free launch or duplicate charge is possible.', () => {
  const s = fresh([flight(0, 3)])
  const raid = new Flight(s)
  for (const d of raid.air.units) d.hp = 0
  assert(act(s, 'withdraw', raid))
  s.yard.frames = 1
  s.alloy = 0
  const empty = new Flight(save(s))
  assert(!empty.command(1))
  assert(!empty.air.order(empty, 'cycle', empty.air.units))
  assert(empty.air.units.every((d) => !canLaunch(d) && !d.ammo))
  const estimate = wingOrder(s, { id: 0, where: 'yard', index: 'all', kits: true })
  assert.equal(estimate.frames, 1)
  assert.equal(estimate.alloy, 4)
  assert(!fix(s, 'all', 'yard', true))
  const job = fix(s, 1, 'yard', true)
  assert.equal(job.alloy, 0)
  assert.equal(job.frames, 1)
  assert.equal(s.yard.frames, undefined)
  const one = save(s)
  assert(!fix(s, 1, 'yard', true))
  assert.deepEqual(s, one)
  assert.deepEqual(assigned(s, 0).map(airStatus), ['Lost', 'Ready', 'Lost'])
  const launch = new Flight(s)
  assert(launch.command(1))
  until(launch, () => launch.air.units.some((d) => d.airborne))
  assert.deepEqual(launch.air.units.filter((d) => d.airborne).map(tail), ['Shrike 02'])
})

test('A scratch never costs as much as a new hull. More damage cannot make a repair cheaper.', () => {
  for (let frame = 0; frame < 3; frame++) {
    const s = fresh([flight(frame)])
    const [{ max }] = assigned(s, 0)
    s.yard.frames = 3
    for (const where of ['carrier', 'yard']) {
      const quote = () => wingOrder(s, { id: 0, index: 0, where, kits: false })
      s.airDamage = { 0: [0] }
      const replacement = quote().alloy
      let last = replacement
      for (let hp = 1; hp < max; hp++) {
        s.airDamage[0][0] = hp
        const job = quote()
        assert(!job.error && job.damaged === 1 && !job.lost && !job.frames)
        assert(Number.isInteger(job.alloy) && job.alloy >= 1 && job.alloy < replacement)
        assert(job.alloy <= last)
        last = job.alloy
        const d = assigned(s, 0)[0]
        assert.equal(airStatus(d), hp * 100 <= max * 35 ? 'Grounded' : 'Damaged')
      }
      assert.equal(last, 1)
    }
  }
})
