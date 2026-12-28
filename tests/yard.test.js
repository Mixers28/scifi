import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  newCampaign,
  readSave,
  act,
  route,
  yieldFor,
  yieldRange,
  drive,
  blocked,
} from '../src/sol/campaign.js'
import { packSave, unpackSave, portable } from '../src/sol/portable.js'
import { Flight } from '../src/sol/flight.js'
import { fleet } from '../src/fleet.js'
import { pilot, sortie } from '../tools/sol-tour.js'
import {
  plans,
  planIndex,
  onFile,
  fromPlan,
  maxPlans,
  stock,
  sockets,
  modules,
  parts,
  fitFor,
  shipName,
  shipIds,
  frameOf,
  newFit,
  frameCost,
  newLoot,
  locked,
  order,
  hardware,
  trialState,
  spare,
  bus,
  profile,
  maxShips,
} from '../src/sol/yard.js'

const saved = (s) => readSave(JSON.stringify(s))
const example = (tag) => readSave(readFileSync('examples/' + tag + '.json', 'utf8'))
const saturn = () => example('03-Saturn')
const stockShip = (s, options = {}) => ({ ...newFit(s), ...stock, ...options })
const outfit = (s, id, options) =>
  act(s, 'outfit', { id, fit: id === null ? stockShip(s, options) : { ...fitFor(s, id), ...options } })
function refuses(s, action, arg) {
  const unmodified = structuredClone(s)
  assert.equal(act(s, action, arg), null)
  assert.deepEqual(s, unmodified)
}
function check(s) {
  assert.deepEqual(saved(s), s)
  assert.deepEqual(unpackSave(packSave(s)), portable(s))
}
const endgame = () => {
  const s = example('05-Pluto')
  assert.ok(act(s, 'research', 'beam'))
  return s
}

test('old saves keep their original stats and credit already recovered parts, even after spending cores', () => {
  for (const tag of ['01-Luna', '02-Mars', '03-Saturn', '04-Neptune', '05-Pluto']) {
    const s = example(tag)
    assert.ok(s)
    assert.equal(s.yard, undefined)
    assert.equal(frameOf(s), s.hull)
    assert.equal(new Flight(s, 'free').ship.max, fleet[s.hull].hull)
    for (const p of modules)
      assert.equal(spare(s, p), Number(typeof p.need === 'number' && s.drops >= p.need))
    check(s)
  }
  const s = example('02-Mars')
  assert.ok(s.cores < s.drops)
  assert.equal(spare(s, parts.vector), 1)
  assert.equal(outfit(s, 0, { engine: 'vector' }).cores, 0)
  assert.equal(spare(s, parts.vector), 0)
  check(s)
})

test('a real Earth victory yields the first drive, which can be moved or reproduced', () => {
  const s = newCampaign()
  assert.ok(locked(s, parts.vector))
  const { g } = sortie(s)
  assert.equal(g.phase, 'victory')
  assert.ok(act(s, 'win', { loss: 1 - g.ship.hp / g.ship.max, boarded: g.boarded }))
  assert.deepEqual(act(s, 'recover').loot, ['vector'])
  assert.equal(spare(s, parts.vector), 1)
  refuses(s, 'recover')
  const a = s.alloy,
    c = s.cores,
    day = s.day
  const result = outfit(s, 0, { engine: 'vector' })
  assert.deepEqual(result.make, [])
  assert.deepEqual([s.alloy, s.cores, s.day], [a, c, day + 2])
  assert.equal(drive(s), 'Vector drive')
  const next = stockShip(s, { engine: 'vector' })
  assert.equal(order(s, null, next).alloy, frameCost(0) + parts.vector.alloy)
  assert.deepEqual(order(s, null, next).make, ['vector'])
  const off = outfit(s, 0, { engine: 'main' })
  assert.deepEqual(off.stow, ['vector'])
  const build = act(s, 'outfit', { id: null, fit: next })
  assert.equal(build.alloy, 20)
  assert.equal(build.days, 8)
  assert.deepEqual([s.hull, s.escort, frameOf(s)], [4, 0, 0])
  assert.equal(spare(s, parts.vector), 0)
  const toMine = act(s, 'fly', { id: 'luna' })
  assert.ok(toMine)
  assert.ok(act(s, 'extract', [1, 1, 2]))
  const paid = outfit(s, 0, { engine: 'vector' })
  assert.equal(paid.alloy, 16)
  assert.equal(paid.cores, 1)
  assert.equal(s.yard.made.vector, 1)
  assert.equal(spare(s, parts.vector), 0)
  assert.equal(spare(saved(s), parts.vector), 0)
  check(s)
})

