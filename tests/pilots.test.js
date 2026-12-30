import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { act, newCampaign, readSave } from '../src/sol/campaign.js'
import { Flight, STEP } from '../src/sol/flight.js'
import { assigned, tail } from '../src/sol/airCondition.js'
import { presets } from '../src/sol/airframe.js'
import { canLaunch } from '../src/sol/airOps.js'
import { deckPlans } from '../src/sol/ships.js'
import { fitFor, trialState } from '../src/sol/yard.js'
import {
  crew,
  saveCrew,
  validCrew,
  callsign,
  pilotName,
  seatList,
  post,
  gain,
  ranks,
  grade,
  thresholds,
  rateBonus,
  survivors,
} from '../src/sol/pilots.js'
import {
  dispatch,
  ejectPilot,
  beacons,
  hasRescuer,
  rescueTick,
  contact,
  lengthOf,
} from '../src/sol/lifeboat.js'
import { decks, exitPose } from '../src/sol/departure.js'
import { portable, packSave, unpackSave } from '../src/sol/portable.js'
import { pilotDrill } from '../tools/pilot-drill.js'

const fixture = (path = 'wing/after') =>
  readSave(readFileSync(new URL('../examples/' + path + '.json', import.meta.url), 'utf8'))
const wing = (s, id, wing) => act(s, 'assignWing', { id, wing })
const plan = (model, n = 1) => ({ ...presets[model], n })
const place = (s, id, post) => act(s, 'assignPilot', { id, post })
const save = (s) => {
  const back = readSave(JSON.stringify(s))
  assert.deepEqual(back, s)
  assert.deepEqual(unpackSave(packSave(s)), portable(s))
  return back
}
function flyUntil(g, done, limit = 4000) {
  const log = []
  for (let i = 0; i < limit && !done() && g.phase === 'active'; i++) {
    g.tick()
    log.push(...g.drain())
  }
  assert(done(), 'condition not reached in ' + g.elapsed + ' s')
  return log
}
function signal() {
  const s = fixture('wing/before'),
    g = new Flight(s)
  // Launch at two seconds. With moving cover this timing leaves room for
  // Atlas' ejection, the outward intercept and the return before victory.
  for (let i = 0; i < 120; i++) g.tick()
  assert(g.air.order(g, 'cycle', g.air.units))
  const log = flyUntil(g, () => beacons(g).length > 0)
  const pod = beacons(g)[0],
    d = g.air.units.find((d) => d.pod === pod)
  return { s, g, pod, d, log }
}
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

test('Eleven real battles advance a recovered pilot from Ensign to Captain across seven replacements', () => {
  const { trace, assigned, captain } = pilotDrill()
  assert.equal(assigned.pilots[2][1], 20)
  assert.deepEqual(
    trace.history.map((r) => r.xp),
    [20, 45, 70, 95, 120, 143, 166, 189, 212, 235, 258],
  )
  assert.deepEqual([...new Set(trace.history.map((r) => r.rank))], ranks)
  assert.deepEqual(captain.pilots[2], [18, 258, 11, 25, 7, -1])
  assert.equal(trace.dronePickups, 6)
  assert.equal(trace.returnedInCombat, 6)
})

test('Uncrewed drones and older saves require no migration. Only existing custom hulls get pilots.', () => {
  const s = newCampaign()
  assert(!new Flight(s).air)
  assert.deepEqual(crew(s), [])
  assert(!act(s, 'rescuePilots'))
  assert(!place(s, 0, 0))
  const legacy = fixture()
  delete legacy.pilots
  const copy = save(legacy)
  const list = crew(copy)
  assert.deepEqual(
    list.map((p) => p.post),
    [16, 17],
  )
  assert.equal(new Flight(copy).air.units[2].pilot, undefined)
  assert(!copy.pilots)
  assert.deepEqual(Object.keys(copy), Object.keys(legacy))
  assert(act(copy, 'serviceWing', { id: 1, index: 2, where: 'carrier' }))
  assert.deepEqual(
    crew(save(copy)).map((p) => p.post),
    [16, 17, 18],
  )
  assert.equal(callsign(2), 'Echo')
  assert.equal(pilotName(2), 'Hana Sato')
  assert.equal(new Set(Array.from({ length: 384 }, (_, i) => callsign(i))).size, 384)
})

