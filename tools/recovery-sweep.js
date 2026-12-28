// Force one loss on each mount of every ship in the library. At the same
// checkpoint, try a cashless rebuild and a series of individual replacements.
import { readFileSync, readdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { act, readSave } from '../src/sol/campaign.js'
import { breach, vessel } from '../src/sol/damage.js'
import { Flight } from '../src/sol/flight.js'
import { condition, healthOf, needed } from '../src/sol/integrity.js'
import { packSave, portable, unpackSave } from '../src/sol/portable.js'
import { canReach, priorityPart } from '../src/sol/recovery.js'
import { fitFor, modules, order, spare } from '../src/sol/yard.js'

const plans = ['models/foundry', 'models/breach', 'examples/breach', 'models/recovery'].flatMap((dir) =>
  readdirSync(dir)
    .sort()
    .filter((key) => key.endsWith('.ovhull'))
    .map((key) => dir + '/' + key),
)
assert.equal(plans.length, 17)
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
function inspect(file) {
  const plan = JSON.parse(readFileSync(file))
  const original = readSave(readFileSync('examples/07-Shipyard.json', 'utf8'))
  // A fully researched late save, moved home so all ships can use one yard.
  Object.assign(original, { alloy: 8000, cores: 300, bases: [], raiders: [], here: 'earth' })
  assert.equal(order(original, null, plan).error, '', file)
  assert(act(original, 'outfit', { id: null, fit: plan }))
  const id = original.hull
  assert.deepEqual(fitFor(original), plan)
  const base = roundtrip(original)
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
console.log(JSON.stringify(tally, null, 2))
