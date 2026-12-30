// In an encounter's local inertial frame velocity and heading are independent.
// No drag. A rotation is a pair of opposed thruster burns with zero net force.
// Each input is an acceleration request. Only an actual main burn uses boost.
import { hazard } from './contact.js'
const { atan2, sin, cos, abs, min, max, hypot, sqrt, sign, PI } = Math
const limit = (n, bound) => max(-bound, min(n, bound))
const wrap = (n) => atan2(sin(n), cos(n))
export const relativeSpeed = (a, b) => hypot(a.vx - b.vx, a.vy - b.vy, a.vz - b.vz)
export function steeringRate(a, load) {
  // The shipyard already calculates a turn rating from the mounted inertia.
  return (a.stats.grid?.turn ?? sqrt(100 / a.stats.mass)) / sqrt(load)
}

// Accelerate up to rate limit and start counter-torque early enough to settle
// on target. The stick requests a rate, not an instantaneous change of heading.
function rotate(dt, authority, angle, old, face, stick, vertical = false) {
  const maxRate = 2.62 * authority
  const torque = 8.8 * authority * authority
  const error = face == null ? 0 : vertical ? face - angle : wrap(face - angle)
  const request =
    face == null
      ? stick * maxRate
      : sign(error) * min(maxRate, sqrt(1.7 * torque * abs(error)), abs(error) / dt)
  let next = old + limit(request - old, torque * dt)
  if (face != null && abs(next * dt - error) < 0.000001 && abs(next) < torque * dt) {
    next = 0
    angle += error
  }
  if (next) {
    angle += next * dt
    if (vertical) {
      if (abs(angle) > PI / 2) next = 0
      angle = limit(angle, PI / 2)
    } else angle = wrap(angle)
  }
  return [angle, next, limit((next - old) / (torque * dt), 1)]
}

function jetRatio(a) {
  return min(0.48, 0.235 + (a.stats.grid?.lateral || 0) * 0.075)
}

// Project a velocity change into the hull's forward, starboard and dorsal
// axes. The drive can add speed only along the nose. Linear RCS is weaker.
export function drive(a, dt, force, powered, turn, input, error, braking = false, level = false) {
  const flat = error ? hypot(error.x, error.y) : 0
  const face = flat > 0.00001 ? atan2(error.y, error.x) : null
  const pitch =
    braking && (flat > 0.00001 || abs(a.vz) > 0.00001)
      ? atan2(-a.vz, flat)
      : level || (error && !braking)
        ? 0
        : null
  ;[a.angle, a.omega, a.torque] = rotate(dt, turn, a.angle, a.omega || 0, face, input.spin || 0)
  ;[a.pitch, a.pitchRate, a.pitchJet] = rotate(
    dt,
    turn,
    a.pitch || 0,
    a.pitchRate || 0,
    pitch,
    input.pitch || 0,
    true,
  )
  const c = cos(a.angle),
    s = sin(a.angle),
    cp = cos(a.pitch),
    sp = sin(a.pitch)
  const available = force * (powered ? 2.6 : 1)
  const jets = force * jetRatio(a)
  let main = 0,
    lateral = 0,
    lift = 0,
    flip = false
  if (error) {
    const along = error.x * c + error.y * s
    const z = braking ? -a.vz : 0
    const forward = along * cp + z * sp,
      side = error.y * c - error.x * s,
      up = z * cp - along * sp
    const angle = flat + abs(z) < 1e-8 ? 0 : atan2(hypot(side, up), forward)
    const aligning = angle > (braking ? 0.105 : 0.34)
    // Drift through a flip. Once aligned, a proportional vernier correction
    // removes slip without adding a sideways kick, even in a steep dive.
    flip = braking && aligning
    if (!flip) {
      if (!aligning && forward > 0) {
        const rate = min(1 / dt, available / forward, jets / (hypot(side, up) || 1e-9))
        main = forward * rate
        lateral = side * rate
        lift = up * rate
      } else {
        main = max(-jets * 0.78, min(0, forward / dt))
        lateral = limit(side / dt, jets)
        lift = limit(up / dt, jets)
      }
    }
  } else {
    const throttle = input.throttle || 0
    main = throttle * (throttle > 0 ? available : jets * 0.78)
    lateral = jets * (input.slide || 0)
  }
  a.main = main
  a.lateral = lateral
  a.lift = lift
  a.ax = (main * cp - lift * sp) * c - lateral * s
  a.ay = (main * cp - lift * sp) * s + lateral * c
  a.az = main * sp + lift * cp
  a.vx += a.ax * dt
  a.vy += a.ay * dt
  a.vz += a.az * dt
  return flip
}

// Predict the actual flip and braking arc using the fixed-step control law,
// including counter-torque, a partially spent boost tank, and vertical slip.
// Integrate tidal drift in a copy of the moving reference. Terrain is checked separately.
export function stopPrediction(g) {
  const a = { ...g.ship }
  const well = g.orbit?.copy()
  const dt = 1 / 60,
    force = g.boostRate,
    rate = steeringRate(a, g.mass)
  let tank = g.steering.boost ? g.boost : 0,
    n = 0,
    delay = 0,
    distance = 0
  for (; n < 3600 && hypot(a.vx, a.vy, a.vz) > 0.0001; n++) {
    if (well) {
      well.kick(a, dt / 2)
      well.advance(dt)
    }
    const flip = drive(a, dt, force, tank > 0 && !a.disabled[2], rate, {}, { x: -a.vx, y: -a.vy }, true)
    if (flip) delay += dt
    if (a.main > force + 1e-6) tank -= 36 * dt
    distance += hypot(a.vx, a.vy, a.vz) * dt
    a.x += a.vx * dt
    a.y += a.vy * dt
    a.z += a.vz * dt
    if (well) {
      if (hypot(a.vx, a.vy, a.vz) < 0.0001) {
        n++
        break
      }
      well.kick(a, dt / 2)
    }
  }
  return { x: a.x, y: a.y, z: a.z, seconds: n * dt, delay, distance, complete: n < 3600 }
}
// A controlled approach deliberately points at its destination. Keep the
// relative speed visible while there is still room for a normal stop. Any
// other obstacle on the same path should still trigger an avoidance cue.
export function guidance(g) {
  const stop = stopPrediction(g)
  const ignore = g.dest?.target && stop.complete && stop.distance + 4 < g.clearance ? g.dest.target : null
  return {
    at: g.elapsed,
    stop,
    threat: hazard(g, 3, ignore),
    coast: g.orbit?.coast(g.ship),
    contactTrack: g.orbit && g.target ? g.orbit.coast(g.target) : null,
  }
}
