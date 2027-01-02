// Enemy and carrier start in separate, freely falling orbits. Shoot backwards
// from a chosen crossing to construct a staging state. Re-fly it forwards
// under the same field at runtime. No teleport to a waypoint or the target.
import { mu, propagate, impact, length, slip } from './gravity.js'
import {
  plus,
  times,
  mag,
  unit3,
  vel,
  axis,
  cross,
  deg,
  direction,
  mixAxes,
  slew,
  vectorAngle,
} from './orbitAxes.js'
import { patrol, combatFrame, toInertial, toTactical, toLocal, masked } from './encounterFrame.js'
import { flightPass } from './intercept.js'
import { OrbitRun, coastTrack } from './orbitRun.js'
import { activeStats, interceptBlocker } from './recovery.js'
import { availableSalvage, encounter } from './campaign.js'
import { steeringRate } from './helm.js'

const { sin, cos, PI, max, min, abs, sqrt } = Math
const flip = 400,
  fire = 440,
  last = 536
export const interceptSites = [
  'earth',
  'luna',
  'mercury',
  'venus',
  'mars',
  'bennu',
  'vesta',
  'ceres',
  'psyche',
  'jupiter',
  'io',
  'europa',
  'saturn',
  'titan',
  'uranus',
  'miranda',
  'neptune',
  'triton',
  'pluto',
]
const timespan = (t0, t1, k) => t0 + (t1 - t0) * k
function clock(field, total, slew, burn) {
  const start = total - burn - slew
  return Array.from({ length: last + 1 }, (_, i) =>
    field.frame(
      i <= flip
        ? (start * i) / flip
        : i <= fire
          ? timespan(start, total - burn, (i - flip) / (fire - flip))
          : timespan(total - burn, total, (i - fire) / (last - fire)),
    ),
  )
}
function inbound(nodes, goal, delta, burn) {
  const a = times(delta, 1 / burn)
  let p = goal
  const track = [goal]
  for (let i = last - 1; i >= 0; i--) {
    const f = nodes[i]
    f.ax = i >= fire ? a.x : 0
    f.ay = i >= fire ? a.y : 0
    f.az = i >= fire ? a.z : 0
    p = propagate(p, nodes[i + 1], f, f.ax, f.ay, f.az)
    track.push(p)
  }
  return { initial: p, track: track.reverse(), a }
}