test('core milestones award each copy once across jumps, across battle sites and on a dock bonus', () => {
  assert.deepEqual(
    newLoot(1, 20).map((p) => p.id),
    ['vector', 'hive', 'spinal', 'core'],
  )
  assert.deepEqual(newLoot(12, 19), [])
  const s = newCampaign()
  for (let i = 0; i < 10; i++) {
    assert.ok(act(s, 'win', 0))
    const old = s.drops
    const recovery = act(s, 'dock')
    assert.deepEqual(
      recovery.loot,
      newLoot(old, s.drops).map((v) => v.id),
    )
  }
  assert.ok(s.drops >= 20)
  assert.equal(spare(s, parts.core), 1)
  const bill = outfit(s, 0, { gun: 'spinal', engine: 'vector', bay: 'hive', power: 'core' })
  assert.equal(bill.alloy + bill.cores, 0)
  assert.equal(new Flight(s).command(7), true)
  assert.equal(s.tech.length, 0)
  check(s)
})

test('refusing an invalid or unaffordable blueprint changes no resources, calendar or fleet records', () => {
  const s = newCampaign()
  for (const changes of [
    { gun: null },
    { gun: 'vector' },
    { gun: 'constructor' },
    { bay: {} },
    { engine: 'boost', frame: 1 },
    { frame: -1 },
    { paint: 999 },
    { frame: 2 },
    { frame: 3 },
    { name: '   ' },
    { name: '0123456789012345678' },
    { name: 'lEviathan-L' },
    { name: '<svg>' },
    { name: 'Foo\nBar' },
    { power: 'slim', engine: 'cruise' },
    { bay: 'hive' },
    { power: 'core' },
    { extra: 'armor' },
    { engine: 'rift' },
    { gun: 'spinal' },
    {},
  ]) {
    refuses(s, 'outfit', { id: null, fit: stockShip(s, changes) })
  }
  refuses(s, 'outfit', { id: 0, fit: { ...fitFor(s), frame: 1 } })
  refuses(s, 'outfit', { id: 0, fit: fitFor(s) })
  refuses(s, 'outfit', { id: 7, fit: stockShip(s) })
  const tooMuch = { ...fitFor(s), bay: 'strike', power: 'slim' }
  assert.match(order(s, 0, tooMuch).error, /more power/)
  refuses(s, 'outfit', { id: 0, fit: tooMuch })
  assert.match(order(s, null, stockShip(s)).error, /alloy/)
  const n = outfit(s, 0, { name: "N'Golo 2", paint: 4 })
  assert.equal(n.days + n.alloy + n.cores, 0)
  assert.equal(shipName(s), "N'Golo 2")
  assert.equal(s.day, 0)
  check(s)
})

