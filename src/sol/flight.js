// Deterministic local space simulation. All quantities are game units.
// World x/y lie on the orbital plane. Positive z points up from the plane.
// Both the overhead display and the 3D camera steer this same simulation.
import { deployment } from './battleOrbit.js'
import { clearance, collide, contact, extent, skim } from './contact.js'
import { drive, steeringRate, relativeSpeed } from './helm.js'
import { crew } from './pilots.js'
import { AirOps, canLaunch } from './airOps.js'
import { fleet } from '../fleet.js'
import { mountFor, mountOrigin } from './balance.js'
import { manifest, stageCraft, departing, formUp } from './departure.js'
import {
  systems,
  commission,
  vessel,
  aim,
  location,
  exposed,
  breach,
  salvage,
  mend,
  patches,
  casualties,
} from './damage.js'
import { disabledHull } from './integrity.js'
import { byId } from './atlas.js'
import { has, encounter, yieldFor } from './campaign.js'
import { groups } from './formation.js'
export const STEP = 1 / 60
export const bounds = { w: 1330, h: 690, d: 468 }
export const altitudeStep = 60,
  ceiling = 180
const { sin, cos, hypot, sqrt, max, min, abs, atan2, PI } = Math
const TAU = 2 * PI
export const clamp = (n, lo, hi) => max(lo, min(hi, n))
export const speed = (a) => hypot(a.vx, a.vy, a.vz || 0)
export const dist = (a, b) => hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0))
const planar = (a, b) => hypot(a.x - b.x, a.y - b.y)
const bearing = (a, b) => atan2(b.y - a.y, b.x - a.x)
const delta = (a, b) => atan2(sin(b - a), cos(b - a))
export { systems }
export const statusNames = ['Salvo', 'Strike', 'Repair', 'Jammer', 'Recon', 'Lance', 'Flak', 'Railgun']
export function orderReadout(g, i, queued = false) {
  const reason = g.orderBlock(i)
  const lost = reason === 'lost'
  let label = 'Ready'
  if (lost) label = 'Lost'
  else if (queued) label = 'Queued'
  else if (i === 1 && g.air?.carriers.includes(g.ship)) {
    const list = g.air.for(g.ship)
    if (!reason) label = list.filter(canLaunch).length + ' ready'
    else if (list.some((d) => d.airborne)) label = 'Away'
    else if (list.some((d) => d.phase === 'queued')) label = 'Queued'
    else if (list.some((d) => d.phase === 'service' && !d.reserve)) label = 'Service'
    else if (list.some((d) => d.phase === 'grounded')) label = 'Grounded'
    else label = list.some((d) => d.hp) ? 'Reserve' : 'Lost'
  } else if ((i === 4 && g.marked > 0) || (i === 3 && g.jammed > 0)) label = 'Active'
  else if (reason === 'cooldown') label = g.cooldownSeconds(i) + 's'
  else if (reason === 'full') label = 'Full'
  else if (reason === 'hot') label = 'Hot'
  return { label, lost, waiting: !!reason }
}
export const orderIcons = ['missile', 'strike', 'repair', 'jam', 'recon', 'beam', 'flak', 'rail']
const enemyDesigns = {
  dart: { name: 'Interceptor', hp: 242, r: 19, d: 54, gun: 22, delay: 0.95, range: 255, boost: 58 },
  skiff: {
    name: 'Missile boat',
    hp: 340,
    r: 25,
    d: 70,
    gun: 22,
    delay: 1.55,
    range: 440,
    boost: 42,
    launcher: 7.6,
  },
  frigate: {
    name: 'Frigate',
    hp: 810,
    r: 34,
    d: 103,
    gun: 27,
    delay: 1.22,
    range: 497,
    boost: 36,
    beam: 14,
    power: 295,
    pd: 3.85,
  },
  cruiser: {
    name: 'Cruiser',
    hp: 1420,
    r: 45,
    d: 142,
    gun: 29,
    delay: 0.84,
    range: 545,
    boost: 29,
    launcher: 8.3,
    beam: 13,
    power: 345,
    pd: 3,
  },
  archon: {
    name: 'Dreadnought',
    hp: 2230,
    r: 57,
    d: 188,
    gun: 29,
    delay: 0.7,
    range: 550,
    boost: 23,
    launcher: 7,
    beam: 10.4,
    power: 455,
    pd: 2.4,
  },
}
const setPos = (x, y, z = 0) => ({ x, y, z, vx: 0, vy: 0, vz: 0, ax: 0, ay: 0, az: 0 })
const position = (a) => ({ x: a.x, y: a.y, z: a.z })
export const ahead = (a, dir, d) => ({ x: a.x + dir.x * d, y: a.y + dir.y * d, z: (a.z || 0) + dir.z * d })
export function unit(x, y, z = 0) {
  const len = hypot(x, y, z)
  return len > 1e-6 ? { x: x / len, y: y / len, z: z / len } : { x: 1, y: 0, z: 0 }
}
export const towards = (a, b) => unit(b.x - a.x, b.y - a.y, (b.z || 0) - (a.z || 0))
const live = (a) => !!a && a.hp > 0 && !a.captured

