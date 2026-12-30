import { byId, parent, systemFor, swingBodies } from './atlas.js'
import { localOrbits } from './ephemeris.js'
import { flightRoute } from './campaign.js'
import { activeStats } from './recovery.js'
import { steeringRate } from './helm.js'
import { gravityField, length, slip, mu, radius, circle, DAY, propagate, impact } from './gravity.js'

import {
  plus,
  times,
  cross,
  dot,
  mag,
  unit3,
  vel,
  pose,
  axis,
  vectorAngle,
  direction,
  slew,
  swivel,
  deg,
} from './orbitAxes.js'
const { hypot, cos, sin, atan2, sqrt, max, min, abs, PI, round } = Math
const norm = (p) => hypot(p.vx, p.vy, p.vz)
// A flight from the local parking ring to a moving moon, relay or the
// inbound ring. A solar transfer hands off to the local tug at a high gate
// outside the planet's moon system. The station is comoving with its planet.
function terminal(field, id, at, other, toward, backward = false, offset = 0) {
  const { root, body } = field
  if (root === 'sun') {
    const base = parent(id)
    const pos = body(base, at)
    const speed = backward ? -1 : 1
    const corridor = plus(plus(toward, pos, -1), vel(pos), -speed * toward.span)
    const local = swivel(unit3(corridor), field.orbits[base].plane.normal, offset)
    const r = max(30000, 130 * radius(base))
    return (t) => {
      const b = body(base, t)
      return pose(plus(b, local, r), vel(b))
    }
  }
  if (id === root) {
    const b = body(other, at)
    const { u, v } = field.orbits[other].plane
    const r = max(2 * radius(root), 0.36 * mag(b))
    const w = sqrt(mu(root) / r ** 3) * Math.sign(field.orbits[other].w)
    const theta = atan2(dot(b, v), dot(b, u)) + (backward ? 0.42 : -0.44) * Math.sign(w) + offset
    return (t) => circle(theta + w * (t - at), r, w, field.orbits[other].plane)
  }
  if (id === 'l1') return (t) => body(id, t)
  const o = field.orbits[id]
  // The moon port stays on the near side, turning with the moon.
  const r = o.r - max(2 * radius(id), 0.046 * o.r)
  return (t) => circle(o.phase + o.w * t, r, o.w, o.plane)
}

function frames(field, start, end, n, cluster = false) {
  const out = []
  for (let i = 0; i <= n; i++) {
    const u = i / n
    const s = cluster ? u * (0.09 + 0.91 * u) : 0.5 - 0.5 * cos(PI * u)
    out.push(field.frame(start + (end - start) * s))
  }
  return out
}
const delta = (to, from, t) => [
  (to.x - from.x) / t,
  (to.y - from.y) / t,
  (to.z - from.z) / t,
  to.vx - from.vx,
  to.vy - from.vy,
  to.vz - from.vz,
]

// Solve the six-dimensional position/velocity correction with pivoting.
function correct(columns, residual) {
  const count = residual.length
  const rows = residual.map((r, i) => [...columns.map((c) => c[i]), r])
  for (let i = 0; i < count; i++) {
    for (let k = i + 1; k < count; k++)
      if (abs(rows[k][i]) > abs(rows[i][i])) [rows[i], rows[k]] = [rows[k], rows[i]]
    const pivot = rows[i][i]
    if (abs(pivot) < 1e-12) return null
    for (let j = i; j <= count; j++) rows[i][j] /= pivot
    for (let k = 0; k < count; k++) {
      if (k === i) continue
      const scale = rows[k][i]
      for (let j = i; j <= count; j++) rows[k][j] -= rows[i][j] * scale
    }
  }
  return rows.map((r) => r[count])
}