test('Training, instant withdrawal and a peaceful recall cannot be farmed for experience', () => {
  const s = fixture('pilots/assigned')
  const raw = JSON.stringify(s)
  const trial = trialState(s, s.hull, fitFor(s))
  const g = new Flight(trial, 'trial')
  assert(g.test && g.air.units.every((d) => !d.pilot && canLaunch(d)))
  assert(g.command(1))
  flyUntil(g, () => g.air.units.some((d) => d.shots))
  assert(!dispatch(g))
  assert(!act(s, 'battle', g))
  assert(!act(s, 'withdraw', g))
  assert.equal(JSON.stringify(s), raw)
  const flight = new Flight(s)
  assert(flight.command(1))
  assert(act(s, 'withdraw', flight))
  assert.deepEqual(s.pilots, JSON.parse(raw).pilots)
  assert.deepEqual(flight.pilotReport, [])
  for (const d of [
    { sorties: 0, shots: 4 },
    { sorties: 1, shots: 0, hp: 3, start: 3, recoveries: 1 },
  ]) {
    assert.equal(gain(d), 0)
  }
  assert.equal(gain({ sorties: 1, shots: 0, hp: 2, start: 3 }), 10)
  assert.equal(gain({ sorties: 1, shots: 2, recoveries: 0 }), 14)
  assert.equal(gain({ sorties: 10, shots: 91, recoveries: 6 }), 25)
  save(s)
})

test('Rank thresholds are inclusive. Real weapons gain three percent fire rate per rank, capped at twelve.', () => {
  for (const [rank, xp] of thresholds.entries()) {
    assert.equal(grade(xp), rank)
    if (rank) assert.equal(grade(xp - 1), rank - 1)
    const s = newCampaign()
    assert(wing(s, 0, [plan(0)]))
    const list = crew(s)
    const p = list[0]
    p.xp = xp
    p.missions = p.sorties = Math.ceil(xp / 25)
    saveCrew(s, list)
    const g = new Flight(save(s))
    assert(g.command(1))
    const [d] = g.air.units
    flyUntil(g, () => d.shots > 0)
    assert.equal(d.pilot.xp, xp)
    assert.equal(d.fire, d.spec.interval / (1 + rank * 0.03))
    assert.equal(d.ammo, d.spec.ammo - 1)
  }
  assert.equal(rateBonus({ xp: 100000 }), 12)
})

test('An ejection inherits velocity and altitude. One drone departs a real port and physically brings the pilot back.', () => {
  const { s, g, pod, d, log } = signal()
  assert.deepEqual(
    log.filter((e) => e.type === 'ejected').map((e) => e.pod),
    [pod],
  )
  assert.equal(pod.name, 'Atlas')
  assert.equal(pod.pilot.id, d.pilot.id)
  assert.equal(distance(pod, d), 0)
  assert.deepEqual([pod.vx, pod.vy, pod.vz], [d.vx, d.vy, d.vz + 38])
  assert.equal(d.hp, 0)
  ejectPilot(g, d)
  assert.equal(g.air.pods.length, 1)
  assert(!g.drones.includes(pod))
  assert(!dispatch(g, 999))
  assert(hasRescuer(g))
  assert.equal(dispatch(g, pod.pilot.id), 1)
  assert(!dispatch(g))
  const r = pod.drone,
    home = pod.home
  assert(!g.drones.includes(r))
  assert(decks(home).some((b) => distance(exitPose(home, b, g.elapsed).point, r) < 1e-8))
  const intercept = flyUntil(g, () => pod.secured)
  assert.equal(intercept.filter((e) => e.type === 'secured').length, 1)
  assert.equal(r.grip, 1)
  assert.equal(pod.phase, 'return')
  g.tick()
  assert(Math.abs(distance(pod, r) - (pod.d * contact) / lengthOf(pod)) < 1e-7)
  const returned = flyUntil(g, () => pod.phase === 'aboard')
  assert(returned.some((e) => e.type === 'rescued'))
  assert(decks(home).some((b) => distance(exitPose(home, b, g.elapsed).point, r) < 8))
  assert(act(s, 'withdraw', g))
  const pilot = crew(s)[1]
  assert.equal(pilot.rescues, 1)
  assert.equal(pilot.post, -1)
  assert(!pilot.at)
  assert.equal(assigned(s, s.hull)[1].hp, 0)
  const saved = save(s)
  assert(!act(s, 'withdraw', g))
  assert(!dispatch(g))
  assert.deepEqual(s, saved)
})

