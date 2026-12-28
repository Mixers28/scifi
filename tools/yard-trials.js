// Small, controlled comparisons using the shipping flight simulation and
// game economy. Change just one fitting from the comparison build.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readSave, act, route } from '../src/sol/campaign.js'
import { Flight } from '../src/sol/flight.js'
import { newFit, order, profile, stock, trialState } from '../src/sol/yard.js'

const start = readSave(readFileSync('examples/07-Shipyard.json', 'utf8'))
const builds = {
  stock: {},
  vector: { engine: 'vector' },
  torch: { engine: 'boost' },
  ion: { engine: 'cruise' },
  heavy: { extra: 'armor' },
  rotary: { gun: 'rotary' },
  flak: { gun: 'bastion' },
  rail: { gun: 'spinal' },
  strike: { bay: 'strike' },
  swarm: { bay: 'hive' },
  prospect: { bay: 'drill' },
}
const metrics = {}
for (const [name, changes] of Object.entries(builds)) {
  const fit = { ...newFit(start), ...stock, ...changes }
  const bill = order(start, null, fit)
  assert.equal(bill.error, '', name)
  const sim = trialState(start, null, fit)
  const stats = profile(sim)
  const travel = route(sim, 'earth')
  const burn = new Flight(sim, 'free')
  const initial = burn.ship.vx
  burn.steering.x = 1
  for (let i = 0; i < 30; i++) burn.tick()
  const weapons = new Flight(sim, 'trial')
  assert.ok(weapons.command(0) && weapons.command(1) && weapons.command(6))
  const guns = new Flight(sim, 'trial')
  const trigger = guns.command(7)
  for (let i = 0; i < 54; i++) guns.tick()
  const rail = guns.rounds.find((r) => r.rail)
  assert.equal(!!rail, !!trigger)
  metrics[name] = {
    change: changes,
    daysToEarth: travel.days,
    deltaV: +(burn.ship.vx - initial).toFixed(2),
    hull: burn.ship.max,
    mass: stats.mass,
    power: stats.draw,
    alloy: bill.alloy,
    missiles: weapons.missiles.length,
    drones: weapons.drones.length,
    strikeCooldown: +weapons.timeouts[1].toFixed(3),
    flakCooldown: +weapons.timeouts[6].toFixed(3),
    cannonDamage: +stats.firepower.toFixed(3),
    railDamage: rail?.damage ?? 0,
  }
}
const mine = {}
for (const bay of ['mixed', 'drill']) {
  const state = readSave(readFileSync('examples/01-Luna.json', 'utf8'))
  const sim = trialState(state, null, { ...newFit(state), ...stock, bay })
  mine[bay] = act(sim, 'extract', [0, 0, 0]).amount
}
assert.equal(mine.drill - mine.mixed, 12)
assert.ok(metrics.torch.deltaV > metrics.vector.deltaV && metrics.vector.deltaV > metrics.stock.deltaV)
assert.ok(metrics.heavy.deltaV < metrics.stock.deltaV && metrics.heavy.hull > metrics.stock.hull)
assert.ok(
  metrics.vector.daysToEarth < metrics.stock.daysToEarth &&
    metrics.torch.daysToEarth > metrics.stock.daysToEarth,
)
assert.ok(metrics.ion.daysToEarth < metrics.vector.daysToEarth)
assert.equal(metrics.flak.flakCooldown * 2, metrics.stock.flakCooldown)
assert.ok(metrics.flak.missiles > metrics.stock.missiles && !metrics.flak.railDamage)
assert.ok(
  metrics.rotary.cannonDamage > metrics.stock.cannonDamage &&
    metrics.rail.railDamage > metrics.stock.railDamage,
)
assert.ok(
  metrics.swarm.drones > metrics.stock.drones &&
    metrics.swarm.strikeCooldown < metrics.stock.strikeCooldown,
)
assert.equal(metrics.prospect.drones, metrics.stock.drones - 1)
console.log(
  JSON.stringify(
    {
      build: createHash('sha256').update(readFileSync('dist/index.html')).digest('hex'),
      source: '07-Shipyard',
      engine:
        '60 ticks per second. Leviathan-L, no escort, same Neptune snapshot, no boost. Each row changes one mount. Flight velocity change after 30 ticks of steady X thrust. HUD cooldowns measured immediately after launch. Rail hits list damage per projectile after 54 ticks. Calendar transfers are regular Neptune to Earth routes.',
      metrics,
      mining: '01-Luna, three identical deposits [0, 0, 0], automated collection.',
      mine,
    },
    null,
    2,
  ),
)
