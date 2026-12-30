// Exercise every buildable kit through an independent, full combat cycle.
// All motion, approach checks, weapon collisions and repairs run in Flight.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { newCampaign } from '../src/sol/campaign.js'
import { fitFor, trialState } from '../src/sol/yard.js'
import { Flight, dist, STEP } from '../src/sol/flight.js'
import { deckPlans, patterns } from '../src/sol/ships.js'
import { flightRange, canLaunch } from '../src/sol/airOps.js'
import { exitPose } from '../src/sol/departure.js'

const s = { ...newCampaign(), owned: [0, 1, 2, 3] }
const carriers = [...s.owned.map((i) => fitFor(s, i)), ...patterns, ...deckPlans]
const stats = {
  count: 0,
  fire: 0,
  repair: 0,
  recall: 0,
  empty: 0,
  low: 0,
  redock: 0,
  service: 0,
  relaunch: 0,
  maxReturn: 0,
  minCycle: 1e5,
  maxCycle: 0,
  byHull: {},
}
const hash = createHash('sha256')
let max,
  errors = []
const round = (n) => +n.toFixed(3)
for (let i = 0; i < 243; i++)
  for (let color = 0; color < 6; color++) {
    const kit = i.toString(3).padStart(5, '0') + color
    const index = (i * 7 + color * 3) % carriers.length
    const carrier = carriers[index]
    const state = trialState(s, index < 4 ? index : null, {
      ...carrier,
      wing: [{ name: 'Survey', kit, n: 1 }],
    })
    assert(state, carrier.name)
    const g = new Flight(state, 'trial')
    flightRange(g)
    const [d] = g.air.units
    assert(g.command(1))
    const n = i * 6 + color
    if (color === 0) g.level(1)
    if (color === 1) g.level(-1)
    if (color === 2) g.order(-63, 171)
    if (color === 3) g.order(-550, -216)
    if (color === 4) g.steering.boost = true
    let outbound, returning, docked, serviced
    for (let j = 0; j < 36 / STEP; j++) {
      if (color === 4 || color === 5) {
        g.steering.x = Math.cos(g.elapsed * 0.84)
        g.steering.y = Math.sin(g.elapsed * 1.07)
        if (j % 160 === 12) g.level(j % 320 === 12 ? 1 : -1)
      }
      g.tick()
      if (d.airborne) {
        assert(
          Number.isFinite(
            d.x + d.y + d.z + d.vx + d.vy + d.vz + d.angle + d.launchPitch + d.ax + d.ay + d.az,
          ),
          kit,
        )
      }
      if (color === 3 && d.shots > 0 && d.phase === 'attack') {
        assert(g.air.order(g, 'recall', [d]))
        stats.recall++
      }
      if (d.phase === 'return' && !returning) {
        returning = g.elapsed
        if (!d.ammo) stats.empty++
        else if (d.hp <= d.max * 0.35) stats.low++
      }
      for (const e of g.drain()) {
        if (e.type === 'sortie' && !outbound) outbound = g.elapsed
        if (e.type === 'docked') {
          const at = exitPose(g.ship, d.bay, g.elapsed).point
          assert(dist(d, at) < 1e-5)
          assert(!g.drones.includes(d))
          docked = g.elapsed
          if (d.hp < d.max) stats.repair++
          assert(!g.command(1))
        }
        if (e.type === 'serviced') serviced = g.elapsed
      }
      if (serviced) {
        assert.deepEqual([d.hp, d.ammo, d.recoveries], [d.max, d.spec.ammo, 1])
        assert(canLaunch(d))
        assert(g.command(1))
        g.tick()
        assert.equal(d.sorties, 2)
        assert.equal(g.drones[0], d)
        stats.relaunch++
        break
      }
    }
    if (!serviced || !outbound || !returning || !docked || !d.shots)
      errors.push([kit, carrier.name, d.phase, d.shots, g.phase, round(dist(d, g.ship))])
    else {
      stats.count++
      stats.byHull[carrier.name] = (stats.byHull[carrier.name] || 0) + 1
      stats.redock++
      stats.service++
      stats.fire += d.shots
      const t = docked - returning
      if (t > stats.maxReturn) max = [kit, carrier.name]
      stats.maxReturn = Math.max(stats.maxReturn, t)
      stats.minCycle = Math.min(stats.minCycle, serviced)
      stats.maxCycle = Math.max(stats.maxCycle, serviced)
      hash.update(
        JSON.stringify([n, carrier.name, d.shots, round(returning), round(docked), round(serviced)]),
      )
    }
  }
console.log(
  JSON.stringify(
    {
      ...stats,
      minCycle: round(stats.minCycle),
      maxCycle: round(stats.maxCycle),
      maxReturn: round(stats.maxReturn),
      longestApproach: max,
      failed: errors.length,
      breakdown: errors.reduce((a, e) => ({ ...a, [e[2]]: (a[e[2]] || 0) + 1 }), {}),
      examples: errors.slice(0, 5),
      digest: hash.digest('hex'),
    },
    null,
    2,
  ),
)
assert.equal(errors.length, 0)
assert.equal(stats.count, 1458)
assert.equal(Object.keys(stats.byHull).length, carriers.length)