// A moving fleet can be engaged over a volume. Docking still requires
// matching the port itself. Limit the admissible error in tactical units
// so a near miss cannot turn into a spawn outside the playable sector.
function inReach(p, q) {
  const { frame, goal } = p
  return (
    length(q, goal) < 25 * frame.km &&
    slip(q, goal) * frame.seconds < 45 * frame.km &&
    abs(toTactical(frame, q).z) < 180
  )
}
function cutoffWindow(plan) {
  const options = []
  let cutoff = last
  for (let i = last - 1; i >= plan.fire; i--) {
    const free = coastTrack(plan, i, plan.track[i])
    const end = free.track.at(-1)
    if (free.hit || !inReach(plan, end)) break
    options[i] = end
    cutoff = i
  }
  return { cutoff, options }
}
export function fleetCourse(s, { side = 1, angle = 38, altitude = 0.18, stern = true } = {}) {
  if (
    ![-1, 0, 1].includes(side) ||
    !Number.isFinite(angle) ||
    angle < 10 ||
    angle > 65 ||
    !Number.isFinite(altitude) ||
    altitude < 0.065 ||
    altitude > 0.32 ||
    typeof stern !== 'boolean'
  )
    return null
  const system = patrol(s.here, s.day)
  if (!system) return null
  const { field, r, R, frequency: w, target } = system
  const turn = steeringRate({ stats: activeStats(s) }, 1)
  const total = (stern ? 1.72 : 0.64) / w,
    burn = 0.21 / w
  const nodes = clock(field, total, min(0.25 / w, 135 / turn), burn)
  const enemy = [target]
  for (let i = 1; i <= last; i++) {
    const q = propagate(enemy[i - 1], nodes[i - 1], nodes[i])
    if (impact(enemy[i - 1], q, nodes[i - 1], nodes[i]) >= 0) return null
    enemy.push(q)
  }
  const fleet = enemy[last]
  const frame = combatFrame(fleet, field, total, w)
  const sinI = sin(angle * deg)
  const dest = {
    x: stern ? -575 : 575,
    y: -32,
    z: side * (64 + 128 * sinI),
    vx: stern ? 35 : -55,
    vy: 4,
    vz: -side * (6 + 16 * sinI),
  }
  const goal = toInertial(frame, dest)
  const radial = unit3(goal),
    tangent = unit3(cross(frame.z, radial)),
    normal = cross(radial, tangent)
  const prograde = mixAxes(tangent, normal, side * angle * deg)
  const len = mag(goal),
    m = mu(field.root)
  // Estimate the pre-braking conic using its two apses. During a finite
  // burn the path diverges from that conic, so correct the periapsis from
  // measured height in the full field, including the orbiting moons.
  let rp = R * (stern ? 1 + altitude : 1.4),
    ra = R * 2.28,
    pass
  const desired = rp
  for (let k = 0; k < 12; k++) {
    const vt = sqrt((2 * m * rp * ra) / (rp + ra)) / len
    const vr = sqrt(max(0, m * (2 / len - 2 / (rp + ra)) - vt * vt))
    const approach = plus(times(radial, vr), prograde, -vt)
    pass = inbound(nodes, goal, plus(vel(goal), approach, -1), burn)
    if (!stern) break
    const low = Math.min(...pass.track.map(mag))
    if (abs(low - desired) < R * 0.00001) break
    rp = max(R * 0.7, min(0.995 * len, rp + (desired - low) * 0.94))
  }
  const { initial, a } = pass
  const sim = flightPass(field, nodes, initial)
  if (sim.collision || length(sim.track[last], goal) > 0.001 || slip(sim.track[last], goal) > 0.00001)
    return null
  const bow = unit3(vel(sim.track[flip])),
    brake = unit3(a)
  let near = 0,
    shadow = 0,
    reveal = 0,
    hidden = []
  for (let i = 0; i <= last; i++) {
    const q = sim.track[i]
    if (mag(q) < mag(sim.track[near])) near = i
    hidden[i] = masked(q, enemy[i], R)
    if (i > 0 && hidden[i - 1]) {
      shadow += nodes[i].t - nodes[i - 1].t
      if (!hidden[i]) reveal = i
    }
    const f =
      i <= flip
        ? unit3(vel(q))
        : i >= fire
          ? brake
          : slew(bow, brake, 0.5 - 0.5 * cos((PI * (i - flip)) / (fire - flip)))
    Object.assign(nodes[i], direction(f))
  }
  const yaw = vectorAngle(bow, brake)
  const plan = {
    ...sim,
    field,
    initial,
    nodes,
    flip,
    fire,
    turn,
    goal,
    total,
    yaw,
    frame,
    angle,
    side,
    stern,
    enemy,
    hidden,
    shadow,
    reveal,
    near,
    limit: sim.peak * 1.2,
    bank: side * angle,
    R,
    alt: mag(sim.track[near]) - R,
    from: s.here,
    day: s.day,
    hull: s.hull,
    bend: vectorAngle(vel(initial), vel(sim.track[fire])),
    entry: toTactical(frame, sim.track[last]),
  }
  return Object.assign(plan, cutoffWindow(plan))
}

export class FleetRun extends OrbitRun {
  reset() {
    super.reset()
    this.cover = 0
    this.clearedAt = null
  }
  get objective() {
    return this.plan.enemy[this.i]
  }
  get cutoff() {
    return !this.manual && this.plan.options[this.i]
  }
  cut() {
    const inWindow = this.cutoff
    super.cut()
    if (inWindow && this.status === 'paused') this.pause()
  }
  // On tiny worlds a one-kilometre port tolerance can span the entire
  // encounter. Also enforce a sub-unit match in the tactical frame.
  get matched() {
    if (this.manual) return inReach(this.plan, this.p)
    const f = this.plan.frame
    return super.matched && this.distance < f.km && this.mismatch * f.seconds < f.km
  }
  get hidden() {
    return masked(this.p, this.objective, this.plan.R)
  }
  tick(stick) {
    if (!this.active) return
    const t = this.time,
      inShadow = this.hidden
    super.tick(stick)
    if (inShadow) {
      this.cover += this.time - t
      if (!this.hidden) this.clearedAt = this.time
    }
  }
  // The normal replanner targets a port, not a hostile orbit.
  replot() {
    return false
  }
  land() {
    return null
  }
  transfer(s) {
    const p = this.plan
    if (
      this.settled ||
      this.status !== 'arrived' ||
      !this.matched ||
      s.day !== p.day ||
      s.here !== p.from ||
      s.hull !== p.hull ||
      (!this.practice && (!encounter(s) || availableSalvage(s, s.here) || interceptBlocker(s) != null)) ||
      this.hidden
    )
      return null
    const position = toTactical(p.frame, this.p)
    const attitude = direction(toLocal(p.frame, axis(this.facing, this.pitch)))
    this.settled = true
    return {
      frame: p.frame,
      position,
      attitude,
      practice: this.practice,
      cover: this.cover,
      manual: this.manual,
      seen: this.clearedAt === null ? this.time : this.time - this.clearedAt,
      world: this.p,
      enemy: this.objective,
      bend: p.bend,
      day: p.day,
      site: p.from,
      bank: p.bank,
    }
  }
}