// Two finite burns with an unpowered turn in between. Start with the
// zero-gravity boundary solution, then shoot in the actual moving field.
// No state or velocity is snapped to the predicted destination.
function legSolution(field, start, end, p, q, n, turn) {
  const nodes = frames(field, start, end, n)
  // Conjunctions and low passes can require a different coast duration.
  // Always verify the solution by flying from the departure state.
  for (const fraction of [0.45, 0.33, 0.27, 0.34, 0.23, 0.14, 0.39, 0.28, 0.25]) {
    const cut = round(n * fraction),
      fire = n - cut
    // A rotation takes minutes even on a cruise lasting several months.
    // Reserve integration steps across that short interval. The solve and
    // subsequent player flight use exactly the same ignition and turn times.
    const flip = fire - round(n * 0.04)
    const slew = min(135 / turn, 0.73 * (nodes[fire].t - nodes[cut].t))
    const cue = nodes[fire].t - slew
    for (let i = cut + 1; i < fire; i++) {
      const t =
        i <= flip
          ? nodes[cut].t + ((cue - nodes[cut].t) * (i - cut)) / (flip - cut)
          : cue + (slew * (i - flip)) / (fire - flip)
      nodes[i] = field.frame(t)
    }
    for (const both of [true, false]) {
      const solution = shoot(nodes, start, end, p, q, n, cut, fire, flip, both)
      if (!solution) continue
      const { track, collision } = flightPass(field, nodes, p)
      const last = track.at(-1)
      if (collision || !(length(q, last) < 0.1 && slip(q, last) < 0.00005)) continue
      // Close solar passes can be extremely sensitive to the timestep.
      // Compare a second integration before accepting this burn pair.
      if (field.root === 'sun' && !resolved(field, nodes, p, q)) break
      return solution
    }
  }
  return null
}
function resolved(field, nodes, p, q) {
  let a = p
  for (let i = 0; i < nodes.length - 1; i++) {
    const f = nodes[i],
      next = nodes[i + 1]
    const m = field.frame((f.t + next.t) / 2)
    const half = propagate(a, f, m, f.ax, f.ay, f.az)
    const end = propagate(half, m, next, f.ax, f.ay, f.az)
    if (impact(a, half, f, m) >= 0 || impact(half, end, m, next) >= 0) return false
    a = end
  }
  return length(a, q) < max(0.5, 0.000005 * length(p, q)) && slip(a, q) < 0.005
}
function shoot(nodes, start, end, p, q, n, cut, fire, flip, both, guess) {
  const total = end - start,
    first = nodes[cut].t - start,
    last = end - nodes[fire].t
  const t1 = total - first / 2,
    t2 = last / 2
  const u = (q.x - p.x - total * p.vx - t2 * (q.vx - p.vx)) / (t1 - t2)
  const v = (q.y - p.y - total * p.vy - t2 * (q.vy - p.vy)) / (t1 - t2)
  const w = (q.z - p.z - total * p.vz - t2 * (q.vz - p.vz)) / (t1 - t2)
  let burns = guess || [u, v, w, q.vx - p.vx - u, q.vy - p.vy - v, q.vz - p.vz - w]
  // Shoot from both stations toward a common midpoint. This avoids high
  // sensitivity when only the far end of a leg is deep in a gravity well.
  const step = (burns, keep = false) => {
    let a = p,
      b = q
    const x1 = burns[0] / first,
      y1 = burns[1] / first,
      z1 = burns[2] / first,
      x2 = burns[3] / last,
      y2 = burns[4] / last,
      z2 = burns[5] / last
    for (let j = 0; j < n; j++) {
      const i = both && j >= n / 2 ? n - 1 - j + n / 2 : j
      const ax = i < cut ? x1 : i < fire ? 0 : x2,
        ay = i < cut ? y1 : i < fire ? 0 : y2,
        az = i < cut ? z1 : i < fire ? 0 : z2
      if (keep) {
        nodes[i].ax = ax
        nodes[i].ay = ay
        nodes[i].az = az
      }
      if (both && i >= n / 2) b = propagate(b, nodes[i + 1], nodes[i], ax, ay, az)
      else a = propagate(a, nodes[i], nodes[i + 1], ax, ay, az)
    }
    return both
      ? {
          x: q.x + (a.x - b.x),
          y: q.y + (a.y - b.y),
          z: q.z + (a.z - b.z),
          vx: q.vx + (a.vx - b.vx),
          vy: q.vy + (a.vy - b.vy),
          vz: q.vz + (a.vz - b.vz),
        }
      : a
  }
  let aim = step(burns)
  for (let i = 0; i < 15; i++) {
    const r = delta(q, aim, total)
    const err = hypot(...r)
    if (err < 5e-12 || (length(q, aim) < 0.000002 && slip(q, aim) < 1e-10)) break
    const cols = burns.map((speed, k) => {
      const h = 1e-6 * max(1, abs(speed))
      const guess = burns.slice()
      guess[k] += h
      const dif = delta(step(guess), aim, total)
      return dif.map((x) => x / h)
    })
    const steer = correct(cols, r)
    if (!steer) return null
    let best = err
    for (let d = 1; d > 0.015; d /= 2) {
      const trial = burns.map((x, j) => x + steer[j] * d)
      const candidate = step(trial)
      const residue = hypot(...delta(q, candidate, total))
      if (residue < best) {
        aim = candidate
        burns = trial
        break
      }
      if (d <= 0.016) return null
    }
  }
  if (!(length(q, aim) < 0.002 && slip(q, aim) < 1e-7)) return null
  if (both) {
    // A backwards numerical leg can differ slightly when flown forwards.
    // Refine with the actual departure and a single forward integration.
    return shoot(nodes, start, end, p, q, n, cut, fire, flip, false, burns)
  }
  step(burns, true)
  return { nodes, cut, fire, flip }
}