test('uncommitted test flights support a fully locked build, including in late combat and after defeat', () => {
  const s = newCampaign(),
    base = structuredClone(s)
  const f = stockShip(s, {
    gun: 'prism',
    engine: 'rift',
    bay: 'hive',
    power: 'core',
    extra: 'ring',
    frame: 2,
  })
  const bill = order(s, null, f)
  assert.ok(bill.trial && bill.locks.length > 1 && bill.error)
  refuses(s, 'outfit', { id: null, fit: f })
  const trial = trialState(s, null, f)
  assert.equal(trial.escort, null)
  const { g } = sortie(trial, 'trial')
  assert.ok(g.test && g.tech.beam && !g.tech.coil)
  assert.equal(g.ship.name, f.name)
  assert.equal(g.ship.index, 2)
  assert.equal(g.ship.max, 2150)
  assert.equal(g.ship.stats.fighters, 7)
  assert.notEqual(g.phase, 'active')
  const lost = sortie(trialState(s, null, stockShip(s)), 'trial', null)
  assert.equal(lost.g.phase, 'defeat')
  assert.deepEqual(s, base)
  assert.equal(trialState(s, null, newFit(s)), null)
  assert.equal(trialState(s, null, { ...f, power: 'slim' }), null)
})

test('fit every module onto each compatible frame, resolve it in flight and read back the exact design', () => {
  const sample = endgame()
  assert.equal(modules.length, 24)
  for (const m of modules) {
    for (let frame = 0; frame < 4; frame++) {
      const s = structuredClone(sample)
      const f = stockShip(s, { frame, power: 'core', [m.slot]: m.id })
      const bill = order(s, null, f)
      assert.equal(bill.error, '', frame + ' ' + m.id + ' ' + bill.error)
      assert.ok(act(s, 'outfit', { id: null, fit: f }))
      assert.deepEqual(hardware(s, f), new Flight(s, 'free').ship.fit)
      for (const { id } of sockets) assert.equal(f[id], fitFor(saved(s))[id])
      check(s)
    }
  }
})

test('fixed mounts explicitly gate active weapons, ammo, cooldowns, heat and drone complement', () => {
  function prepare(changes) {
    const s = endgame()
    assert.ok(outfit(s, 0, { ...changes, power: 'core' }))
    assert.ok(act(s, 'flag', 0))
    act(s, 'escort', null)
    return new Flight(s, 'trial')
  }
  const stockFlight = prepare({})
  assert.ok(stockFlight.tech.beam && stockFlight.tech.coil && stockFlight.tech.twin)
  assert.ok(stockFlight.command(0) && stockFlight.command(1))
  assert.equal(stockFlight.missiles.length, 4)
  assert.equal(stockFlight.drones.length, 3)
  const flak = prepare({ gun: 'bastion', bay: 'hive' })
  assert.ok(!flak.command(5) && !flak.command(7))
  assert.ok(flak.command(0) && flak.command(1) && flak.command(6))
  assert.equal(flak.missiles.length, 6)
  assert.equal(flak.drones.length, 5)
  assert.ok(flak.timeouts[1] < stockFlight.timeouts[1])
  assert.equal(flak.timeouts[6] * 2, stockFlight.timeouts[6])
  const kinetic = prepare({ gun: 'rotary', bay: 'strike', extra: 'radiator' })
  assert.ok(!kinetic.command(5) && !kinetic.command(7))
  assert.equal(kinetic.ship.stats.firepower, stockFlight.ship.stats.firepower * 1.5)
  assert.ok(kinetic.ship.stats.heat > stockFlight.ship.stats.heat)
  assert.equal(kinetic.ship.stats.cooling, stockFlight.ship.stats.cooling * 1.5)
  const rail = prepare({ gun: 'spinal' })
  assert.ok(!rail.command(5) && rail.command(7))
  assert.equal(rail.rail.shots, 2)
  for (let i = 0; i < 54; i++) rail.tick()
  assert.equal(rail.rounds.find((r) => r.rail)?.damage, 454)
  const prism = prepare({ gun: 'prism' })
  prism.heat = 60
  assert.ok(!prism.command(7) && prism.command(5))
  assert.equal(prism.heat, 100)
  assert.ok(prism.ship.stats.lanceDamage > stockFlight.ship.stats.lanceDamage)
  const med = prepare({ bay: 'hospital', extra: 'ring' })
  med.ship.hp -= 600
  assert.ok(med.command(2))
  assert.ok(med.drones.at(0).repair > stockFlight.ship.stats.repair * 2)
  assert.ok(med.timeouts[3] < stockFlight.timeouts[3])
  const veil = prepare({ extra: 'veil' })
  assert.equal(veil.ship.maxShield, 576)
  assert.equal(veil.ship.shield, veil.ship.maxShield)
})