test('A disabled deck cannot launch. A live escort takes over and a disabled receiver can divert a tow.', () => {
  const { g, pod } = signal()
  for (const a of g.humans) a.disabled[4] = true
  assert(!hasRescuer(g))
  assert(!dispatch(g))
  g.wing.disabled[4] = false
  assert.equal(dispatch(g), 1)
  assert.equal(pod.home, g.wing)
  flyUntil(g, () => pod.secured)
  g.wing.disabled[4] = true
  const start = { ...pod }
  for (let i = 0; i < 20; i++) rescueTick(g, STEP)
  assert(pod.secured && Number.isFinite(distance(start, pod)))
  g.ship.disabled[4] = false
  rescueTick(g, STEP)
  assert.equal(pod.home, g.ship)
  for (let i = 0; i < 1800 && pod.phase !== 'aboard'; i++) rescueTick(g, STEP)
  assert.equal(pod.phase, 'aboard')
})

test('A retreat before contact keeps the beacon. At clamp the pilot is already safe, even before docking.', () => {
  for (const wait of [false, true]) {
    const { s, g, pod } = signal()
    assert.equal(dispatch(g), 1)
    if (wait) flyUntil(g, () => pod.secured)
    assert.equal(pod.phase, wait ? 'return' : 'outbound')
    assert(act(s, 'withdraw', g))
    const after = save(s)
    const p = crew(after)[pod.pilot.id]
    assert.equal(p.post, -1)
    assert.equal(p.at, wait ? undefined : 'saturn')
    assert.equal(p.rescues, Number(wait))
    assert.equal(g.pilotReport.find((r) => r.id === p.id).status, wait ? 'rescued' : 'adrift')
    assert.equal(!!act(after, 'rescuePilots'), !wait)
    save(after)
  }
})

test('The reserve follows the fleet. A missed beacon stays at the original orbit, even after rebuilding there.', () => {
  const s = fixture()
  assert(!place(s, 2, 16))
  assert(act(s, 'serviceWing', { id: 1, index: 2, where: 'yard', kits: true }))
  assert.equal(crew(s)[3].post, 18)
  assert(act(s, 'fly', { id: 'europa' }))
  assert.deepEqual(survivors(s), [])
  assert.equal(survivors(s, 'saturn')[0].id, 2)
  const away = save(s)
  assert(!act(s, 'rescuePilots'))
  assert(!place(s, 2, 18))
  assert.deepEqual(s, away)
  assert(act(s, 'fly', { id: 'saturn' }))
  const before = s.day
  assert.equal(act(s, 'rescuePilots').pilots.length, 1)
  assert.equal(s.day, before + 1)
  assert(!act(s, 'rescuePilots'))
  const roster = crew(save(s))
  assert.equal(roster[2].post, -1)
  assert.equal(roster[2].rescues, 1)
  assert.equal(roster[2].xp, 20)
  assert.equal(roster[3].post, 18)
  assert.equal(place(s, 2, 18).tail, 'Shrike 02')
  assert.equal(crew(s)[3].post, -1)
  assert.equal(crew(s)[2].last, -1)
  assert.deepEqual(new Flight(save(s)).air.units[2].pilot, crew(s)[2])
})

