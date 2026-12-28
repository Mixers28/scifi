import assert from 'node:assert/strict'
import test from 'node:test'
import {
  newCampaign,
  act,
  readSave,
  towRoutes,
  route,
  yieldRange,
  weekly,
  blocked,
} from '../src/sol/campaign.js'
import { Flight } from '../src/sol/flight.js'
import { vessel } from '../src/sol/damage.js'
import {
  condition,
  hullPercent,
  full,
  disabledHull,
  healthOf,
  needed,
  wounded,
} from '../src/sol/integrity.js'
import {
  repairOrder,
  barred,
  support,
  stranded,
  port,
  servicePorts,
  donorParts,
  canReach,
} from '../src/sol/recovery.js'
import { fitFor, spare, parts, order, trialState, profile } from '../src/sol/yard.js'
import { gridFit, cell, decode } from '../src/sol/grid.js'
import { packSave, portable, unpackSave } from '../src/sol/portable.js'
import { scenario } from '../tools/recovery-drill.js'

const { profiles } = scenario()
const copy = (k = 'adrift') => structuredClone(profiles[k])
const saved = (s) => readSave(JSON.stringify(s))
const start = () => ({ ...newCampaign(), alloy: 650, cores: 28 })
const check = (s) => {
  assert.deepEqual(saved(s), s)
  assert.deepEqual(unpackSave(packSave(s)), portable(s))
  return saved(s)
}
const reject = (s, t, arg) => {
  const prev = structuredClone(s)
  assert.equal(act(s, t, arg), null)
  assert.deepEqual(s, prev)
}
const fix = (s, mode, i = 0, k = undefined, id = s.hull) => {
  const result = act(s, 'service', { mode, id, i, k })
  assert.ok(result)
  check(s)
  return result
}
function cut(g, index, a = g.ship) {
  a.shield = 0
  g.hit(a, a.sections[index].max, index)
  assert(a.sections[index].lost)
}
function decisive(g) {
  for (const b of g.enemies) g.hit(b, 1000000)
  g.tick()
  assert.equal(g.phase, 'victory')
  assert.ok(act(g.state, 'battle', g))
  check(g.state)
}
test('An earned victory, a forced retreat, and a second sortie all retain wounds, including through a Page code', () => {
  const s = check(copy('win'))
  const before = condition(s).slice()
  assert.equal(hullPercent(s), 73)
  const t = s.day
  const goods = act(s, 'recover')
  assert.equal(goods.frames, 1)
  assert.equal(goods.intact.boost, 1)
  assert.equal(s.day, t + 2)
  assert.deepEqual(healthOf(new Flight(s).ship), before)
  const d = unpackSave(packSave(copy()))
  const a = new Flight(d)
  assert.equal(hullPercent(d), 89)
  assert.equal(a.lost, 1)
  assert.equal(a.ship.stats.thrust, 14)
  assert.equal(a.debris.length, 0)
  assert.equal(a.ship.disabled[2], true)
  assert.equal(a.ship.sections[17].k, 'main')
  assert.equal(a.ship.sections[17].lost, true)
  assert.equal(a.ship.sections[13].hp < a.ship.sections[13].max, true)
  assert.equal(a.ship.sections[16].hp < a.ship.sections[16].max, true)
  assert.equal(new Flight(copy('fixed')).ship.fit.engine, 'boost')
  assert(!new Flight(copy('fixed')).ship.disabled[2])
  assert(copy('after').cleared.includes('mars'))
})
test('Patch orders prioritize one surviving module, never reattach a section, and spend exactly one day of supplies', () => {
  const s = copy()
  const source = structuredClone(s)
  const quote = repairOrder(s, { id: 4, mode: 'drones', i: 16 })
  assert.deepEqual(s, source)
  assert.deepEqual(quote.work, [16, 13])
  const result = fix(s, 'drones', 16)
  assert.deepEqual(result, { ...quote, extra: 0, news: [] })
  assert.equal(s.alloy, 23)
  assert.equal(s.day, 75)
  assert.equal(vessel(s).hp, 2119)
  assert.equal(vessel(s).disabled[2], true)
  assert.deepEqual(s, copy('patched'))
  reject(s, 'service', { id: 4, mode: 'drones' })
  reject(s, 'service', { id: 4, mode: 'part', i: 17, k: 'boost' })
  reject(s, 'service', { id: 4, mode: 'dock' })
})
test('Tender repair works across ships, even when the recipient deck is destroyed. Damaged reserves cannot be laundered.', () => {
  const s = start()
  const f = { ...fitFor(s), name: 'Torch', bay: 'hospital' }
  assert(act(s, 'outfit', { id: null, fit: f }))
  const g = new Flight(s)
  cut(g, 4, g.wing)
  g.hit(g.ship, 118, 1)
  assert(act(s, 'withdraw', g))
  reject(s, 'withdraw', g)
  assert.equal(support(s).id, s.hull)
  const before = hullPercent(s, 0)
  assert(act(s, 'flag', 0))
  assert.equal(hullPercent(s, 0), before)
  assert.equal(new Flight(s).offline(2), true)
  assert(act(s, 'escort', null))
  reject(s, 'recycle', 4)
  reject(s, 'outfit', { id: 4, fit: { ...f, paint: 2 } })
  assert(!order(s, 4, { ...f, paint: 2 }).error.includes('alloy'))
  const r = fix(s, 'drones')
  assert.equal(r.tender.name, 'Torch')
  // Escort section HP rounds to an integer. Service uses full design HP.
  assert.equal(r.hull, 240 * 1.55)
  assert.ok(Math.abs(vessel(s).hp - (1200 * (1 - Math.round(0.4 * 744) / 744) + 372)) < 0.001)
  assert.equal(new Flight(s).offline(2), true)
  assert.equal(spare(s, parts.hospital), 0)
  fix(s, 'dock', 0, undefined, 4)
  assert(act(s, 'recycle', 4))
  assert.equal(spare(s, parts.hospital), 1)
  assert.equal(support(s), undefined)
  reject(s, 'service', { mode: 'drones', id: 0 })
  assert(barred(s, 'extract'))
  check(s)
})
test('Fleet evacuation, raid clocks and outposts. Tugs cannot warp past locks or tow twice.', () => {
  const s = copy()
  const h = structuredClone(s.damage)
  assert.equal(stranded(s), 4)
  reject(s, 'fly', { id: 'earth', fast: true })
  reject(s, 'tow', { dest: 'luna', id: 4 })
  reject(s, 'tow', { dest: 'neptune', id: 4 })
  reject(s, 'tow', { dest: 'earth', id: 0 })
  s.bases.push('luna')
  assert(servicePorts(s).includes('luna'))
  s.raiders = [{ id: 'luna', grade: 2, eta: s.day + 5 }]
  assert.deepEqual(
    towRoutes(s).map((r) => r.to),
    ['earth'],
  )
  const pre = s.day
  assert(act(s, 'flag', 0))
  assert.equal(s.escort, null)
  reject(s, 'fly', { id: 'luna' })
  const r = act(s, 'tow', { dest: 'earth', id: 4 })
  assert.equal(r.days, 30)
  assert.equal(s.day, pre + 30)
  assert.equal(s.here, 'earth')
  assert.deepEqual(s.damage, h)
  assert.equal(weekly(s), 2)
  assert.equal(blocked(s, 'luna'), true)
  assert.equal(r.news.length, 1)
  assert.equal(s.alloy, 24 + r.extra)
  assert(port(s))
  reject(s, 'tow', { id: 4, dest: 'earth' })
  check(s)
})
test('A different salvaged engine consumes the spare, fits at the correct pivot, and flies with its own thrust', () => {
  const s = copy('berthed')
  const original = decode(fitFor(s).grid)
  const q = vessel(s).sections[17]
  assert(donorParts(s, q).some((p) => p.id === 'boost'))
  reject(s, 'service', { mode: 'part', id: 4, i: 17, k: 'strike' })
  reject(s, 'service', { mode: 'part', id: 4, i: 17, k: 'rift' })
  const alloy = s.alloy
  const r = fix(s, 'part', 17, 'boost')
  assert.equal(r.spares.boost, 1)
  assert.equal(s.alloy, alloy + r.extra)
  assert.equal(r.savings, 7)
  assert.deepEqual(s, copy('fixed'))
  assert.equal(spare(s, parts.boost), 0)
  assert.equal(s.yard.frames, 1)
  assert.deepEqual(
    decode(fitFor(s).grid),
    original.map((c) => (c.k === 'main' ? { ...c, k: 'boost' } : c)),
  )
  const g = new Flight(s)
  assert.equal(g.lost, 0)
  assert(g.ship.stats.thrust > profile(copy('before')).thrust)
  assert.equal(s.damage, undefined)
  reject(s, 'service', { mode: 'part', id: 4, i: 17, k: 'boost' })
})
test('Breaking a recovered item retires it once and a freshly bought replacement becomes a single spare on removal', () => {
  const s = start()
  s.drops = 2
  assert(act(s, 'outfit', { id: 0, fit: { ...fitFor(s), engine: 'vector' } }))
  const g = new Flight(s)
  cut(g, 2)
  assert(act(s, 'withdraw', g))
  assert.equal(spare(s, parts.vector), 0)
  assert.deepEqual(s.yard.retired, ['vector'])
  const again = new Flight(check(s))
  assert(act(again.state, 'withdraw', again))
  assert.equal(spare(again.state, parts.vector), 0)
  assert.equal(fix(s, 'part', 2).alloy, 16)
  assert.equal(spare(s, parts.vector), 0)
  fix(s, 'dock')
  assert(act(s, 'outfit', { id: 0, fit: { ...fitFor(s), engine: 'main' } }))
  assert.equal(spare(s, parts.vector), 1)
  check(s)
})
test('A broken coupler releases two units. Reclaim the surviving drone bay and fit it once, in connection order.', () => {
  const s = start()
  const f = gridFit({ name: 'Spar', paint: 0 }, [
    cell(),
    cell('truss', 1),
    cell('strike', 2, 0, 0, 4),
    cell('main', 0, 1, 0, 1),
    cell('battery', -1),
    cell('solar', 0, 0, 1, 4),
  ])
  assert(act(s, 'outfit', { id: null, fit: f }))
  const g = new Flight(s)
  const find = (k) => g.ship.sections.find((t) => t.k === k).i
  const truss = find('truss'),
    deck = find('strike')
  cut(g, truss)
  assert.equal(g.lost, 2)
  assert.equal(g.ship.disabled[4], true)
  assert.equal(g.ship.sections[deck].hp, g.ship.sections[deck].max)
  decisive(g)
  assert.equal(spare(s, parts.strike), 0)
  assert.equal(s.drift.earth.returns.strike, 1)
  assert(!canReach(vessel(s), vessel(s).sections[deck]))
  const recovery = act(s, 'recover')
  assert.equal(recovery.intact.strike, 1 + (g.prizes.strike || 0))
  assert.equal(s.drift, undefined)
  reject(s, 'recover')
  reject(s, 'service', { id: s.hull, mode: 'part', i: deck })
  fix(s, 'part', truss)
  const stock = spare(s, parts.strike)
  const r = fix(s, 'part', deck)
  assert.equal(spare(s, parts.strike), stock - 1)
  assert.equal(r.alloy, 0)
  assert.equal(new Flight(s).ship.disabled[4], false)
})
test('No reserve supplies are needed to rescue a derelict. Defeat cannot award gear or erase damage.', () => {
  const s = newCampaign()
  s.alloy = 0
  const g = new Flight(s)
  g.hit(g.ship, 5000, 1)
  g.tick()
  assert.equal(g.phase, 'defeat')
  assert(act(s, 'battle', g))
  check(s)
  assert(disabledHull(s))
  assert(barred(s, 'fight'))
  assert.equal(needed(s, 0), 5)
  assert.equal(s.battles, 0)
  assert.deepEqual(s.wreck, {})
  reject(s, 'battle', g)
  reject(s, 'service', { id: 0, mode: 'dock' })
  reject(s, 'service', { id: 0, mode: 'drones' })
  const r = fix(s, 'reserve')
  assert(r.days > 3)
  assert.equal(s.alloy, 0)
  assert.equal(wounded(s).length, 0)
  assert.equal(new Flight(s).ship.hp, 1200)
})
test('Test flights use undamaged blueprints and never change the player ship or pay salvage', () => {
  const s = copy()
  const draft = trialState(s, s.hull, fitFor(s))
  const g = new Flight(draft, 'trial')
  assert.equal(g.lost, 0)
  assert.equal(g.ship.hp, g.ship.max)
  cut(g, 17)
  g.finish('victory')
  reject(s, 'battle', g)
  reject(draft, 'battle', g)
  assert.deepEqual(s, copy())
})
test('Disconnected, malformed, out-of-range and mismatched damage cannot enter a save', () => {
  for (const breakIt of [
    (s) => s.damage[4].pop(),
    (s) => (s.damage[4][1] = 0),
    (s) => (s.damage[4][2] = full + 1),
    (s) => (s.damage[4][0] = -1),
    (s) => (s.damage[4][0] = 0),
    (s) => (s.damage[4][0] = 0.002),
    (s) => (s.damage[4][9] = 0),
    (s) => (s.damage[5] = s.damage[4]),
    (s) => s.damage[4].fill(full),
    (s) => (s.damage[4] = null),
    (s) => (s.damage = {}),
    (s) => (s.yard.retired = ['boost']),
    (s) => (s.yard.frames = 99),
    (s) => (s.drift = { mars: { frames: 3, returns: {} } }),
    (s) => (s.yard.made = { boost: -1 }),
  ]) {
    const s = copy()
    breakIt(s)
    assert.equal(saved(s), null, breakIt.toString())
  }
  check(newCampaign())
})