test('engine, dry mass and power choices affect live movement, interplanetary travel and capacity', () => {
  const s = saturn()
  const trial = (options) => trialState(s, null, stockShip(s, options))
  const base = trial({}),
    drive = trial({ engine: 'vector' }),
    boost = trial({ engine: 'boost' }),
    armor = trial({ extra: 'armor' })
  const neutron = trial({ engine: 'cruise' })
  const days = (a) => route(a, 'earth').days
  assert.ok(days(drive) < days(base) && days(neutron) < days(drive) && days(boost) > days(base))
  function burn(state) {
    const g = new Flight(state, 'free')
    g.steering.x = 1
    for (let i = 0; i < 30; i++) g.tick()
    return g.ship.vx
  }
  assert.ok(burn(boost) > burn(drive) && burn(drive) > burn(base) && burn(base) > burn(armor))
  assert.equal(profile(armor).hull - profile(base).hull, 340)
  assert.equal(bus(fitFor(armor)).mass, 112)
  assert.equal(bus(fitFor(drive)).draw, 8)
  const f = stockShip(s, { engine: 'vector', gun: 'spinal', bay: 'hive', extra: 'veil' })
  assert.match(order(s, null, f).error, /6 more power/)
  f.power = 'core'
  assert.equal(order(s, null, f).error, '')
})

test('a prospecting bay changes both piloted and automated mining, the quoted yield matches the award', () => {
  const s = example('01-Luna')
  assert.equal(s.here, 'luna')
  const a = structuredClone(s)
  assert.ok(outfit(s, 0, { bay: 'drill' }))
  const g = sortie(s, 'extract').g
  assert.equal(g.phase, 'victory')
  const before = yieldRange(a, a.here)
  assert.deepEqual(
    yieldRange(s, s.here),
    before.map((n) => n + 12),
  )
  assert.equal(
    g.cargo,
    g.collected.reduce((n, k) => n + yieldFor(s.here, k) + 4, 0),
  )
  assert.equal(act(s, 'extract', g.collected).amount, g.cargo)
  assert.equal(act(s, 'extract', [0, 0, 0]).amount, act(a, 'extract', [0, 0, 0]).amount + 12)
  assert.equal(profile(a).fighters - 1, profile(s).fighters)
  check(s)
})

test('two ships of one class have separate equipment and an escort uses its own mounts', () => {
  const s = saturn(),
    old = fitFor(s, 0)
  const a = outfit(s, null, { name: 'Shiloh', bay: 'strike', engine: 'vector', gun: 'bastion' })
  const b = outfit(s, null, { name: 'Delphi', bay: 'hospital', gun: 'spinal', engine: 'main' })
  assert.deepEqual([s.hull, s.escort], [b.id, a.id])
  assert.equal(frameOf(s, b.id), frameOf(s, a.id))
  const g = new Flight(s)
  assert.equal(g.ship.name, 'Delphi')
  assert.equal(g.wing.name, 'Shiloh')
  assert.ok(g.wing.stats.flak && !g.ship.stats.flak)
  assert.equal(g.wing.fit.engine, 'vector')
  assert.ok(g.wing.stats.thrust > g.ship.stats.thrust)
  const { g: f, counts } = sortie(s)
  assert.ok(counts.rail && f.phase === 'victory')
  assert.ok(act(s, 'flag', a.id))
  assert.equal(s.escort, b.id)
  const { g: swap, counts: events } = sortie(s, 'fight', pilot)
  assert.ok(events.rail)
  assert.equal(swap.phase, 'victory')
  assert.deepEqual(fitFor(s, 0), old)
  check(s)
})