test('All local survivors take one day to retrieve. Remote beacons stay independent and each can be retrieved only once.', () => {
  const s = fixture()
  s.pilots.push([-1, 11, 1, 1, 0, 18, 'saturn'], [-1, 10, 1, 1, 0, -1, 'earth'])
  const raw = save(s)
  const r = act(s, 'rescuePilots')
  assert.equal(s.day, raw.day + 1)
  assert.deepEqual(
    r.pilots.map((p) => p.id),
    [2, 3],
  )
  assert.deepEqual(s.airDamage, raw.airDamage)
  assert.deepEqual(s.damage, raw.damage)
  assert(!act(s, 'rescuePilots'))
  assert.equal(survivors(s, 'earth')[0].id, 4)
  assert(!place(s, 4, 16))
  assert(act(s, 'fly', { id: 'earth' }))
  assert.equal(act(s, 'rescuePilots').pilots.length, 1)
  assert(
    crew(save(s))
      .slice(2)
      .every((p) => !p.at && p.rescues === 1),
  )
})

test('The same callsigns and ranks follow tails when reordered. Relief pilots never displace a veteran on an unrelated ship.', () => {
  const s = fixture()
  assert(wing(s, 0, [plan(0)]))
  assert.equal(crew(s)[3].post, 0)
  const old = save(s)
  assert(!wing(s, 1, [plan(1)]))
  assert.deepEqual(old, s)
  assert(wing(s, 1, [plan(0, 2), plan(1)]))
  assert.deepEqual(
    crew(s).map((p) => p.post),
    [18, 16, -1, 0],
  )
  assert.equal(crew(s)[2].last, 17)
  assert.deepEqual(s.airDamage[1], [16, 0, 77])
  assert(act(s, 'serviceWing', { id: 1, index: 'all', where: 'yard' }))
  assert.equal(crew(s)[4].post, 17)
  assert(act(s, 'rescuePilots'))
  assert(place(s, 2, 0))
  assert(place(s, 1, 0))
  const [vega, atlas, echo, rook] = crew(save(s))
  assert.deepEqual([vega.post, atlas.post, echo.post, rook.post], [18, 0, 16, -1])
  assert.equal(echo.xp, 20)
  const g = new Flight(s)
  const escort = g.air.for(g.wing)[0]
  assert.equal(escort.pilot.id, 1)
  flyUntil(g, () => escort.shots)
  assert(act(s, 'withdraw', g))
  assert(crew(save(s))[1].xp > 25)
  assert.equal(crew(s)[0].xp, 25)
})

test('A replacement can take an ejected veteran after its first carrier has been recycled or moved into reserve.', () => {
  const s = fixture('pilots/assigned')
  const fit = { ...deckPlans[0], wing: [plan(1)] }
  const id = act(s, 'outfit', { id: null, fit }).id
  assert(place(s, 2, post(id, 0)))
  assert(act(s, 'flag', 1))
  assert(act(s, 'escort', null))
  assert(act(s, 'recycle', id))
  const saved = save(s)
  assert.deepEqual(saved.pilots[2], [-1, 20, 1, 1, 1, -1])
  assert.equal(act(s, 'outfit', { id: null, fit }).id, id)
  assert.equal(crew(s)[2].post, -1)
  assert.equal(place(s, 2, post(id, 0)).ship, id)
  const g = new Flight(save(s))
  assert.equal(g.air.for(g.ship)[0].pilot.xp, 20)
})

test('All thirty-two simultaneous flagship and escort posts have distinct identifiers, even with identical tail names.', () => {
  const s = fixture('pilots/assigned')
  const fit = { ...deckPlans[0], wing: [plan(0, 16)] }
  const copies = [0, 1].map((i) => act(s, 'outfit', { id: null, fit: { ...fit, name: 'Medic ' + i } }).id)
  assert.deepEqual([s.escort, s.hull], copies)
  const g = new Flight(save(s))
  assert.equal(g.air.units.length, 32)
  const numbers = g.air.units.map((d) => d.pilot.id)
  assert.equal(new Set(numbers).size, 32)
  assert.equal(tail(g.air.for(g.ship)[0]), tail(g.air.for(g.wing)[0]))
  const from = g.air.for(g.ship)[15].pilot
  assert(place(s, from.id, post(s.escort, 0)))
  const next = new Flight(save(s))
  assert.equal(next.air.for(next.wing)[0].pilot.id, from.id)
})