// At periapsis set the velocity perpendicular to the radius. Integrate
// both ways in time without thrust to find the flyby's boundary states.
// The outgoing speed and deflection emerge only from gravitational forces.
function swing(field, id, t, total, alt, side, n, bank) {
  const moon = field.body(id, t),
    r = radius(id) + alt
  // A slight tangential lead keeps the outbound turn clear of Luna
  // when returning to the L1 relay on a slow carrier.
  const normal = field.orbits[id].plane.normal
  const along = swivel(unit3(vel(moon)), normal, id === 'luna' ? 0.24 : 0)
  const vinf = 1.13 * sqrt(mu(id) / radius(id))
  const v = sqrt(vinf ** 2 + (2 * mu(id)) / r)
  // Rotate the periapsis radius around the relative velocity. This banks
  // the whole flyby, keeping tangency and the requested surface clearance.
  const dir = Math.sign(field.orbits[id].w)
  const path = times(cross(along, normal), dir)
  const peri = plus(times(along, -side * cos(bank * deg)), normal, sin(bank * deg))
  const mid = pose(plus(moon, peri, r), plus(vel(moon), path, v))
  // Keep the unpowered sampling window inside the local Hill sphere.
  // In particular, Jupiter dominates a long coast on either side of Io.
  const hill = field.orbits[id].r * Math.cbrt(mu(id) / (3 * mu(field.root)))
  const half = min(
    0.43 * min(t, total - t),
    max(0.013 * total, (12 * r) / vinf),
    min(56 * r, 0.65 * hill) / vinf,
  )
  const drift = (d) => {
    const nodes = frames(field, t, t + d * half, n, true)
    let a = mid
    for (let j = 0; j < n; j++) a = propagate(a, nodes[j], nodes[j + 1])
    return { a, nodes }
  }
  const before = drift(-1),
    after = drift(1)
  const nodes = before.nodes.reverse().slice(0, -1).concat(after.nodes)
  for (const f of nodes) {
    f.ax = 0
    f.ay = 0
    f.az = 0
  }
  return { start: nodes[0].t, end: nodes.at(-1).t, incoming: before.a, outgoing: after.a, nodes }
}

