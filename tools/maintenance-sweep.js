// Exercise the real Earth encounter for all 243 configurations and 6 liveries.
// Synthetic 0 HP fixtures then cover replacement prices even for the gunships
// which routinely survive the first battle.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { Flight } from '../src/sol/flight.js'
import { act, newCampaign, readSave } from '../src/sol/campaign.js'
import { performanceOf } from '../src/sol/airframe.js'
import { relief } from '../src/sol/pilots.js'
import { assigned } from '../src/sol/airCondition.js'
import { canLaunch } from '../src/sol/airOps.js'
import { wingOrder } from '../src/sol/wingService.js'

const hash = createHash('sha256')
const summary = {
  kits: 0,
  liveDamaged: 0,
  launches: 0,
  withdrawals: 0,
  reloads: 0,
  service: 0,
  rebuilt: 0,
  kitDiscounts: 0,
  rangeTests: 0,
  byFrame: [],
}
for (let design = 0; design < 243; design++)
  for (let paint = 0; paint < 6; paint++) {
    const kit = design.toString(3).padStart(5, '0') + paint
    const spec = performanceOf(kit)
    const frame = (summary.byFrame[spec.frame] ??= {
      kits: 0,
      stock: spec.frame,
      minimum: 1e5,
      maximum: 0,
      damaged: 0,
    })
    frame.kits++
    const s = newCampaign()
    const wing = [{ name: 'Aster', kit, n: 1 }]
    assert(act(s, 'assignWing', { id: 0, wing }))
    const g = new Flight(s)
    assert(g.command(1))
    const [d] = g.air.units
    // Retreat on the very first hit. No synthetic fire in this leg.
    for (let i = 0; i < 1200 && g.phase === 'active' && d.hp === d.max; i++) g.tick()
    assert.equal(d.sorties, 1)
    summary.launches++
    const result = act(s, g.phase === 'active' ? 'withdraw' : 'battle', g)
    assert(result)
    if (g.phase === 'active') summary.withdrawals++
    const copy = readSave(JSON.stringify(s))
    assert.deepEqual(copy, s)
    const next = new Flight(copy)
    assert.equal(next.air.units[0].hp, d.hp)
    assert.equal(next.air.units[0].kit, kit)
    assert.equal(next.air.units[0].spec.ammo, spec.ammo)
    summary.reloads++
    if (d.hp < d.max) {
      summary.liveDamaged++
      frame.damaged++
      const where = paint % 2 ? 'carrier' : 'yard'
      assert(act(copy, 'serviceWing', { id: 0, index: 0, where }))
      assert(!copy.airDamage)
      assert.equal(assigned(copy, 0)[0].hp, spec.hp)
      summary.service++
    }
    for (const where of ['carrier', 'yard']) {
      copy.airDamage = { 0: [0] }
      relief(copy)
      copy.yard.frames = 1
      const state = readSave(JSON.stringify(copy))
      const lost = new Flight(state)
      assert(!canLaunch(lost.air.units[0]))
      assert(!lost.command(1))
      const practice = new Flight(state, 'trial')
      assert(canLaunch(practice.air.units[0]))
      summary.rangeTests++
      const args = { id: 0, index: 'all', where }
      const standard = wingOrder(state, args)
      assert.equal(standard.alloy, [2, 3, 5][spec.frame] + Number(where === 'carrier'))
      const discounted = wingOrder(state, { ...args, kits: true })
      assert.equal(standard.alloy - discounted.alloy, 2)
      assert(standard.days === discounted.days && standard.days >= 1)
      summary.kitDiscounts++
      const amount = state.alloy
      const paid = act(state, 'serviceWing', { ...args, kits: true })
      assert(paid)
      assert.equal(state.alloy, amount - discounted.alloy + paid.extra)
      assert(!state.airDamage && !state.yard.frames)
      assert(!act(state, 'serviceWing', args))
      const flight = new Flight(readSave(JSON.stringify(state)))
      assert(flight.command(1))
      const [replacement] = flight.air.units
      assert.equal(replacement.hp, spec.hp)
      assert.equal(replacement.kit, kit)
      frame.minimum = Math.min(frame.minimum, standard.alloy)
      frame.maximum = Math.max(frame.maximum, standard.alloy)
      summary.rebuilt++
      hash.update(JSON.stringify([kit, d.hp, d.max, where, standard.alloy, discounted.days]))
    }
    summary.kits++
  }
assert.equal(summary.kits, 1458)
assert.equal(summary.service, summary.liveDamaged)
assert.equal(summary.rebuilt, 2916)
summary.digest = hash.digest('hex')

// Optional paired comparison. The same controller flies both releases.
async function run(dir) {
  const root = pathToFileURL(resolve(dir) + '/')
  const { pilot, sortie } = await import(new URL('tools/sol-tour.js', root))
  const { act, readSave } = await import(new URL('src/sol/campaign.js', root))
  const { Flight } = await import(new URL('src/sol/flight.js', root))
  const s = readSave(readFileSync(new URL('../examples/wing/before.json', import.meta.url), 'utf8'))
  const { g } = sortie(s, 'fight', (g, i) => {
    if (i < 210) return
    if (i === 210) g.air.order(g, 'cycle', g.air.units)
    const target = g.target.disabled[1] ? 2 : 1
    if (!g.target.disabled[target]) while (g.part !== target) g.subsystem()
    pilot(g)
  })
  assert.equal(g.phase, 'victory')
  assert(act(s, 'battle', g))
  assert(act(s, 'recover'))
  const next = new Flight(readSave(JSON.stringify(s)))
  return {
    outcome: g.phase,
    seconds: +g.elapsed.toFixed(2),
    returned: g.air.units.map((d) => Math.round(d.hp)),
    next: next.air.units.map((d) => d.hp),
    ready: next.air.units.filter(canLaunch).length,
  }
}
if (process.argv[2]) {
  summary.before = await run(process.argv[2])
  summary.after = await run('.')
  assert.deepEqual(summary.after.returned, summary.after.next)
}
console.log(JSON.stringify(summary, null, 2))