test('Malformed pilot data, nonexistent seats, duplicate duty and contradictory status are rejected on load.', () => {
  const s = fixture()
  const corrupt = [
    {},
    null,
    [],
    [null],
    [[0]],
    [[16, 10, 1, 1, 0]],
    [[16, 10, 1, 1, 0, -1, 'saturn', 1]],
    ...[
      [-2, 10, 1, 1, 0, -1],
      [18, 20, 1, 1, 0, -1],
      [-1, -1, 1, 1, 0, -1],
      [-1, 0, 1, 1, 0, -1],
      [-1, 26, 1, 1, 0, 18],
      [-1, 10, 1, 0, 0, -1],
      [-1, 15, 1, 1.5, 0, -1],
      [-1, 20, 1, '1', 0, -1],
      [-1, 20, 1, 1, 2, -1],
      [-1, 20, 1, 1, 0, 18],
      [-1, 20, 1, 1, 1, 157],
      [-1, 20, 1, 1, 0, 18, 'pluto'],
      [-1, 20, 1, 1, 1, 18, 'saturn'],
      [16, 20, 1, 1, 0, 18],
      [16, 20, 1, 1, 0, -1, 'saturn'],
      [16, 20, 1, 1, 0, -1],
      [-1, 20, 1, 1, 0, -1, null],
    ].map((row) => [...s.pilots.slice(0, 2), row]),
    Array.from({ length: 385 }, () => [-1, 0, 0, 0, 0, -1]),
    s.pilots.slice(1),
  ]
  for (const pilots of corrupt) {
    assert.equal(readSave(JSON.stringify({ ...s, pilots })), null, JSON.stringify(pilots).slice(0, 80))
  }
  const before = save(s)
  for (const arg of [
    { id: 2, post: 16 },
    { id: 1, post: 17 },
    { id: 1, post: 18 },
    { id: -1, post: 17 },
    { id: 1, post: 16.5 },
    { id: 42, post: 17 },
    { id: 1, post: -1 },
    null,
    {},
    '0',
  ]) {
    assert(!act(s, 'assignPilot', arg))
    assert.deepEqual(before, s)
  }
})

test('Pilot assignments are validated before mutating a single hull, stat or campaign day', () => {
  const s = fixture('wing/before')
  const g = new Flight(s)
  assert(place(s, 0, 17))
  let before = save(s)
  assert(!act(s, 'withdraw', g))
  assert.deepEqual(before, s)
  assert(!g.resolved)
  const next = new Flight(s)
  next.air.units[2].shots = NaN
  before = save(s)
  assert(!act(s, 'withdraw', next))
  assert.deepEqual(s, before)
  const third = new Flight(s)
  third.air.units[0].recoveries = 2
  assert(!act(s, 'withdraw', third))
  assert.deepEqual(s, before)
})

test('A full roster never creates anonymous combatants or loses people. A rescue releases the staffing limit.', () => {
  const s = newCampaign()
  assert(wing(s, 0, [plan(0)]))
  s.pilots = Array.from({ length: 384 }, () => [-1, 10, 1, 1, 0, 0, 'earth'])
  assert(validCrew(s))
  const g = new Flight(save(s))
  assert.equal(g.air.units[0].phase, 'vacant')
  assert(!g.command(1))
  assert.equal(act(s, 'rescuePilots').pilots.length, 384)
  assert.equal(crew(s).length, 384)
  assert.equal(seatList(s).length, 1)
  assert(canLaunch(new Flight(save(s)).air.units[0]))
})