// Earliest positive time to intercept a coasting target. An unsolvable
// interception falls back to the current bearing.
export function lead(a, b, v) {
  const px = b.x - a.x,
    py = b.y - a.y,
    pz = (b.z || 0) - (a.z || 0)
  const vx = b.vx - (a.vx || 0),
    vy = b.vy - (a.vy || 0),
    vz = (b.vz || 0) - (a.vz || 0)
  const C = px * px + py * py + pz * pz,
    B = px * vx + py * vy + pz * vz,
    A = vx * vx + vy * vy + vz * vz - v * v
  const D = B * B - A * C
  const d = D >= 0 ? sqrt(D) - B : 0
  const t = d > 1e-6 ? min(4, C / d) : 0
  return unit(px + vx * t, py + vy * t, pz + vz * t)
}
// Distance to first contact along a normalized ray, including altitude.
export function rayHit(a, dir, b, r = b.r) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    dz = (b.z || 0) - (a.z || 0)
  const f = dx * dir.x + dy * dir.y + dz * dir.z,
    h = r * r - (dx * dx + dy * dy + dz * dz - f * f)
  if (h < 0 || f + sqrt(h) < 0) return Infinity
  return max(0, f - sqrt(h))
}
function accelerate(a, x, y, thrust, dt) {
  const h = hypot(x - a.vx, y - a.vy)
  const dv = max(0, min(h, thrust * dt))
  const f = h > 0.00001 ? dv / h : 0
  a.ax = ((x - a.vx) * f) / dt
  a.ay = ((y - a.vy) * f) / dt
  a.vx += a.ax * dt
  a.vy += a.ay * dt
}
// Independent vertical thruster packs can trim altitude during a main burn.
function trim(a, target, force, dt) {
  const dz = target - a.z
  const requested = Math.sign(dz) * min(166, sqrt(abs(dz) * 1.76 * force), abs(dz) * 4.5)
  a.az = clamp((requested - a.vz) / dt, -force, force)
  a.vz += a.az * dt
}
function forward(a, dt) {
  a.x += a.vx * dt
  a.y += a.vy * dt
  a.z += a.vz * dt
}
function limit(a) {
  // The navigation computer arrests motion normal to the sector boundary.
  for (const [axis, len] of [
    ['x', bounds.w],
    ['y', bounds.h],
    ['z', bounds.d],
  ]) {
    const l = len / 2 - a.r
    if (abs(a[axis]) > l) {
      a[axis] = clamp(a[axis], -l, l)
      if (a[axis] * a['v' + axis] > 0) a['v' + axis] = 0
    }
  }
}
function rock(id, x, y, r, design = 0, quality = -1) {
  const z = [0, 24, -33, 58, -62, 21, 74, -84][id] || 0
  return { id, ...setPos(x, y, z), r, design, quality, progress: 0, taken: false }
}
function friendly(s, id, escort, trial) {
  const base = vessel(s, id, escort, trial)
  const stats = base.stats
  return {
    ...base,
    id: escort ? 'escort' : 'flag',
    ...setPos(escort ? -490 : -415, escort ? 162 : 0, escort ? -36 : 0),
    since: 20,
    angle: 0,
    gunTimer: 0.35,
    supportTimer: 3.5,
    pdTimer: 0,
    r: (escort ? 29 : 38) * (stats.grid?.rating || 1),
    d: (escort ? 100 : 133) * (stats.grid?.rating || 1),
    stance: 'guard',
  }
}
function alien(kind, i, grade) {
  const spec = enemyDesigns[kind]
  const [x, y] = [
    [414, 0],
    [298, -183],
    [465, 191],
    [200, 118],
    [502, -228],
    [326, 249],
    [212, -51],
  ][i]
  const hp = Math.round(spec.hp * (1.26 + 0.041 * (grade - 1)))
  return {
    id: i + 1,
    ...setPos(x, y, [0, 64, -39, -92, -52, 93, 112][i]),
    ...spec,
    kind,
    hp,
    max: hp,
    angle: PI,
    vx: -31,
    vy: i % 2 ? 7 : -7,
    gunTimer: 1.4 + (i % 3) * 0.59,
    launchTimer: 2.8 + i * 1.16,
    beamTimer: 6.8 + 1.93 * i,
    pdTimer: 1,
    armor: !!spec.beam,
    charge: 0,
    aim: unit(-1, 0),
    captured: false,
  }
}
export class Flight {
  constructor(s, mode = 'fight', orbital = false) {
    this.site = byId[s.here]
    this.mode = mode
    this.test = mode === 'trial'
    this.combat = mode === 'fight' || this.test || mode === 'ambush'
    this.mine = mode === 'extract'
    this.wreck = mode === 'salvage'
    this.info = this.test
      ? { grade: 3, type: 'trial', title: 'Weapons trial' }
      : mode === 'ambush'
        ? { grade: 1, type: 'exercise', title: 'Fleet intercept' }
        : this.combat
          ? encounter(s)
          : null
    this.grade = this.info?.grade || 1
    this.phase = 'active'
    this.elapsed = 0
    this.heat = 0
    this.jammed = 0
    this.marked = 0
    this.boost = 100
    this.hot = false
    this.mass = 1
    this.ship = friendly(s, s.hull, false, this.test)
    this.wing =
      s.escort !== null && this.combat && !disabledHull(s, s.escort)
        ? friendly(s, s.escort, true, this.test)
        : null
    const spec = this.ship.stats
    this.tech = {
      twin: spec.twin,
      beam: spec.lance,
      coil: spec.rail,
      rounds: has(s, 'coil'),
      fab: has(s, 'fab'),
      sink: has(s, 'sink'),
    }
    this.humans = [this.ship, ...(this.wing ? [this.wing] : [])]
    this.enemies = this.combat ? groups[this.grade].map((k, i) => alien(k, i, this.grade)) : []
    this.target = this.enemies[0] || null
    this.part = 0
    this.craft = this.humans.concat(this.enemies)
    this.state = s
    for (const a of this.enemies) commission(s, a)
    this.debris = []
    this.prizes = {}
    this.swarm = []
    this.flak = []
    this.rail = null
    this.recoil = 0
    this.flip = false
    this.missiles = []
    this.rounds = []
    this.drones = []
    if (this.combat && this.humans.some((a) => a.fit?.wing?.length))
      this.air = new AirOps(
        this.humans,
        this.test ? undefined : s.airDamage,
        this.test ? undefined : crew(s),
      )
    this.events = []
    this.rocks = []
    this.jobs = []
    this.collected = []
    this.cargo = 0
    this.job = null
    this.dest = null
    this.altitude = 0
    this.altHold = true
    this.direct = false
    this.steering = { x: 0, y: 0, brake: false, boost: false }
    this.damage = 0
    this.impacts = 0
    this.intercepts = 0
    this.kills = 0
    this.boarded = 0
    this.cds = Array(8).fill(0)
    this.resetCycles()
    this.form = 0
    this.event('entry')
    if (this.mine || this.wreck || mode === 'free') {
      this.ship.x = -469
      if (this.wreck) {
        this.rocks = [
          rock(1, -159, -136, 72, 2),
          rock(2, 106, 181, 86, 1),
          rock(3, 478, 54, 102, 0),
          rock(4, -408, 255, 55, 2),
          rock(5, 523, -260, 52, 1),
        ]
        this.jobs = [{ ...rock(6, 250, -99, 55, 3, 2), derelict: true }]
      } else {
        const side = (s.mined[s.here] || 0) % 2 === 0 ? 1 : -1
        this.rocks = [
          rock(1, -249, 132 * side, 70, 2, 1),
          rock(2, -61, -152 * side, 99, 1, 2),
          rock(3, 163, 162 * side, 78, 3, 2),
          rock(4, 365, -128 * side, 68, 0, 1),
          rock(5, 531, 81 * side, 85, 1, 2),
          rock(6, -467, -225 * side, 54, 0, 0),
          rock(7, -96, 251 * side, 43, 3, 0),
        ]
        if (this.mine) this.jobs = [...this.rocks]
      }
      this.job = this.jobs[0] || null
    } else if (this.grade === 1) {
      this.rocks = [rock(1, -108, -226, 49, 1), rock(2, 18, 221, 61, 2)]
    } else {
      const side = this.grade % 2 === 0 ? 1 : -1
      this.rocks = [rock(1, -79, -135 * side, 62, 2), rock(2, 28, 192 * side, 80, 3)]
      if (this.grade >= 3) this.rocks.push(rock(3, -406, -222, 51, 1), rock(4, 98, -269 * side, 38, 0))
      if (this.grade >= 5) this.rocks.push(rock(5, 525, 16, 40, 1))
    }
    if (orbital && this.combat && !this.test) deployment(this, orbital === true ? null : orbital)
  }
  resetCycles() {
    const s = this.state,
      spec = this.ship.stats
    const reload = spec.reload
    const cycle = fleet[this.ship.index].cycle
    this.timeouts = [
      7.6,
      (cycle + 2.7) * reload,
      (cycle + 8) * reload,
      (cycle + 5) *
        reload *
        ((!spec.grid && this.ship.fit?.bay === 'hospital') || spec.grid?.assisted ? 0.65 : 1),
      (cycle + 6) * reload,
      has(s, 'sink') ? 6 : 10,
      spec.flak ? 3.3 : 6.6,
      has(s, 'sink') ? 4 : 6.2,
    ]
  }
  event(type, fields = {}) {
    this.events.push({ type, ...fields })
  }
  drain() {
    return this.events.splice(0)
  }
  get alive() {
    return this.enemies.filter(live)
  }
  get boostRate() {
    return this.ship.stats.thrust / this.mass
  }
  get range() {
    return this.wreck ? 67 : 104
  }
  get threshold() {
    return this.wreck ? 26 : 44
  }
  get obstruction() {
    if (!live(this.target)) return null
    const dir = towards(this.ship, this.target),
      limit = dist(this.ship, this.target) - this.target.r
    return this.rocks.find((o) => rayHit(this.ship, dir, o) < limit) || null
  }
  get clearance() {
    return this.job ? clearance(this.ship, this.job, this.elapsed) : Infinity
  }
  get status() {
    const b = this.job
    if (!b) return ''
    if (this.clearance > this.range) return 'Approach'
    if (relativeSpeed(this.ship, b) > this.threshold) return 'Brake'
    return this.mine ? 'Mining' : 'Docking'
  }
  aimPoint() {
    return this.dest?.target || this.dest
  }
  order(x, y) {
    if (this.phase !== 'active') return
    this.steering.brake = false
    this.altHold = true
    this.dest = { x: clamp(x, -610, 610), y: clamp(y, -293, 293), z: this.altitude }
    this.event('select')
  }
  level(direction) {
    if (this.phase !== 'active') return
    this.altHold = true
    const level = direction ? altitudeStep * (Math.round(this.altitude / altitudeStep) + direction) : 0
    this.altitude = clamp(level, -ceiling, ceiling)
    if (this.dest?.target) this.dest = null
    else if (this.dest && !this.dest.brake) this.dest.z = this.altitude
    this.event('select')
  }
  brake() {
    this.altitude = clamp(this.ship.z, -ceiling, ceiling)
    this.dest = { brake: true, ...position(this.ship) }
    this.event('select')
  }
  approach(job = this.job) {
    if (!job || job.taken) return
    this.job = job
    this.altHold = true
    this.altitude = job.z
    this.dest = { target: job, stop: this.range * 0.43 }
    this.event('select')
  }
  lock(b) {
    if (live(b) && this.enemies.includes(b)) {
      this.target = b
      if (b.disabled[this.part]) this.part = 0
      this.event('select')
    }
  }
  cycle() {
    if (this.combat) {
      const choices = this.alive
      this.lock(choices[(choices.indexOf(this.target) + 1) % choices.length])
    } else {
      const choices = this.jobs.filter((a) => !a.taken)
      if (choices.length) this.approach(choices[(choices.indexOf(this.job) + 1) % choices.length])
    }
  }
  subsystem() {
    do this.part = (this.part + 1) % systems.length
    while (this.part && this.target?.disabled[this.part])
    this.event('select')
  }
  get lost() {
    return this.humans.reduce((n, a) => n + (a.hp > 0 ? casualties(a).length : a.sections.length), 0)
  }
  offline(i) {
    return (
      this.ship.disabled[i >= 1 && i <= 4 ? 4 : 1] ||
      (i === 7 && !this.tech.coil) ||
      (i === 5 && !this.tech.beam)
    )
  }
  cooldownSeconds(i) {
    return Math.ceil(this.cds[i] / this.ship.bus)
  }
  orderBlock(i) {
    if (this.offline(i)) return 'lost'
    if (this.cds[i] > 0) return 'cooldown'
    if (i === 1 && this.air?.carriers.includes(this.ship) && !this.air.for(this.ship).some(canLaunch))
      return 'wing'
    if (i === 2 && !this.humans.some((a) => live(a) && (a.hp < a.max || patches(a).length))) return 'full'
    if (i === 7 && (this.hot || this.heat > 74)) return 'hot'
    if (i === 5 && (this.hot || this.heat > 100 - this.ship.stats.lanceHeat)) return 'hot'
    return null
  }
  command(i) {
    if (!this.combat || this.phase !== 'active' || i < 0 || i > 7 || !live(this.target)) return false
    const reason = this.orderBlock(i)
    if (reason) {
      if (reason === 'full' || reason === 'hot') this.event(reason)
      return false
    }
    const a = this.ship,
      b = this.target
    if (i === 1 && this.air?.carriers.includes(a)) return this.air.order(this, 'launch', this.air.for(a))
    if (i === 6) this.flakCurtain()
    if (i === 7) {
      this.rail = { target: b, time: 0.89, part: this.part, shots: this.tech.twin ? 2 : 1 }
      this.heat += 26
      this.event('spool')
    }
    if (i === 5) {
      this.heat += a.stats.lanceHeat
      this.ray(a, towards(a, aim(b, this.part, this.elapsed)), a.stats.lanceDamage, true)
    }
    if (i === 0) this.salvo(a, b, a.stats.flak ? 6 : 4)
    if (i === 3) {
      this.jammed = a.index === 1 ? 5 : 3.55
      for (const e of this.alive)
        if (e.charge > 0) {
          this.event('blocked', { at: position(e) })
          e.charge = 0
          e.beamTimer = e.beam
        }
      for (const m of this.missiles) if (!m.human) this.destroyMissile(m)
      for (const d of this.swarm) this.dropDrone(d)
    }
    if (i === 4) this.marked = 8
    if (i >= 1 && i <= 4) {
      const n = i === 1 ? a.stats.fighters : 2
      this.launchWing(a, i, n)
    }
    this.cds[i] = this.timeouts[i]
    this.event('launch', { n: i })
    return true
  }
  launchWing(a, i, n) {
    if (a.disabled[4]) return
    for (const [j, bay] of manifest(a, i, n).entries()) {
      const craft = {
        ...setPos(0, 0),
        kind: i,
        index: j,
        fire: 0.45 + j * 0.24,
        age: 0,
        target: this.target,
        life: [0, 8, 7, this.jammed, 8][i],
        repair: a.stats.repair,
      }
      stageCraft(this.drones, craft, a, bay, this.elapsed, n)
      this.drones.push(craft)
    }
  }
  cut() {
    this.dest = null
    this.boosting = this.flip = false
    this.altHold = false
    this.altitude = clamp(this.ship.z, -ceiling, ceiling)
    this.event('select')
  }
  // Assisted navigation uses the same drive and torque limits as the stick.
  // Match the rock or wreck's velocity, not the origin of the sector.
  course(a, dt, f, turn) {
    const q = this.aimPoint()
    const left = this.dest.target
      ? min(planar(a, q), max(0, this.clearance - this.dest.stop))
      : planar(a, q)
    const radius = extent(a)
    const vx = q.vx || 0,
      vy = q.vy || 0
    const slip = hypot(a.vx - vx, a.vy - vy)
    if (this.dest.target) this.altitude = q.z
    if (left < 0.65 && slip < 0.03 && (!this.dest.safe || !this.outside)) {
      this.dest = null
      return { x: vx - a.vx, y: vy - a.vy }
    }
    let angle = bearing(a, q)
    // Solve d = v*turnTime + v^2/(2*a). A turn has a real time cost,
    // especially on a broad, loaded frame. Leave room for a correcting burn.
    const t = 0.82 / turn
    const cap = sqrt((t * f) ** 2 + 1.56 * f * left) - t * f
    let want = min(240, cap, left * 2.2)
    let hit = Infinity,
      avoid
    for (const b of this.rocks) {
      if (b === q) continue
      const d = rayHit(a, towards(a, q), b, b.r + radius + 10)
      if (d < hit && d < left - 0.3 && dist(q, b) > b.r + a.r) {
        avoid = b
        hit = d
      }
    }
    if (avoid) {
      const side = delta(angle, bearing(a, avoid))
      const twist = Math.asin(min(0.998, (avoid.r + radius + 13) / max(1, planar(a, avoid))))
      if (abs(side) < twist && abs(side) < PI / 2) {
        angle += side + (side >= 0 ? -1 : 1) * (twist + 0.14)
        want = min(want, 102, sqrt(f * max(24, hit)))
      }
    }
    return { x: cos(angle) * want + vx - a.vx, y: sin(angle) * want + vy - a.vy }
  }
  // A sector is a mission area, not a wall. Recover under our own power
  // after an overrun. Full translation and rotation continue during the turn.
  get outside() {
    const a = this.ship
    return abs(a.x) > bounds.w / 2 || abs(a.y) > bounds.h / 2 || abs(a.z) > bounds.d / 2
  }
  get framing() {
    const a = this.ship
    return max(1, (abs(a.x) + a.d * 0.58) / (bounds.w / 2), (abs(a.y) + a.d * 0.58) / (bounds.h / 2))
  }
  pilot(dt) {
    const a = this.ship
    if (this.outside && !this.dest?.target && !this.dest?.safe) {
      if (!this.altHold) this.altitude = clamp(a.z, -152, 152)
      this.altHold = true
      this.dest = { safe: true, x: clamp(a.x, -473, 473), y: clamp(a.y, -191, 191), z: this.altitude }
    }
    const k = this.dest?.safe ? {} : this.steering
    a.inertial = this.direct || !this.altHold || abs(a.pitch || 0) > 0.001
    if (k.pitch) this.altHold = false
    const manual = k.x || k.y || k.throttle || k.slide || k.spin || k.pitch
    if (manual) this.dest = null
    const braking = k.brake || this.dest?.brake
    const turn = steeringRate(a, this.mass)
    const f = this.boostRate
    const powered = k.boost && this.boost > 0 && !a.disabled[2]
    let request
    if (braking) {
      request = { x: -a.vx, y: -a.vy }
      this.altHold = false
    } else if (k.x || k.y) {
      const norm = (f * dt * (powered ? 2.6 : 1)) / hypot(k.x, k.y)
      request = { x: k.x * norm, y: k.y * norm }
    } else if (this.dest) request = this.course(a, dt, f, turn)
    this.recoil = max(0, this.recoil - dt)
    this.flip = drive(a, dt, f, powered, turn, k, request, braking, this.altHold)
    this.boosting = a.main > f + 1e-6
    if (this.boosting) this.boost = max(0, this.boost - 36 * dt)
    else if (!k.boost) this.boost = min(100, this.boost + 7.5 * dt)
    if (braking) {
      if (speed(a) < 0.0001) this.dest = null
    } else if (this.altHold) {
      // An altitude order re-levels the hull. Combine the independent
      // height controller with any drive thrust during the transition.
      const prior = a.az
      trim(a, this.altitude, f * (this.boosting ? 2.6 : 1) * 1.16, dt)
      a.lift += a.az
      a.az += prior
    }
    if (
      !manual &&
      !this.dest &&
      !this.direct &&
      !braking &&
      this.combat &&
      live(this.target) &&
      speed(a) < 1 &&
      !a.omega
    )
      this.turn(a, bearing(a, this.target), dt)
    forward(a, dt)
    if (!this.altHold) this.altitude = clamp(a.z, -ceiling, ceiling)
  }

