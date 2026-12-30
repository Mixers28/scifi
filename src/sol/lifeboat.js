// Capsules and SAR craft are independent of weapon drones. No fighter
// hull or ammunition is restored by picking up its pilot.
import { skim } from './contact.js'
import { decks, exitPose } from './departure.js'
import { callsign } from './pilots.js'
export const contact = 2.185
export const lengthOf = (v) => (v.rescue === 'pod' ? 2.5 : 3.85)
const axes = ['x', 'y', 'z']
const speed = (o) => Math.hypot(o.vx, o.vy, o.vz)
const range = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
const live = (a) => a.hp > 0 && !a.disabled[4] && decks(a).length > 0
const center = (p, d) => ({ x: p.x, y: p.y, z: p.z, vx: p.vx, vy: p.vy, vz: p.vz, d, age: 0 })
const drift = (p, dt) => {
  p.age += dt
  for (const k of axes) p[k] += p['v' + k] * dt
}
function match(v, target, dt, force) {
  const dv = axes.map((k) => target['v' + k] - v['v' + k])
  const f = Math.min(1, (force * dt) / (Math.hypot(...dv) || 1))
  for (const [i, k] of axes.entries()) v['v' + k] += dv[i] * f
}
// Aim off the limb before touching it. When the ray goes through the
// centre there is no preferred side, so choose a perpendicular explicitly.
function waypoint(v, goal, rocks, pad) {
  const gap = range(v, goal)
  if (!rocks?.length || gap < 10) return goal
  const ray = axes.map((k) => (goal[k] - v[k]) / gap)
  let best = gap,
    target = goal
  for (const b of rocks) {
    const projection = ray.reduce((n, c, i) => n + c * (b[axes[i]] - v[axes[i]]), 0)
    if (projection <= 0 || projection >= best) continue
    const normal = axes.map((k, i) => v[k] + projection * ray[i] - b[k])
    let d = Math.hypot(...normal)
    if (d >= b.r + pad || gap - projection < pad) continue
    if (d < 0.001) {
      const [x, y, z] = ray
      normal.splice(0, 3, ...(Math.abs(z) < 0.9 ? [-y, x, 0] : [0, -z, y]))
      d = Math.hypot(...normal)
    }
    best = projection
    target = { ...b }
    axes.forEach((k, i) => (target[k] += ((b.r + pad * 2.5) * normal[i]) / d))
  }
  return target
}
function rendezvous(v, goal, tow, dt, rocks) {
  const point = waypoint(v, goal, rocks, tow ? 16 : 10)
  const a = tow ? 277 : 510
  const gap = range(v, point)
  const close = Math.min(tow ? 245 : 385, Math.sqrt(1.48 * a * gap), 5.5 * gap)
  const desired = {}
  for (const k of axes) desired['v' + k] = point['v' + k] + ((point[k] - v[k]) * close) / (gap || 1)
  match(v, desired, dt, a)
  drift(v, dt)
  if (speed(v) > 1) {
    v.angle = Math.atan2(v.vy, v.vx)
    v.launchPitch = Math.atan2(v.vz, Math.hypot(v.vx, v.vy))
  }
  return range(v, goal) < 5 && Math.hypot(v.vx - goal.vx, v.vy - goal.vy, v.vz - goal.vz) < 64
}
export function ejectPilot(g, d) {
  if (g.test || !d.pilot || d.pod) return
  const p = {
    ...center(d, Math.max(4, d.d * 0.48)),
    pilot: d.pilot,
    name: callsign(d.pilot.id),
    rescue: 'pod',
    phase: 'signal',
    angle: d.angle,
    launchPitch: 0,
  }
  // The capsule leaves with the parent velocity plus the seat impulse.
  p.vz += 38
  d.pod = p
  g.air.pods.push(p)
  g.event('ejected', { pod: p, craft: d })
}
export const beacons = (g) => g.air?.pods.filter((p) => p.phase === 'signal') || []
export const hasRescuer = (g) => g.humans.some(live)
function nearest(g, p) {
  return g.humans.filter(live).sort((a, b) => range(a, p) - range(b, p))[0]
}
const port = (a, t, id) => {
  const bays = decks(a)
  return exitPose(a, bays[id % bays.length], t)
}
export function dispatch(g, id) {
  if (!g.air || g.test || g.resolved || g.phase !== 'active') return 0
  let sent = 0
  for (const p of beacons(g)) {
    if (id !== undefined && p.pilot.id !== id) continue
    const a = nearest(g, p)
    if (!a) continue
    const { point, dir } = port(a, g.elapsed, p.pilot.id)
    p.home = a
    const drone = (p.drone = {
      ...center(a, (p.d * 3.85) / 2.5),
      rescue: 'tender',
      grip: 0,
      ...point,
      angle: Math.atan2(dir.y, dir.x),
      launchPitch: Math.asin(dir.z),
    })
    for (const k of axes) drone['v' + k] += dir[k] * 80
    p.initial = range(drone, p)
    p.phase = 'outbound'
    sent++
    g.event('rescueLaunch', { pod: p })
  }
  return sent
}
// The fork tips reach the capsule before the two centers meet. Offset
// the intercept accordingly, then reverse under power with the pilot in tow.
function intercept(r, p, dt, rocks) {
  const gap = range(r, p)
  const offset = (p.d * contact) / lengthOf(p)
  const dest = { ...p }
  for (const k of axes) dest[k] += ((r[k] - p[k]) / (gap || 1)) * offset
  rendezvous(r, dest, false, dt, rocks)
  const x = p.x - r.x,
    y = p.y - r.y
  r.angle = Math.atan2(y, x)
  r.launchPitch = Math.atan2(p.z - r.z, Math.hypot(x, y))
  if (gap < offset + 14) {
    p.angle += Math.atan2(Math.sin(r.angle - p.angle), Math.cos(r.angle - p.angle)) * Math.min(1, dt * 8)
    p.launchPitch = r.launchPitch
  }
  const closing = Math.hypot(r.vx - p.vx, r.vy - p.vy, r.vz - p.vz)
  if (gap < offset + 1.4 && closing < 19) r.grip = Math.min(1, r.grip + dt * 4.5)
  return r.grip === 1
}
function tow(r, p, dt, previous) {
  const desired = Math.atan2(-r.vy, -r.vx) - previous.angle
  r.angle = previous.angle + Math.atan2(Math.sin(desired), Math.cos(desired)) * Math.min(1, dt * 8)
  const slope = Math.atan2(-r.vz, Math.hypot(r.vx, r.vy))
  r.launchPitch = previous.pitch + (slope - previous.pitch) * Math.min(1, dt * 8)
  const offset = (p.d * contact) / lengthOf(p)
  const flat = offset * Math.cos(r.launchPitch)
  p.x = r.x + flat * Math.cos(r.angle)
  p.y = r.y + flat * Math.sin(r.angle)
  p.z = r.z + offset * Math.sin(r.launchPitch)
  p.angle = r.angle
  p.launchPitch = r.launchPitch
  for (const k of axes) p['v' + k] = r['v' + k]
}
export function rescueTick(g, dt) {
  for (const p of g.air.pods) {
    if (p.phase === 'aboard') continue
    if (!p.secured) {
      // Separation thrusters arrest drift in the local orbital frame.
      if (p.age > 0.18) match(p, { vx: 0, vy: 0, vz: 0 }, dt, 258)
      drift(p, dt)
      if (g.rocks) skim(p, g.rocks, 1.25)
      p.angle += dt * 0.86
      p.launchPitch = 0.22 * Math.sin(p.age)
    }
    const r = p.drone
    if (!r) continue
    if (p.phase === 'outbound') {
      if (r.age < 0.2) drift(r, dt)
      else if (intercept(r, p, dt, g.rocks)) {
        p.secured = true
        p.phase = 'return'
        p.initial = range(r, p.home)
        g.event('secured', { pod: p })
      }
      if (g.rocks) skim(r, g.rocks, 1.94)
    } else {
      const previous = { angle: r.angle, pitch: r.launchPitch }
      if (!live(p.home)) p.home = nearest(g, p) || p.home
      const goal = live(p.home) ? { ...p.home, ...port(p.home, g.elapsed, p.pilot.id).point } : null
      if (goal && rendezvous(r, goal, true, dt, g.rocks)) {
        p.phase = 'aboard'
        g.event('rescued', { pod: p })
      } else if (!goal) {
        match(r, { vx: 0, vy: 0, vz: 0 }, dt, 240)
        drift(r, dt)
      }
      if (g.rocks && p.phase !== 'aboard') skim(r, g.rocks, 3.57)
      tow(r, p, dt, previous)
    }
  }
}
