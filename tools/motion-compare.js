// Identical inputs run against two checkouts. Only public simulation orders
// and body states that pre-date the new helm are used here.
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
const root = process.argv[2] || '.'
const source = (name) => import(pathToFileURL(resolve(root, 'src/sol/' + name + '.js')))
const { Flight, STEP, speed } = await source('flight')
const { newCampaign } = await source('campaign')
const round = (x) => Math.round(x * 10000) / 10000
const free = () => {
  const g = new Flight(newCampaign(), 'free')
  g.rocks = []
  return g
}
const g = free()
g.steering.x = 1
for (let i = 0; i < 45; i++) g.tick()
const velocity = g.ship.vx,
  at = g.ship.x
g.steering.x = 0
for (let i = 0; i < 60; i++) g.tick()
const drift = g.ship.x - at,
  dv = g.ship.vx - velocity
g.brake()
const start = g.ship.x
let flip = 0,
  full = 0,
  ticks = 0
for (; ticks < 360 && speed(g.ship) > 0.1; ticks++) {
  g.tick()
  if (Math.cos(g.ship.angle) > 0) flip = Math.max(flip, Math.hypot(g.ship.ax, g.ship.ay))
  else if (!full && -g.ship.ax > 0.7 * g.ship.stats.thrust) full = ticks + 1
}
const h = free()
h.steering.y = 1
h.steering.boost = true
h.tick()
const k = free()
k.steering.x = 1
for (let i = 0; i < 132; i++) k.tick()
const impact = (yaw) => {
  const f = free()
  const b = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 45 }
  f.rocks.push(b)
  Object.assign(f.ship, { x: -172, angle: yaw, vx: 90 })
  for (let i = 0; i < 150; i++) {
    f.tick()
    if (f.ship.vx < 89.999)
      return { gap: round(b.x - f.ship.x - b.r), ship: round(f.ship.vx), rock: round(b.vx) }
  }
  throw Error('No collision')
}
console.log(
  JSON.stringify(
    {
      dt: STEP,
      hull: g.ship.name,
      acceleration: g.ship.stats.thrust,
      coastSpeed: round(velocity),
      coastDistance: round(drift),
      coastDeltaV: round(dv),
      reverseWhilePointingForward: round(flip),
      secondsToMainBrake: round(full * STEP),
      secondsToStop: round(ticks * STEP),
      stopRun: round(g.ship.x - start),
      lateralFirstStep: round(h.ship.ay),
      boostCostTurning: round(100 - h.boost),
      speedAfter2p2s: round(k.ship.vx),
      bow: impact(0),
      beam: impact(Math.PI / 2),
    },
    null,
    2,
  ),
)