  turn(a, b, dt) {
    if (a !== this.ship && a.omega) {
      a.angle += a.omega * dt
      a.omega -= clamp(a.omega, -3 * dt, 3 * dt)
    }
    const v = a.human ? 2.45 * (a.stats?.grid?.turn || 1) : 0.97
    a.angle += clamp(delta(a.angle, b), -v * dt, v * dt)
  }
  work(dt) {
    if (!this.job || this.job.taken) return
    const a = this.ship,
      b = this.job
    if (relativeSpeed(a, b) > this.threshold || this.clearance > this.range) return
    b.progress += dt / (this.mine ? (this.ship.stats.mining ? 1.08 : 1.72) : 2.7)
    if (b.progress < 1) return
    b.progress = 1
    b.taken = true
    if (this.mine) b.r *= 0.81
    const amount = this.mine
      ? (this.site.rich == null ? 0 : yieldFor(this.site.id, b.quality)) + this.ship.stats.mining
      : 0
    this.cargo += amount
    this.collected.push(b.quality)
    this.mass = 1 + this.cargo / 84
    this.event('extract', { at: position(b), amount })
    if (this.collected.length === (this.mine ? 3 : 1)) {
      this.finish('victory')
      return
    }
    const available = this.jobs.filter((o) => !o.taken)
    this.job = available.sort((x, y) => dist(a, x) - x.quality * 180 - (dist(a, y) - y.quality * 180))[0]
    this.dest = null
  }