export function flightPass(field, nodes, initial) {
  const track = [initial]
  let a = initial,
    dv = 0,
    peak = 0,
    collision = null
  for (let j = 0; j < nodes.length - 1; j++) {
    const f = nodes[j],
      b = nodes[j + 1]
    const q = propagate(a, f, b, f.ax, f.ay, f.az)
    const hit = impact(a, q, f, b)
    if (hit >= 0 && !collision) collision = field.sources[hit]
    const thrust = hypot(f.ax, f.ay, f.az)
    peak = max(peak, thrust)
    dv += thrust * (b.t - f.t)
    track.push(q)
    a = q
  }
  return { track, collision, dv, peak }
}
const thrust = (f) => unit3({ x: f.ax, y: f.ay, z: f.az })
export const turnAngle = (a, b) => atan2(sin(b - a), cos(b - a))
function assemble(seed, leg, initial, startLeg, coast, alignment) {
  let nodes = leg.nodes
  let pass
  if (startLeg) {
    const entry = startLeg.nodes.length - 1,
      exit = entry + coast.nodes.length - 1
    pass = { entry, exit, near: (entry + exit) / 2 }
    nodes = startLeg.nodes.slice(0, -1).concat(coast.nodes.slice(0, -1), leg.nodes)
  }
  if (alignment) nodes = alignment.slice(0, -1).concat(nodes)
  const { goal, field } = seed
  const sim = flightPass(field, nodes, initial)
  const p = sim.track.at(-1)
  if (sim.collision || !(length(goal, p) < 0.25 && slip(goal, p) < 0.0002)) return null
  if (pass) {
    const a = sim.track[pass.entry],
      b = sim.track[pass.exit]
    const near = sim.track[pass.near]
    const closest = length(near, field.body(seed.via, nodes[pass.near].t)) - radius(seed.via)
    if (abs(closest - seed.alt) > max(0.1, seed.alt * 0.0001)) return null
    pass.gain = norm(b) - norm(a)
    pass.inSpeed = norm(a)
    pass.outSpeed = norm(b)
  }
  const offset = pass?.exit || (alignment ? alignment.length - 1 : 0)
  const cut = leg.cut + offset,
    fire = leg.fire + offset
  const yaw = vectorAngle(thrust(nodes[cut - 1]), thrust(nodes[fire]))
  const flip = leg.flip + offset
  // Align in all coasts, including the outbound leg of an assist. The final
  // flip gets a separate cue before its ignition rather than firing mid-turn.
  let bow = seed.bow ?? thrust(nodes[0])
  for (let i = 0; i < nodes.length; ) {
    const f = nodes[i]
    if (f.ax || f.ay || f.az) {
      bow = thrust(f)
      Object.assign(f, direction(bow))
      i++
      continue
    }
    let j = i + 1
    while (j < nodes.length && !nodes[j].ax && !nodes[j].ay && !nodes[j].az) j++
    const aim = j < nodes.length ? thrust(nodes[j]) : bow
    const first = j === fire ? flip : j === startLeg?.fire ? startLeg.flip : i
    for (let k = i; k < j; k++) {
      const progress =
        j === nodes.length ? 0 : max(0, (nodes[k].t - nodes[first].t) / (nodes[j].t - nodes[first].t))
      Object.assign(nodes[k], direction(slew(bow, aim, 0.5 - 0.5 * cos(progress * PI))))
    }
    i = j
  }
  return { ...seed, ...sim, initial, nodes, cut, flip, fire, yaw, pass }
}
export const orbitPace = (s, id, fast = false, wait = 0, via = null) => {
  const q = flightRoute({ ...s, day: s.day + wait }, id, via)
  return { days: fast ? q.quick : q.days, cost: fast ? q.cost : 0, available: !fast || q.quick < q.days }
}
export function plotOrbit(
  s,
  to,
  { via = null, altitude = 0.35, side = 1, bank = 0, fast = false, wait = 0, resolution = 400 } = {},
) {
  const from = s.here,
    root = systemFor(from, to)
  if (
    !Number.isFinite(bank) ||
    abs(bank) > 75 ||
    !Number.isFinite(wait) ||
    !Number.isInteger(wait) ||
    wait < 0 ||
    wait > 60 ||
    (side !== 1 && side !== -1) ||
    !(altitude > 0.02 && altitude <= 6) ||
    !(resolution >= 100 && resolution <= 3200 && resolution % 2 === 0)
  )
    return null
  if (
    from === to ||
    !Object.hasOwn(byId, from) ||
    !Object.hasOwn(byId, to) ||
    (via && !swingBodies(from, to).includes(via))
  )
    return null
  const flight = orbitPace(s, to, fast, wait, via)
  if (!flight.available) return null
  // If the first approach is obstructed, use a different port on the
  // high ring, or stage a little earlier for a local interception.
  for (const offset of [0, 1.35, -0.3, 0.65, -0.7]) {
    const plan = attempt(s, to, via, altitude, side, fast, wait, resolution, root, flight, offset, bank)
    if (plan) return plan
  }
  return null
}

