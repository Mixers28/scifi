// Force one loss on each mount of every ship in the library. At the same
// checkpoint, try a cashless rebuild and a series of individual replacements.
import { readFileSync, readdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { act, readSave } from '../src/sol/campaign.js'
import { breach, vessel } from '../src/sol/damage.js'
import { Flight } from '../src/sol/flight.js'
import { condition, healthOf, needed } from '../src/sol/integrity.js'
import { packSave, portable, unpackSave } from '../src/sol/portable.js'
import { canReach, donorParts, priorityPart, repairOrder } from '../src/sol/recovery.js'
import { fitFor, locked, modules, order, parts, spare } from '../src/sol/yard.js'

// Keep archived Recovery reports reproducible with their original 17 plans.
const flightDeck = process.argv.includes('--flightdeck')
const plans = [
  'models/foundry',
  'models/breach',
  'examples/breach',
  'models/recovery',
  ...(flightDeck ? ['examples/flightdeck'] : []),
].flatMap((dir) =>
  readdirSync(dir)
    .sort()
    .filter((key) => key.endsWith('.ovhull'))
    .map((key) => dir + '/' + key),
)
assert.equal(plans.length, flightDeck ? 20 : 17)
const saved = (s) => readSave(JSON.stringify(s))
const store = (s) => modules.map((p) => spare(s, p))
const tally = { plans: [], cuts: 0, cores: 0, isolated: 0, branches: 0, replaced: 0, checkpoints: 0 }
function roundtrip(s) {
  const copy = saved(s)
  assert.deepEqual(copy, s)
  assert.deepEqual(unpackSave(packSave(s)), portable(s))
  tally.checkpoints++
  return copy
}
function homePort() {
  const original = readSave(readFileSync('examples/07-Shipyard.json', 'utf8'))
  // A fully researched late save, moved home so all ships can use one yard.
  Object.assign(original, { alloy: 8000, cores: 300, bases: [], raiders: [], here: 'earth' })
  return original
}
const gear = {
  accept: { gun: 0, engine: 0, bay: 0 },
  wrongSlot: 0,
  power: 0,
  total: 0,
  hulls: 0,
  checks: 0,
}
function interchange(base) {
  // A staged crate contains one copy of every permitted nonstandard
  // weapon, drive and bay. Use the same inventory path as combat loot.
  const slots = Object.keys(gear.accept)
  const cargo = modules.filter((p) => slots.includes(p.slot) && p.alloy && !locked(base, p))
  const bag = Object.fromEntries(cargo.map((p) => [p.id, 1]))
  const id = base.hull
  function inspectSave(s) {
    assert.deepEqual(saved(s), s)
    assert.deepEqual(unpackSave(packSave(s)), portable(s))
    gear.checks++
  }
  Object.assign(base, { wreck: { earth: [1, 0] }, crates: { earth: bag } })
  inspectSave(base)
  assert.deepEqual(act(base, 'recover').intact, bag)
  inspectSave(base)
  gear.hulls++
  for (const target of vessel(base).sections.filter((p) => slots.includes(p.slot))) {
    const i = target.i
    const damaged = structuredClone(base)
    const g = new Flight(damaged)
    g.ship.shield = 0
    g.hit(g.ship, g.ship.sections[i].max, i)
    assert(act(damaged, 'withdraw', g))
    inspectSave(damaged)
    const offered = donorParts(damaged, vessel(damaged).sections[i])
    assert.deepEqual(
      offered,
      cargo.filter((p) => p.slot === target.slot && p.id !== target.k),
    )
    for (const { id: k, slot } of cargo) {
      const s = structuredClone(damaged)
      const request = { id, mode: 'part', i, k }
      const quote = repairOrder(s, request)
      const initial = spare(s, parts[k])
      const billed = act(s, 'service', request)
      gear.total++
      if (quote.error) {
        if (slot === target.slot) {
          assert.match(quote.error, /power/)
          gear.power++
        } else gear.wrongSlot++
        assert.equal(billed, null)
        assert.deepEqual(s, damaged)
        continue
      }
      assert.equal(slot, target.slot)
      assert.equal(billed.spares[k], 1)
      assert.equal(billed.alloy + billed.cores, 0)
      assert.equal(spare(s, parts[k]), initial - 1)
      assert.equal(needed(s, id), needed(damaged, id) - 1)
      const replacement = new Flight(s).ship.sections[i]
      assert.equal(replacement.k, k)
      assert.deepEqual(replacement.links, target.links)
      const complete = structuredClone(s)
      assert.equal(act(s, 'service', request), null)
      assert.deepEqual(complete, s)
      inspectSave(s)
      gear.accept[slot]++
    }
  }
}
function inspect(file) {
  const plan = JSON.parse(readFileSync(file))
  const original = homePort()
  assert.equal(order(original, null, plan).error, '', file)
  assert(act(original, 'outfit', { id: null, fit: plan }))
  const id = original.hull
  assert.deepEqual(fitFor(original), plan)
  const base = roundtrip(original)
  interchange(structuredClone(base))
  const clean = vessel(base)
  const stock = store(base)
  function ready(s) {
    assert.equal(condition(s, id), undefined)
    assert.deepEqual(fitFor(s, id), plan)
    const ship = new Flight(s).ship
    assert.deepEqual(healthOf(ship), healthOf(clean))
    assert.deepEqual(ship.disabled, clean.disabled)
    assert.equal(ship.stats.thrust, clean.stats.thrust)
    assert(store(s).every((n, i) => n >= 0 && n <= stock[i]))
    roundtrip(s)
  }
  const extent = []
  for (let i = 0; i < clean.sections.length; i++) {
    const s = structuredClone(base)
    const g = new Flight(s)
    const p = g.ship.sections[i]
    g.ship.shield = 0
    if (i === 0) {
      // A zero hit index asks Flight to select a surface automatically.
      // To address the command core directly, apply its damage first.
      breach(g, g.ship, p, p.max)
      g.hit(g.ship, 0)
      g.tick()
      assert.equal(g.phase, 'defeat')
      tally.cores++
    } else {
      g.hit(g.ship, p.max, i)
      assert(p.lost && g.ship.hp > 0, file + ' section ' + i)
    }
    assert(act(s, i ? 'withdraw' : 'battle', g))
    const holes = needed(s, id)
    extent.push(holes)
    tally.cuts++
    if (i) holes === 1 ? tally.isolated++ : tally.branches++
    assert(holes > 0)
    assert.equal(condition(s, id)[i + 1], 0)
    assert.deepEqual(healthOf(vessel(s)), condition(s, id))
    const rescue = roundtrip(s)
    rescue.cores = rescue.alloy = 0
    const emergency = act(rescue, 'service', { mode: 'reserve', id })
    assert(emergency)
    assert.equal(emergency.alloy + emergency.cores, 0)
    assert.equal(rescue.cores, 0)
    assert.equal(rescue.alloy, emergency.extra)
    ready(rescue)
    for (let n = holes; n > 0; n--) {
      const a = vessel(s)
      const next = priorityPart(a)
      assert(next.lost && canReach(a, next))
      assert(act(s, 'service', { mode: 'part', id, i: next.i }))
      assert.equal(needed(s, id), n - 1)
      assert.deepEqual(fitFor(s, id), plan)
      roundtrip(s)
      tally.replaced++
    }
    if (condition(s, id)) assert(act(s, 'service', { mode: 'dock', id }))
    ready(s)
  }
  tally.plans.push({
    file,
    sections: extent.length,
    largestBranch: Math.max(...extent.slice(1)),
    holes: extent,
  })
}
for (const path of plans) {
  try {
    inspect(path)
  } catch (e) {
    console.error(path)
    throw e
  }
}
for (const id of [0, 1, 2, 3]) {
  const s = homePort()
  if (!s.owned.includes(id)) assert(act(s, 'commission', id))
  if (s.hull !== id) assert(act(s, 'flag', id))
  interchange(s)
}
console.log(JSON.stringify({ ...tally, gear }, null, 2))