  // In formation the escort maneuvers independently, firing at the assigned
  // contact. A wide flank provides another line of sight around cover.
  assist(dt) {
    const b = this.wing
    if (!live(b)) return
    const a = this.ship
    const orient = a.y > 64 ? -1 : 1
    let x = a.x - 56,
      y = a.y + orient * 134
    if (this.form === 1) {
      const u = bearing(a, this.target)
      x = a.x + cos(u) * 149
      y = a.y + sin(u) * 149
    } else if (this.form === 2) {
      x = a.x + (this.target.x > a.x ? 1 : -1) * 166
      y = a.y + orient * 232
    }
    x = clamp(x, -591, 591)
    y = clamp(y, -259, 259)
    accelerate(
      b,
      clamp((x - b.x) * 1.24 + a.vx * 0.6, -200, 200),
      clamp((y - b.y) * 1.24 + a.vy * 0.6, -200, 200),
      127 * b.stats.flight,
      dt,
    )
    trim(b, clamp(a.z + (this.form === 2 ? 98 : -46), -170, 170), 138 * b.stats.flight, dt)
    this.turn(b, bearing(b, this.target), dt)
    forward(b, dt)
    limit(b)
  }
  fire(a, b, human, gun = null) {
    if (a.disabled?.[1]) return
    const guns = human && a.stats?.grid?.guns
    if (guns && !gun) {
      for (const c of guns) this.fire(a, b, human, c)
      return
    }
    const origin = gun ? mountOrigin(a, gun, this.elapsed) : human ? a : aim(a, 1, this.elapsed)
    // A subsystem order trades raw hull damage for permanent loss of an ability.
    const v = human ? (this.tech.rounds ? 611 : 510) : a.kind === 'dart' ? 301 : 338
    const dir =
      !human && a.disabled[3]
        ? towards(origin, b)
        : lead(origin, human ? aim(b, this.part, this.elapsed) : b, v)
    const angle = atan2(dir.y, dir.x)
    const dmg = human ? (a.stats.firepower * (a.escort ? 0.57 : 1)) / (guns?.length || 1) : a.gun * 0.87
    const shot = {
      ...ahead(origin, dir, gun ? (0.39 * a.d) / a.stats.grid.span.length : human ? a.r * 0.82 : 0),
      vx: dir.x * v + a.vx,
      vy: dir.y * v + a.vy,
      vz: dir.z * v + a.vz,
      human,
      angle: atan2(dir.y * v + a.vy, dir.x * v + a.vx),
      damage: dmg,
      part: human ? this.part : 0,
      goal: b,
      ttl: 3.85,
    }
    this.rounds.push(shot)
    this.event('gun', { at: position(shot), angle, human })
  }
  salvo(a, b, n) {
    if (a.disabled[1] || (!a.human && a.disabled[3])) return
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1
      const angle = bearing(a, b) + side * (0.57 + i * 0.132)
      const origin = mountFor(a, a.stats?.grid?.guns, null, this.elapsed, i)
      this.missiles.push({
        ...setPos(origin.x, origin.y, origin.z),
        angle,
        pitch: side * 0.25,
        from: a,
        human: a.human === true,
        damage: a.human ? 42 : 53,
        part: a.human ? this.part : 0,
        goal: b,
        life: 8,
        r: 5,
        wait: i * 0.14,
        mount: i,
        velocity: 115,
        side,
      })
    }
  }
  destroyMissile(m) {
    if (m.life <= 0) return
    this.event('burst', { at: position(m), small: true })
    m.life = 0
  }
  defense(a, dt) {
    if (a.disabled[1]) return
    a.pdTimer -= dt * a.bus
    if (a.pdTimer > 0 || (!a.human && (!a.pd || a.disabled[3] || this.jammed > 0))) return
    let closest = null,
      l = a.human ? 165 : 127
    for (const m of this.missiles) {
      if (m.wait > 0 || m.life <= 0 || m.human === !!a.human) continue
      const d = dist(m, a)
      if (d < l) {
        l = d
        closest = m
      }
    }
    if (!closest) return
    const banks = a.stats?.grid?.guns
    const flak = banks?.filter((c) => c.k === 'bastion')
    this.event('intercept', {
      at: position(mountFor(a, flak?.length ? flak : banks, closest, this.elapsed)),
      to: position(closest),
      human: !!a.human,
    })
    if (a.human) this.intercepts++
    this.destroyMissile(closest)
    a.pdTimer = a.human ? (a.index === 1 ? 1.47 : 2.06) * (a.stats.flak ? 0.5 : 1) : a.pd
  }
  turrets(dt) {
    const cooling = this.ship.stats.cooling
    this.heat = max(0, this.heat - cooling * dt)
    if (this.hot && this.heat < 14) this.hot = false
    for (const a of this.humans) {
      if (!live(a)) continue
      a.since += dt
      if (a.since >= 4) a.shield = min(a.maxShield, a.shield + dt * 13)
      this.defense(a, dt)
      // The commander gets the first shot. Explicit orders (salvos, rail,
      // fighters) still work during the sensor gap.
      if (this.orbit?.alert) continue
      if (a.escort && a.fit && live(this.target)) {
        a.supportTimer -= dt * a.bus
        if (a.supportTimer <= 0) {
          const grid = a.stats.grid
          const hasBay = (k) =>
            !a.disabled[4] && (grid ? grid.bays.some((c) => c.k === k) : a.fit.bay === k)
          if (!this.air?.carriers.includes(a) && (hasBay('strike') || hasBay('hive')))
            this.launchWing(a, 1, 2)
          if (hasBay('hospital') && this.humans.some((h) => live(h) && h.hp < h.max))
            this.launchWing(a, 2, 1)
          if (a.stats.flak) this.salvo(a, this.target, 2)
          if (a.stats.rail && (grid ? grid.rails.length : a.fit.gun === 'spinal')) this.fireRail(a)
          if (a.stats.lance && (grid ? grid.beams.length : a.fit.gun === 'prism'))
            this.ray(a, towards(a, this.target), 240, true)
          a.supportTimer = 18 * a.stats.reload
        }
      }
      if (a.disabled[1]) continue
      a.gunTimer -= dt * a.bus
      if (a.gunTimer <= 0 && (a.escort || !this.hot) && live(this.target)) {
        this.fire(a, this.target, true)
        a.gunTimer = 0.283
        if (!a.escort) {
          this.heat = min(100, this.heat + a.stats.heat)
          if (this.heat >= 100) {
            this.hot = true
            this.event('hot')
          }
        }
      }
    }
  }
  advanceFoe(e, dt) {
    if (this.orbit?.alert) {
      e.ax = e.ay = e.az = 0
      forward(e, dt)
      return
    }
    const secondary = live(this.wing) && (e.id % 3 === 0 || dist(e, this.wing) < dist(e, this.ship) - 112)
    const b = secondary ? this.wing : this.ship
    const d = dist(e, b),
      h = bearing(e, b)
    const jam = this.jammed > 0
    if (!e.disabled[2]) {
      const limit = jam ? 25 : e.kind === 'dart' ? 103 : 66
      const f = clamp((d - e.range) * 0.52, -limit, limit)
      const side = (e.id % 2 ? -1 : 1) * (e.kind === 'dart' ? 60 : 29) * sin(e.id + this.elapsed * 0.24)
      let vx = cos(h) * f - sin(h) * side
      let vy = sin(h) * f + cos(h) * side - e.y * 0.084
      if (e.charge > 0) {
        vx *= 0.3
        vy *= 0.3
      }
      for (const rock of this.rocks) {
        const r = rock.r + e.r
        if (dist(e, rock) < r + 35) {
          const u = bearing(rock, e)
          vx += cos(u) * 46
          vy += sin(u) * 46
        }
      }
      accelerate(e, vx, vy, e.boost, dt)
      // Raiders strafe slightly above and below their target's flight path.
      const band = (e.kind === 'dart' ? 53 : 29) * sin(e.id * 1.75 + this.elapsed * 0.23)
      trim(e, clamp(b.z * 0.56 + band, -152, 152), e.boost * 0.72, dt)
      this.turn(e, h, dt)
    } else e.ax = e.ay = e.az = 0
    forward(e, dt)
    limit(e)
    if (!jam && !e.disabled[4] && (e.deck -= dt) <= 0) this.scramble(e, b)
    if (jam || e.disabled[1]) return
    this.defense(e, dt)
    e.gunTimer -= dt
    e.launchTimer -= dt
    e.beamTimer -= dt
    if (e.gunTimer <= 0 && e.charge <= 0) {
      e.gunTimer = e.delay
      this.fire(e, b, false)
    }
    if (e.launcher && e.launchTimer <= 0 && !e.disabled[3]) {
      e.launchTimer = e.launcher
      this.salvo(e, b, e.kind === 'archon' ? 5 : 3)
    }
    if (!e.beam) return
    if (e.charge > 0) {
      e.charge -= dt
      if (e.charge > 1.55) e.aim = towards(e, b)
      if (e.charge <= 0) {
        e.beamTimer = e.beam
        this.ray(e, e.aim, e.power, false)
      }
    } else if (e.beamTimer <= 0) {
      e.aim = towards(e, b)
      e.charge = 3.1
      this.event('charging', { at: position(e) })
    }
  }
  ray(a, dir, dmg, human) {
    if (human && a.stats?.grid?.beams.length && live(this.target)) {
      a = mountFor(a, a.stats.grid.beams, this.target, this.elapsed)
      dir = towards(a, aim(this.target, this.part, this.elapsed))
    }
    const angle = atan2(dir.y, dir.x)
    let length = 1680
    for (const rock of this.rocks) length = min(length, rayHit(a, dir, rock))
    for (const b of human ? this.enemies : this.humans) {
      const part = human && b === this.target ? this.part : 0
      const d = rayHit(a, dir, aim(b, part, this.elapsed), b.r + 4)
      if (live(b) && d < length) this.hit(b, dmg, part, angle, true, ahead(a, dir, d))
    }
    this.event(human ? 'lance' : 'beam', { at: position(a), to: ahead(a, dir, length), human })
  }
  hit(b, raw, part = 0, angle = 0, pierce = false, point = null, struck = null) {
    if (!live(b)) return
    let dmg = raw,
      q
    if (b.human) {
      const absorbed = min(b.shield, dmg)
      b.shield -= absorbed
      dmg -= absorbed
      b.since = 0
      q = struck || (part ? b.sections[part] : exposed(b, this.elapsed, angle, point))
      if (q?.lost) q = exposed(b, this.elapsed, angle, point)
      if (this.combat) breach(this, b, q, dmg)
      if (!b.sections[0].hp) dmg = b.hp
      this.event('impact', {
        at: absorbed ? position(b) : location(b, q, this.elapsed),
        human: true,
        shield: !!absorbed,
      })
    } else {
      if (b.armor && !pierce && cos(angle - b.angle) < -0.64) dmg *= 0.72
      if (!struck && this.marked > 0) dmg *= 1.53
      q = b.sections[part]
      if (struck) breach(this, b, struck, dmg)
      else if (part && q && !q.lost) {
        breach(this, b, q, dmg)
        dmg *= 0.57
      } else {
        q = exposed(b, this.elapsed, angle, point)
        if (q.i) breach(this, b, q, dmg * 0.43)
      }
      this.damage += min(b.hp, dmg)
      this.event('impact', { at: location(b, q, this.elapsed), human: false })
    }
    b.hp = max(0, b.hp - dmg)
    if (!b.human) b.sections[0].hp = b.hp
    if (b.hp <= 0) {
      this.event('kill', { at: position(b), size: b.d, human: !!b.human })
      if (b.human) salvage(this, b)
      if (!b.human) {
        this.kills++
        salvage(this, b)
      }
    } else if (!b.human && b.disabled[1] && b.disabled[2]) {
      this.boarded++
      b.captured = true
      salvage(this, b)
      this.event('capture', { at: position(b) })
    }
    if (this.target === b && this.part && b.disabled[this.part]) this.part = 0
  }
  fireRail(a = this.ship) {
    if (a.disabled[1]) return
    const b = !a.escort && live(this.rail.target) ? this.rail.target : this.target
    if (!live(b)) return
    const part = a.escort ? this.part : this.rail.part
    const origin = mountFor(a, a.stats.grid?.rails, b, this.elapsed)
    const v = 935,
      dir = lead(origin, aim(b, part, this.elapsed), v),
      u = atan2(dir.y, dir.x)
    const vx = dir.x * v + a.vx,
      vy = dir.y * v + a.vy
    const shot = {
      ...ahead(origin, dir, a.stats.grid ? (0.43 * a.d) / a.stats.grid.span.length : a.r),
      vx,
      vy,
      vz: dir.z * v + a.vz,
      human: true,
      rail: true,
      angle: atan2(vy, vx),
      damage: a.stats.railDamage * (a.escort ? 0.55 : 1),
      part,
      goal: b,
      ttl: 2.5,
    }
    this.rounds.push(shot)
    const impulse = a.stats.grid ? (16 * 100) / a.stats.mass : (16 * 1200) / a.max
    a.vx -= impulse * dir.x
    a.vy -= impulse * dir.y
    a.vz -= impulse * dir.z
    if (!a.escort) this.recoil = 0.24
    this.event('rail', { at: position(shot), angle: u })
  }
  flakCurtain() {
    const a = this.ship
    const threats = this.missiles
      .filter((m) => !m.human && m.life > 0 && m.wait <= 0)
      .sort((a, b) => dist(a, this.ship) - dist(b, this.ship))
    const b = threats[0] || this.target
    // Fuse distance follows the incoming salvo. With no missile detected
    // the batteries lay a wide curtain in front of the current target.
    const u = bearing(a, b),
      r = clamp(dist(a, b) * 0.54, 104, 235)
    for (let i = 0; i < 9; i++) {
      const angle = u + (i - 4) * 0.277
      const pitch = atan2(b.z - a.z, planar(a, b)) + ((i % 3) - 1) * 0.19
      const v = 516
      const guns = a.stats.grid?.guns
      const banks = guns?.filter((c) => c.k === 'bastion')
      this.flak.push({
        ...position(mountFor(a, banks?.length ? banks : guns, null, this.elapsed, i)),
        vx: cos(angle) * cos(pitch) * v + a.vx,
        vy: sin(angle) * cos(pitch) * v + a.vy,
        vz: sin(pitch) * v + a.vz,
        fuse: (r + (i % 3) * 21) / v,
        age: 0,
        angle,
        r: 0,
        hits: new Set(),
      })
    }
    this.event('flak', { at: position(a), angle: u })
  }
  kinetics(dt) {
    if (this.rail) {
      this.rail.time -= dt
      if (this.rail.time <= 0) {
        this.fireRail()
        if (--this.rail.shots > 0) this.rail.time = 0.24
        else this.rail = null
      }
    }
    for (const p of this.flak) {
      forward(p, dt)
      if (p.fuse > 0) {
        p.fuse -= dt
        if (p.fuse <= 0) {
          p.vx *= 0.053
          p.vy *= 0.053
          p.vz *= 0.053
          this.event('shrapnel', { at: position(p) })
        }
        continue
      }
      p.age += dt
      p.r = 21 + min(66, p.age * 323)
      for (const m of this.missiles) {
        if (!m.human && m.life > 0 && m.wait <= 0 && dist(m, p) < p.r) {
          this.intercepts++
          this.destroyMissile(m)
        }
      }
      for (const d of this.swarm) if (dist(d, p) < p.r) this.dropDrone(d)
      for (const e of this.enemies) {
        if (live(e) && !p.hits.has(e.id) && dist(e, p) < e.r + p.r) {
          this.hit(e, 23, 0, p.angle)
          p.hits.add(e.id)
        }
      }
    }
    this.flak = this.flak.filter((p) => p.age < 0.89)
  }
  scramble(e, b) {
    const at = location(e, e.sections[4], this.elapsed)
    e.deck = e.beam ? 12 : 17
    for (let i = 0; i < (e.beam ? 2 : 1); i++) {
      const phase = e.id + i * 3.14
      this.swarm.push({
        ...setPos(at.x, at.y, at.z),
        kind: 5,
        vx: e.vx + cos(phase) * 78,
        vy: e.vy + sin(phase) * 78,
        angle: e.angle,
        age: 0,
        phase,
        fire: 1.1 + i * 0.36,
        life: 7,
        target: b,
      })
    }
    this.event('swarm', { at })
  }
  dropDrone(d) {
    if (d.life > 0) {
      d.life = 0
      this.event('burst', { at: position(d), small: true })
    }
  }
  raiders(dt) {
    for (const d of this.swarm) {
      if ((d.life -= dt) <= 0) continue
      const b = live(d.target) ? d.target : this.ship
      d.age += dt
      d.fire -= dt
      const u = d.phase + d.age * 1.9
      const x = b.x + cos(u) * 94 - d.x,
        y = b.y + sin(u) * 94 - d.y
      const f = min(3, 265 / (hypot(x, y) || 1))
      accelerate(d, x * f, y * f, 505, dt)
      trim(d, b.z + sin(u) * 19, 390, dt)
      d.angle = bearing(d, b)
      forward(d, dt)
      if (
        d.fire <= 0 &&
        dist(d, b) < 178 &&
        !this.rocks.some((r) => rayHit(d, towards(d, b), r) < dist(d, b))
      ) {
        d.fire = 1.45
        this.event('droneFire', { at: position(d), to: position(b), enemy: true })
        this.hit(b, 5, 0, d.angle, false, d)
      }
    }
    this.swarm = this.swarm.filter((d) => d.life > 0)
  }
  updateDrones(dt) {
    const a = this.ship
    const priority = this.priority
    if (priority && (!live(priority.ship) || priority.q.lost || priority.q.hp >= priority.q.max))
      this.priority = null
    const wounded =
      this.priority?.ship ||
      this.humans
        .filter(live)
        .sort((a, b) => a.hp / a.max - b.hp / b.max)
        .find((q) => q.hp < q.max || patches(q).length)
    this.air?.tick(this, dt)
    for (const d of this.drones) {
      if (d.craft) continue
      if (departing(d, dt, this.elapsed)) continue
      d.age += dt
      d.fire -= dt
      const attacking = d.kind === 1 && live(this.target)
      const o = attacking ? this.target : d.kind === 2 && wounded ? wounded : a
      const u = d.turn + d.age * (attacking ? 1.05 : 1.55),
        interceptor = d.fighter && d.bay.inset,
        r = (attacking ? (interceptor ? 98 + 39 * cos(d.age * 2.5) : 69) : a.r + 22) + d.index * 3
      const x = o.x + cos(u) * r,
        y = o.y + sin(u) * r
      const p = d.formation || d
      const turn = atan2(y - p.y, x - p.x)
      const v = min(interceptor ? 370 : 315, hypot(x - p.x, y - p.y) * 3.95)
      accelerate(p, cos(turn) * v, sin(turn) * v, 600, dt)
      trim(p, o.z + sin(u) * 26, 481, dt)
      if (!d.formation) d.angle = attacking && dist(d, o) < 180 ? bearing(d, o) : atan2(d.vy, d.vx)
      forward(p, dt)
      if (d.formation) formUp(d, dt)
      if (
        attacking &&
        dist(d, o) < 215 &&
        d.fire <= 0 &&
        !this.rocks.some((r) => rayHit(d, towards(d, o), r) < dist(d, o) - o.r)
      ) {
        d.fire = interceptor ? 0.84 : 0.7
        this.event('droneFire', { at: position(d), to: position(aim(o, this.part, this.elapsed)) })
        this.hit(o, interceptor ? 12.1 : 9.7, this.part, bearing(d, o))
      }
      if (d.kind === 2 && wounded) mend(wounded, dt * 17.9 * d.repair, this.priority)
    }
    this.drones = this.drones.filter((d) => (d.craft ? d.airborne : d.age < d.life))
  }
  moveShots(dt) {
    for (const m of this.missiles) {
      if (m.life <= 0) continue
      // On friendly ships index 3 represents the power supply.
      const unguided = !m.human && m.from.disabled[3]
      if (m.wait > 0) {
        m.wait -= dt
        const origin = mountFor(m.from, m.from.stats?.grid?.guns, null, this.elapsed, m.mount)
        m.x = origin.x
        m.y = origin.y
        m.z = origin.z
        if (!live(m.from) || m.from.disabled[1] || unguided) m.life = 0
        continue
      }
      m.life -= dt
      let target
      if (!unguided) {
        if (!live(m.goal)) m.goal = m.human ? this.target : this.ship
        if (!live(m.goal)) {
          this.destroyMissile(m)
          continue
        }
        target = aim(m.goal, m.part, this.elapsed)
        const turn = (m.life > 7.72 ? 1.03 : 5.85) * dt
        m.angle += clamp(delta(m.angle, bearing(m, target)), -turn, turn)
        const pitch = atan2(target.z - m.z, planar(m, target))
        m.pitch += clamp(pitch - m.pitch, -turn, turn)
      }
      m.velocity = min(326, m.velocity + 116 * dt)
      m.vx = cos(m.angle) * cos(m.pitch) * m.velocity
      m.vy = sin(m.angle) * cos(m.pitch) * m.velocity
      m.vz = sin(m.pitch) * m.velocity
      // The seeker requests a new engine vector on every tick.
      this.orbit?.kick(m, dt)
      forward(m, dt)
      if (this.rocks.some((o) => dist(o, m) < o.r + 2)) {
        this.destroyMissile(m)
        continue
      }
      const hit = unguided
        ? this.humans.find((a) => live(a) && dist(m, a) < a.r + 6)
        : dist(m, target) < m.goal.r + 6 && m.goal
      if (hit) {
        this.hit(hit, m.damage, m.part, m.angle, false, m)
        this.destroyMissile(m)
      }
    }
    this.missiles = this.missiles.filter((m) => m.life > 0)
    for (const b of this.rounds) {
      b.ttl -= dt
      const dir = unit(b.vx, b.vy, b.vz)
      let length = dt * speed(b),
        hit = null
      // Swept collisions test the traveled segment, avoiding missed hits when
      // a fast round passes between frames.
      const test = (p) => {
        const d = rayHit(b, dir, p === b.goal ? aim(p, b.part, this.elapsed) : p, p.r)
        if (d <= length) {
          length = d
          hit = p
        }
      }
      for (const p of this.rocks) test(p)
      for (const p of b.human ? this.enemies : this.humans) if (live(p) && b.pierced !== p) test(p)
      b.x += length * dir.x
      b.y += length * dir.y
      b.z += length * dir.z
      if (hit) {
        if (hit.max) this.hit(hit, b.damage, hit === b.goal ? b.part : 0, b.angle, b.rail, b)
        else this.event('spark', { at: position(b) })
        if (b.rail && hit.max && !b.pierced) {
          b.pierced = hit
          b.damage *= 0.69
        } else b.ttl = 0
      }
    }
    this.rounds = this.rounds.filter((b) => b.ttl > 0)
  }
  resolveBodies(dt = STEP) {
    this.ship.load = this.mass
    const field = this.wreck ? [...this.rocks, this.jobs[0]] : this.rocks
    for (let i = 0; i < field.length; i++) {
      const b = field[i]
      if (!b.vx && !b.vy && !b.vz) continue
      forward(b, dt)
      for (let j = 0; j < field.length; j++) if (i !== j) contact(b, field[j], this.elapsed)
    }
    for (let i = 0; i < this.craft.length; i++) {
      const a = this.craft[i]
      if (!live(a)) continue
      for (let j = 0; j < i; j++) if (live(this.craft[j])) collide(this, a, this.craft[j], dt)
      for (const rock of field) if (live(a)) collide(this, a, rock, dt)
      if (a !== this.ship) limit(a)
    }
  }
  finish(phase) {
    if (this.phase !== 'active') return
    this.phase = phase
    this.event(phase)
  }
  tick(dt = STEP) {
    if (this.phase !== 'active') return
    this.elapsed += dt
    if (this.orbit) {
      this.orbit.sense(this, dt)
      this.orbit.halfStep(this, dt)
      this.orbit.advance(dt)
    }
    this.pilot(dt)
    if (!this.combat) {
      this.resolveBodies(dt)
      this.work(dt)
      return
    }
    if (!live(this.target)) this.target = this.alive[0]
    if (!this.target) {
      this.finish('victory')
      return
    }
    this.cds = this.cds.map((c) => max(0, c - dt * this.ship.bus))
    for (const p of this.debris) {
      p.age += dt
      forward(p, dt)
      skim(p, this.rocks, p.size * 0.32)
    }
    this.debris = this.debris.filter((p) => p.age < 6)
    this.marked = max(0, this.marked - dt)
    this.jammed = max(0, this.jammed - dt)
    this.assist(dt)
    this.turrets(dt)
    for (const b of this.enemies) if (live(b)) this.advanceFoe(b, dt)
    this.resolveBodies(dt)
    this.kinetics(dt)
    this.updateDrones(dt)
    this.raiders(dt)
    for (const d of this.drones)
      if (!d.wait && !d.formation && d.phase !== 'dock') skim(d, this.rocks, (d.d || 18) * 0.24)
    for (const d of this.swarm) skim(d, this.rocks)
    this.moveShots(dt)
    this.orbit?.halfStep(this, dt)
    if (!live(this.ship)) this.finish('defeat')
    else if (!live(this.target)) {
      this.target = this.alive[0]
      if (!this.target) this.finish('victory')
    }
  }
}
