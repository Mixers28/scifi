// Deterministic isolated flight-physics exercise. Both ships use the real
// port geometry, and the same dispatch and fixed-step code as combat.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { Flight, STEP } from '../src/sol/flight.js'
import { act, readSave } from '../src/sol/campaign.js'
import { decks, exitPose } from '../src/sol/departure.js'
import { deckPlans } from '../src/sol/ships.js'
import { presets } from '../src/sol/airframe.js'
import { dispatch, ejectPilot, rescueTick, contact, lengthOf } from '../src/sol/lifeboat.js'

const stats = {
  scenarios: 0,
  recovered: 0,
  diverted: 0,
  largestGroup: 0,
  maxRange: 0,
  maxGrab: 0,
  maxReturn: 0,
  maxDockGap: 0,
}
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
const fixed = readSave(readFileSync('examples/wing/before.json', 'utf8'))
const custom = readSave(readFileSync('examples/pilots/assigned.json', 'utf8'))
for (const name of ['Icarus', 'Soteria']) {
  const fit = { ...deckPlans[0], name, wing: [{ ...presets[0], n: 16 }] }
  assert(act(custom, 'outfit', { id: null, fit }))
}
const motion = [
  { vx: 0, vy: 0, vz: 0, turn: 0 },
  { vx: 63, vy: 92, vz: -35, turn: 0.36 },
  { vx: 218, vy: -19, vz: 73, turn: -1.55 },
]
const bearings = Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4)
const positions = (unit, a, angle, gap, dz, speed) => {
  const c = Math.cos(angle),
    s = Math.sin(angle)
  Object.assign(unit, {
    x: a.x + gap * c,
    y: a.y + gap * s,
    z: a.z + dz,
    vx: speed * (0.6 * c - 0.8 * s),
    vy: speed * (0.6 * s + 0.8 * c),
    vz: dz * 0.15,
    angle,
    d: 7 + (unit.index % 6),
    hp: 0,
    airborne: true,
    sorties: 1,
  })
}

function run(seed, angle, range, height, burn, speed, group) {
  const g = new Flight(seed)
  stats.scenarios++
  for (const a of g.humans) Object.assign(a, burn)
  const lost = group ? g.air.units : [g.air.units[0]]
  const n = lost.length
  if (group) assert.equal(n, 32)
  stats.largestGroup = Math.max(stats.largestGroup, n)
  for (const [i, d] of lost.entries()) {
    positions(d, d.source, angle + (i * 2 * Math.PI) / n, range, height, speed)
    ejectPilot(g, d)
    assert.equal(d.pod.pilot, d.pilot)
    assert.equal(d.pod.vz, d.vz + 38)
  }
  assert.equal(dispatch(g), n)
  assert.equal(dispatch(g), 0)
  assert.equal(new Set(g.air.pods.map((p) => p.drone)).size, n)
  for (const p of g.air.pods) {
    assert(decks(p.home).some((b) => distance(exitPose(p.home, b, 0).point, p.drone) < 1e-6))
    stats.maxRange = Math.max(stats.maxRange, distance(p, p.drone))
  }
  const divert = height < 0 && speed > 0
  const blocked = g.air.pods[0].home
  let pending = new Set(g.air.pods)
  for (let i = 1; i <= 60 * 45 && pending.size; i++) {
    if (i === 5 && divert) blocked.disabled[4] = true
    g.elapsed += STEP
    for (const a of g.humans) {
      for (const k of ['x', 'y', 'z']) a[k] += a['v' + k] * STEP
      if (g.elapsed < 3.1) a.angle += burn.turn * STEP
    }
    rescueTick(g, STEP)
    for (const p of pending) {
      const r = p.drone
      if (!p.secured) continue
      if (!p.grab) {
        assert.equal(r.grip, 1)
        p.grab = g.elapsed
        stats.maxGrab = Math.max(stats.maxGrab, p.grab)
      } else assert(Math.abs(distance(r, p) - (p.d * contact) / lengthOf(p)) < 1e-6)
      if (p.phase !== 'aboard') continue
      if (divert) assert.notEqual(p.home, blocked)
      const gap = Math.min(...decks(p.home).map((b) => distance(exitPose(p.home, b, g.elapsed).point, r)))
      assert(gap < 5)
      stats.maxDockGap = Math.max(stats.maxDockGap, gap)
      stats.maxReturn = Math.max(stats.maxReturn, g.elapsed)
      stats.recovered++
      pending.delete(p)
    }
  }
  if (divert) stats.diverted++
  assert.equal(pending.size, 0, JSON.stringify({ angle, range, height, burn, speed, n }))
  assert.equal(g.events.filter((e) => e.type === 'rescued').length, n)
}
for (const angle of bearings)
  for (const burn of motion) {
    for (const range of [0, 80, 440, 1200, 1960])
      for (const height of [-290, 0, 290])
        for (const speed of [0, 330, 475]) run(fixed, angle, range, height, burn, speed, false)
    run(custom, angle, 820, -170, burn, 370, true)
  }
for (const key of Object.keys(stats)) stats[key] = +stats[key].toFixed(3)
console.log(JSON.stringify(stats, null, 2))