test('limited berths, safe recycling and ID reuse keep all modules accounted for', () => {
  const s = saturn()
  const ids = []
  const before = s.alloy
  for (let i = 0; i < maxShips - 4; i++) {
    const b = outfit(s, null, { gun: 'rotary' })
    assert.ok(b)
    assert.equal(s.yard.made.rotary, i + 1)
    ids.push(b.id)
  }
  assert.equal(shipIds(s).length, maxShips)
  assert.equal(new Set(shipIds(s).map((k) => shipName(s, k))).size, maxShips)
  assert.ok(s.alloy < before)
  assert.match(order(s, null, stockShip(s)).error, /berths/)
  refuses(s, 'outfit', { id: null, fit: stockShip(s) })
  refuses(s, 'recycle', s.hull)
  refuses(s, 'recycle', s.escort)
  refuses(s, 'recycle', 0)
  const old = ids[0]
  const n = act(s, 'recycle', old)
  assert.equal(n.amount, 10)
  assert.equal(spare(s, parts.rotary), 1)
  assert.ok(!s.owned.includes(old))
  refuses(s, 'recycle', old)
  const b = outfit(s, null, { gun: 'rotary', name: 'Aten' })
  assert.equal(b.id, old)
  assert.equal(b.alloy, 20)
  assert.equal(spare(s, parts.rotary), 0)
  assert.equal(s.yard.made.rotary, 8)
  assert.ok(Buffer.byteLength(JSON.stringify(portable(s))) < 14336)
  assert.ok(trialState(s, null, stockShip(s)))
  check(s)
})

test('yard days advance raid clocks like expeditions and purely cosmetic changes consume no days', () => {
  const s = example('01-Luna')
  s.raiders.push({ id: 'earth', eta: s.day + 1, grade: 2 })
  outfit(s, 0, { paint: 1 })
  assert.ok(!blocked(s, 'earth'))
  const r = outfit(s, 0, { bay: 'drill' })
  assert.ok(r.news.length && blocked(s, 'earth'))
  check(s)
})

test('save importer rejects broken fleet IDs, unpowered fits, duplicate salvage, unsafe names and impossible loadouts', () => {
  const s = example('01-Luna')
  assert.ok(outfit(s, null, { engine: 'vector', bay: 'strike' }))
  const a = s.hull
  for (const corrupt of [
    (a) => {
      delete a.yard
    },
    (a) => {
      delete a.yard.ships
    },
    (a) => {
      a.yard.ships = null
    },
    (a) => {
      a.yard.made.strike = 0
    },
    (a) => {
      a.yard.made.strike = 0.5
    },
    (a) => {
      a.yard.made.strike = 99
    },
    (a) => {
      a.yard.made.toString = 1
    },
    (a) => {
      a.yard.made.gun = 3
    },
    (a) => {
      a.yard.made.battery = 2
    },
    (a) => {
      a.owned.push(12)
    },
    (a) => {
      a.owned.push(7)
    },
    (a) => {
      a.owned.push(a.hull)
    },
    (a) => {
      a.yard.ships[0] = { ...fitFor(a, 0), engine: 'vector' }
    },
    (a) => {
      a.yard.ships[0] = { ...fitFor(a, 0), frame: 3 }
    },
    (a) => {
      a.yard.ships[7] = fitFor(a, 0)
    },
    (a) => {
      a.drops = 0
    },
    (a) => {
      a.yard.ships[a.hull].name = 'LEViathan-L'
    },
    (a) => {
      a.yard.ships[a.hull].name = '<button>'
    },
    (a) => {
      a.yard.ships[a.hull].gun = 'hive'
    },
    (a) => {
      a.yard.ships[a.hull].gun = null
    },
    (a) => {
      a.yard.ships[a.hull].engine = 'rift'
    },
    (a) => {
      a.yard.ships[a.hull].frame = 3
    },
    (a) => {
      a.yard.ships[a.hull].power = 'slim'
    },
  ]) {
    const bad = structuredClone(s)
    corrupt(bad)
    assert.equal(saved(bad), null, corrupt.toString())
    assert.equal(unpackSave(packSave(bad)), null)
  }
  const attempt = structuredClone(s)
  attempt.yard.ships[a].hull = 1e9
  attempt.yard.ships[a].rail = true
  assert.deepEqual(saved(attempt), s)
  check(s)
})

