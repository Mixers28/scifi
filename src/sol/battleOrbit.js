import { slot } from './formation.js'
import { gravity, propagate, radius } from './gravity.js'
import { plus, times } from './orbitAxes.js'
import { patrol, combatFrame, toLocal, toWorld, toInertial } from './encounterFrame.js'

const { max, min, hypot } = Math
// The camera volume is small next to a planet. Subtract the *acceleration*
// of its translating origin, not the velocity of each craft on each tick.
// Otherwise two coasting ships fall to the same side of the screen.
function sample(frame, offset, at = frame.field.frame(frame.t), ref = frame.ref) {
  const center = gravity(ref, at)
  const scale = (frame.seconds * frame.seconds) / frame.km
  function tide(p) {
    const world = plus(ref, toWorld(frame, { x: p.x - offset, y: p.y, z: p.z }), frame.km)
    const g = gravity(world, at)
    return times(toLocal(frame, { x: g.ax - center.ax, y: g.ay - center.ay, z: g.az - center.az }), scale)
  }
  return { at, ref, tide }
}

export function battleSpace(s, entry) {
  const system = entry ? null : patrol(s.here, s.day)
  if (!entry && !system) return null
  const f = entry ? { ...entry.frame } : combatFrame(system.target, system.field, 0, system.frequency)
  const offset = entry ? (entry.position.x < 0 ? 266 : -266) : 0
  return createSpace(f, offset, entry)
}
function createSpace(f, offset, entry, current = sample(f, offset)) {
  let predictions = []
  const startTime = f.t
  const space = {
    frame: f,
    offset,
    entry,
    get elapsed() {
      return f.t - startTime
    },
    body(id) {
      const p = times(toLocal(f, plus(f.field.body(id, f.t), f.ref, -1)), 1 / f.km)
      p.x += offset
      return { ...p, radius: radius(id) / f.km }
    },
    copy() {
      return createSpace({ ...f }, offset, entry, current)
    },
    absolute(p) {
      return toInertial(f, { ...p, x: p.x - offset })
    },
    tide(p) {
      return current.tide(p)
    },
    // Drift the origin using the same physical clock and integrator as the approach.
    advance(dt) {
      const t = f.t + dt * f.seconds
      // The brake predictor and live flight normally use the same tick.
      // Share future ephemerides, never mutable ships or a simulation clock.
      if (current.next?.at.t !== t) {
        const at = f.field.frame(t)
        current.next = sample(f, offset, at, propagate(current.ref, current.at, at))
      }
      current = current.next
      f.ref = current.ref
      f.t = t
      predictions.length = 0
    },
    // A free-flight trace computed in inertial space, then brought back to
    // the local chart. Includes the motion of the reference itself.
    coast(p, duration = 8, n = 24) {
      const line = [p]
      let origin = f.ref,
        ship = space.absolute(p),
        a = current.at
      for (let i = 1; i <= n; i++) {
        const time = f.t + (f.seconds * duration * i) / n
        const saved = predictions[i]
        const b = saved?.at.t === time && saved.from === a ? saved.at : f.field.frame(time)
        if (b !== saved?.at) predictions[i] = { from: a, at: b, origin: propagate(origin, a, b) }
        origin = predictions[i].origin
        ship = propagate(ship, a, b)
        const pt = times(toLocal(f, plus(ship, origin, -1)), 1 / f.km)
        pt.x += offset
        line.push(pt)
        a = b
      }
      return line
    },
    kick(p, dt) {
      const a = current.tide(p)
      p.vx += dt * a.x
      p.vy += dt * a.y
      p.vz += dt * a.z
    },
    // An unlit closing ship in the aft cone stays untracked until the
    // next sensor sweep. Boost, proximity and incoming hits reveal it.
    alert: 0,
    sense(g, dt) {
      if (!space.alert) return
      const p = g.ship
      const seen = g.enemies.some((b) => {
        const dx = p.x - b.x
        const r = hypot(dx, p.y - b.y, p.z - b.z)
        return b.hp < b.max || r < 155 || dx > -r * 0.31
      })
      space.alert = seen || p.main > g.boostRate ? 0 : max(0, space.alert - dt)
    },
    halfStep(g, dt) {
      const kick = (p) => space.kick(p, dt / 2)
      for (const a of g.craft) if (a.hp > 0 && !a.captured) kick(a)
      for (const group of [g.rocks, g.debris, g.rounds, g.flak, g.swarm, g.drones])
        for (const p of group) if (!p.wait && !p.formation && p.phase !== 'dock') kick(p)
      if (g.air)
        for (const p of g.air.pods)
          if (p.phase !== 'aboard') {
            if (!p.secured) kick(p)
            if (p.drone) kick(p.drone)
          }
    },
  }
  return space
}

export function deployment(g, entry) {
  const space = battleSpace(g.state, entry)
  if (!space) return
  g.orbit = space
  if (!entry) return
  const { position: p, attitude } = entry
  const stem = space.offset
  const rear = p.x < 0
  Object.assign(g.ship, p, { x: stem + p.x, angle: attitude.facing, pitch: attitude.pitch })
  g.altitude = p.z
  g.altHold = false
  if (g.wing)
    Object.assign(g.wing, p, {
      x: g.ship.x + (rear ? -64 : 64),
      y: p.y + 156,
      z: 0.63 * p.z,
      angle: attitude.facing,
      pitch: attitude.pitch,
    })
  // All combatants share the moving orbit. The lead ship is exactly on the
  // propagated reference. The rest fly in formation, spread around it.
  for (const [i, b] of g.enemies.entries()) {
    const { x, y, z } = slot(i, rear)
    Object.assign(b, { x: stem + x, y, z, vx: 0, vy: 0, vz: 0, angle: 0 })
  }
  // Discard only rocks that would spawn embedded in the formation.
  g.rocks = g.rocks.filter((o) =>
    g.craft.every((a) => hypot(a.x - o.x, a.y - o.y, a.z - o.z) > o.r + a.d * 0.68 + 24),
  )
  if (rear && entry.cover > 0) space.alert = min(5.8, (entry.cover / space.frame.seconds) * 0.24)
}