function attempt(s, to, via, altitude, side, fast, wait, resolution, root, flight, offset, bank) {
  const from = s.here
  const stats = activeStats(s)
  const turn = steeringRate({ stats }, 1)
  const local = root !== 'sun'
  // The integer campaign quote includes getting out to the departure gate.
  // End at the exact epoch shown on the strategic chart.
  const satellite = from === root ? to : from
  const cycle = local ? abs(localOrbits[satellite][1]) * DAY : 0
  const fraction = via === 'europa' ? 0.54 : via === 'io' ? 0.16 : via ? 0.11 : 0.053
  const total = local
    ? min(
        flight.days * DAY,
        cycle * fraction * (1 + 0.65 * offset) * max(0.65, min(1.6, stats.transit)) * (fast ? 0.74 : 1),
      )
    : flight.days * DAY
  const endDay = s.day + flight.days + wait
  const field = gravityField(root, endDay - total / DAY)
  const alt = via ? radius(via) * altitude : 0
  const seed = {
    from,
    to,
    hull: s.hull,
    via,
    alt,
    side,
    bank,
    fast,
    wait,
    field,
    turn,
    flight,
    endDay,
    total,
  }
  // Point the interplanetary gates into the approach corridor. Aim at
  // the destination's future position, not the planet's current bearing.
  const here = field.body(local ? from : parent(from), 0)
  const there = field.body(local ? to : parent(to), total)
  let coast
  if (via) {
    const m = field.body(via, total / 2)
    const ratio = length(here, m) / (length(here, m) + length(there, m))
    const t = total * (local ? 0.51 : max(0.3, min(0.7, ratio)))
    coast = swing(field, via, t, total, alt, side, round(0.6 * resolution), bank)
  }
  const next = { ...(coast?.incoming || there), span: coast?.start || total }
  const last = { ...(coast?.outgoing || here), span: total - (coast?.end || 0) }
  const initial = terminal(field, from, 0, via || to, next, false, local ? 0 : offset)(0)
  const target = terminal(field, to, total, from, last, true, local ? 0 : offset)
  const goal = target(total)
  const startLeg = via && legSolution(field, 0, coast.start, initial, coast.incoming, resolution, turn)
  if (via && !startLeg) return null
  let outgoing = initial
  if (coast) {
    // Aim the final leg from the measured end of the unpowered pass,
    // including any integration error from the inbound shooting solve.
    const flown = flightPass(field, startLeg.nodes.slice(0, -1).concat(coast.nodes), initial)
    if (flown.collision) return null
    outgoing = flown.track.at(-1)
  }
  const leg = legSolution(field, coast?.end || 0, total, outgoing, goal, resolution, turn)
  if (!leg) return null
  const plan = assemble({ ...seed, target, goal }, leg, initial, startLeg, coast)
  if (plan) plan.limit = max(plan.peak * 2.4, (0.00015 * stats.thrust) / 132)
  return plan
}

// After a manual burn solve again from the measured position and velocity.
// Reserve the first part of the remaining flight for realigning the hull.
export function correction(plan, i, p, angle, pitch = 0) {
  const { nodes, field, total, goal } = plan
  const start = nodes[i].t,
    left = total - start
  if (left < total * 0.035) return null
  const align = frames(field, start, start + left * min(0.15, 0.045 / plan.turn), 24)
  for (const f of align) {
    f.ax = 0
    f.ay = 0
    f.az = 0
  }
  const a = flightPass(field, align, p)
  if (a.collision) return null
  const leg = legSolution(field, align.at(-1).t, total, a.track.at(-1), goal, 400, plan.turn)
  if (!leg) return null
  const updated = assemble({ ...plan, via: null, bow: axis(angle, pitch) }, leg, p, null, null, align)
  return updated && updated.peak <= plan.limit ? updated : null
}