test('locked or incomplete blueprints survive a save and can only be launched after fitting and paying', () => {
  const s = newCampaign(),
    snapshot = structuredClone(s)
  const plan = { ...newFit(s, 2), gun: 'spinal', power: 'core' }
  assert.equal(act(s, 'plan', plan).index, 0)
  assert.ok(onFile(s, plan))
  assert.deepEqual(s, { ...snapshot, yard: { ships: {}, made: {}, plans: [plan] } })
  assert.equal(spare(s, parts.spinal), 0)
  check(s)
  const savedPlan = plans(saved(s))[0]
  const restored = fromPlan(s, null, savedPlan)
  assert.notStrictEqual(restored, savedPlan)
  assert.equal(fromPlan(s, 0, savedPlan), null)
  refuses(s, 'outfit', { id: null, fit: restored })
  assert.equal(trialState(s, null, restored), null)
  Object.assign(restored, { engine: 'vector', bay: 'hive', extra: 'ring' })
  assert.ok(trialState(s, null, restored))
  assert.ok(!onFile(s, restored))
  assert.equal(planIndex(s, restored), 0)
  assert.equal(act(s, 'plan', restored).index, 0)
  assert.ok(plans(s).length === 1 && onFile(s, restored))
  refuses(s, 'outfit', { id: null, fit: restored })
  check(s)
})

test('copying blueprints consumes no inventory, refits preserve identity, and repeated builds pay actual costs', () => {
  const s = saturn()
  const design = stockShip(s, { name: 'Asteria', engine: 'vector', power: 'double', paint: 4 })
  assert.ok(act(s, 'plan', design))
  const first = act(s, 'outfit', { id: null, fit: fromPlan(s, null, design) })
  assert.equal(first.alloy, 32)
  assert.equal(first.cores, 0)
  const copy = fromPlan(s, null, design)
  assert.notEqual(copy.name, design.name)
  const refit = fromPlan(s, 0, design)
  assert.equal(refit.name, shipName(s, 0))
  assert.equal(order(s, 0, refit).alloy, 28)
  const second = act(s, 'outfit', { id: null, fit: copy })
  assert.equal(second.alloy, 48)
  assert.equal(second.cores, 1)
  assert.equal(spare(s, parts.vector), 0)
  assert.ok(act(s, 'forget', 0))
  assert.deepEqual(plans(s), [])
  assert.equal(fitFor(s, first.id).engine, 'vector')
  assert.equal(spare(s, parts.vector), 0)
  check(s)
})

test('blueprint limit and malformed save checks cover partial slots and case-insensitive names', () => {
  const s = newCampaign()
  for (let i = 0; i < maxPlans; i++)
    assert.equal(act(s, 'plan', { ...newFit(s), name: 'Plan ' + (i + 1) }).index, i)
  refuses(s, 'plan', newFit(s))
  refuses(s, 'forget', 99)
  refuses(s, 'plan', { ...newFit(s), name: 'Plan 1', engine: 'prism' })
  assert.equal(act(s, 'plan', { ...newFit(s), name: 'PLAN 1', power: 'core' }).index, 0)
  for (const f of [
    null,
    {},
    { ...newFit(s), name: 'Plan 2' },
    { ...newFit(s), name: '<img>' },
    { ...newFit(s), gun: 'main' },
    { ...newFit(s), extra: null },
  ]) {
    const bad = structuredClone(s)
    bad.yard.plans[0] = f
    assert.equal(saved(bad), null)
  }
  check(s)
})
