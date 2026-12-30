// Persistent airframes within one engagement. The hangar owns every craft,
// including parked ones. Only physically airborne ones enter Flight.drones.
import { decks, exitPose, ejectionSpeed } from './departure.js'
import { performanceOf } from './airframe.js'
import { positionId } from './grid.js'
import { aim } from './damage.js'
import { ahead, dist, towards, lead, rayHit } from './flight.js'

const { min, max, sin, cos, hypot, atan2, sqrt, PI } = Math
const xyz = ['x', 'y', 'z']
const point = ({ x, y, z }) => ({ x, y, z })
const alive = (a) => a?.hp > 0 && !a.captured
const blocked = (g, a, b) => g.rocks.some((r) => rayHit(a, towards(a, b), r) < dist(a, b) - (b.r || 0))
const lane = (b) => positionId(b) + ':' + b.d
const state = (d, phase) => {
  d.phase = phase
  d.clock = 0
}
export const canRecall = (d) =>
  d.phase === 'queued' || d.phase === 'attack' || (d.phase === 'launch' && !d.recalled)
export const canLaunch = (d) => d.phase === 'ready' && !d.reserve

function face(d, x, y, z) {
  d.angle = atan2(y, x)
  d.launchPitch = atan2(z, hypot(x, y))
}
function travel(d, dt) {
  for (const k of xyz) d[k] += d['v' + k] * dt
}
// Match a moving waypoint with finite closing speed and braking distance.
// The end of a recovery uses carrier-relative coordinates so a turning
// carrier never leaves a craft suspended at an old doorway.
function steer(d, goal, dt) {
  const { speed, force } = d.spec
  const range = dist(goal, d)
  const rate = min(speed, sqrt(range * 1.42 * force), range * 4.7) / (range || 1)
  const delta = xyz.map((k) => (goal[k] - d[k]) * rate + (goal['v' + k] || 0) - d['v' + k])
  const mult = min(1, (force * dt) / (hypot(...delta) || 1))
  for (const [i, k] of xyz.entries()) {
    d['a' + k] = (delta[i] * mult) / dt
    d['v' + k] += delta[i] * mult
  }
  travel(d, dt)
  face(d, d.vx, d.vy, d.vz)
}
function eject(g, d, bay) {
  const { point: p, dir, step } = exitPose(d.source, bay, g.elapsed)
  d.bay = bay
  d.lane = positionId(bay)
  d.d = (step * d.spec.size) / 20
  d.fire = 0.24
  d.age = 0
  d.ax = d.ay = d.az = 0
  d.wait = 0
  d.life = Infinity
  d.recalled = false
  d.airborne = true
  d.sorties++
  for (const k of xyz) {
    d[k] = p[k]
    d['v' + k] = d.source['v' + k] + dir[k] * ejectionSpeed(step)
  }
  face(d, dir.x, dir.y, dir.z)
  state(d, 'launch')
  g.drones.push(d)
  g.event('sortie', { craft: d })
}
function fire(g, d, b) {
  const { gun, damage, interval } = d.spec
  const target = aim(b, g.part, g.elapsed)
  const velocity = gun === 1 ? 980 : 680
  const dir = gun === 2 ? towards(d, target) : lead(d, target, velocity)
  const shot = { ...point(d), angle: atan2(dir.y, dir.x), human: true, goal: b, part: g.part, damage }
  if (gun === 2) {
    g.missiles.push({
      ...shot,
      from: d,
      wait: 0,
      pitch: atan2(dir.z, hypot(dir.x, dir.y)),
      vx: d.vx,
      vy: d.vy,
      vz: d.vz,
      velocity: 138,
      life: 7.5,
      r: 4,
    })
  } else {
    for (const k of xyz) shot['v' + k] = d['v' + k] + dir[k] * velocity
    g.rounds.push({ ...shot, ttl: 1.45, rail: gun === 1 })
  }
  d.ammo--
  d.shots++
  d.fire = interval
  g.event('gun', { at: point(d), angle: shot.angle, human: true, small: true })
}
function attack(g, d, dt) {
  const b = g.target
  if (!alive(b)) return
  const u = d.index * 2.4 + d.clock * (d.spec.frame === 2 ? 0.82 : 1.36)
  const r = b.r + min(134, d.spec.range * 0.42) + sin(u * 2) * 22
  steer(
    d,
    {
      x: b.x + r * cos(u),
      y: b.y + r * sin(u),
      z: b.z + sin(u * 1.25) * 42,
      vx: b.vx,
      vy: b.vy,
      vz: b.vz,
    },
    dt,
  )
  const range = dist(d, b)
  if (range < d.spec.range) {
    face(d, b.x - d.x, b.y - d.y, b.z - d.z)
    if (d.fire <= 0 && !blocked(g, d, b)) fire(g, d, b)
  }
  if (d.ammo <= 0 || d.hp <= d.max * 0.35) state(d, 'return')
}
function approach(g, d, dt, busy) {
  const a = d.source
  const { point: p, dir, step } = exitPose(a, d.bay, g.elapsed)
  const gate = max(16, min(39, step * 1.45))
  const dest = ahead(p, dir, gate + (busy ? gate * 0.8 : 0))
  steer(d, { ...dest, vx: a.vx, vy: a.vy, vz: a.vz }, dt)
  if (!busy && dist(d, dest) < max(6, step * 0.55)) {
    state(d, 'dock')
    d.offset = xyz.map((k) => d[k] - p[k])
  }
}
function dock(g, d, dt) {
  const { point: p, dir } = exitPose(d.source, d.bay, g.elapsed)
  const t = min(1, d.clock / 0.75),
    align = min(1, t * 2)
  const factor = 1 - t * t * (3 - 2 * t)
  const length = hypot(...d.offset)
  for (const [i, k] of xyz.entries()) {
    const next = p[k] + (d.offset[i] * (1 - align) + dir[k] * length * align) * factor
    d['a' + k] = 0
    d['v' + k] = (next - d[k]) / dt
    d[k] = next
  }
  face(d, -dir.x, -dir.y, -dir.z)
  if (t === 1) {
    d.airborne = false
    d.recoveries++
    d.magazine = d.ammo
    state(d, 'service')
    g.event('docked', { craft: d })
  }
}
function service(g, d, dt) {
  const { bus, stats } = d.source
  const step = dt * bus
  d.hp = min(d.max, d.hp + d.spec.repair * step * sqrt(stats.repair))
  d.magazine = min(d.spec.ammo, d.magazine + (step * d.spec.ammo) / (d.spec.service * stats.reload))
  d.ammo = Math.floor(d.magazine)
  if (d.hp === d.max && d.ammo === d.spec.ammo && d.clock >= 0.85) {
    state(d, 'ready')
    g.event('serviced', { craft: d })
  }
}
function destroy(g, d) {
  if (d.airborne) g.event('burst', { at: point(d), small: true })
  d.airborne = false
  d.hp = 0
  d.cycle = false
  state(d, 'lost')
  g.event('craftLost', { craft: d })
}
// A ship has one light close-defense channel. Split attacks, jamming and
// knocking out its battery all protect a wing. There are no random rolls.
function defend(g, units, dt) {
  for (const b of g.enemies) {
    if (!alive(b) || b.disabled[1] || g.jammed > 0) continue
    b.aa = (b.aa ?? 0.65) - dt * b.bus
    if (b.aa > 0) continue
    let range = b.pd ? 234 : 170,
      target
    for (const d of units) {
      // Range safety cuts simulated fire at the emergency withdrawal line.
      if (!d.airborne || d.phase === 'dock' || (g.airRange && d.hp <= d.max * 0.35)) continue
      const r = dist(b, d)
      if (r < range && !blocked(g, b, d)) {
        range = r
        target = d
      }
    }
    if (!target) continue
    b.aa = b.pd ? 1.12 : 1.65
    // A lighter cross-section and an evasive return burn both reduce exposure.
    const damage = Math.round(
      (b.pd ? 12 : 8) * (target.spec.frame === 0 ? 0.79 : 1) * (target.phase === 'return' ? 0.6 : 1),
    )
    target.hp = max(0, target.hp - damage)
    g.event('droneFire', { at: point(b), to: point(target), enemy: true })
    if (!target.hp) destroy(g, target)
    else if (target.hp <= target.max * 0.35 && target.phase === 'attack') state(target, 'return')
  }
}

export class AirOps {
  constructor(humans) {
    this.carriers = humans.filter((a) => a.fit?.wing?.length)
    this.units = []
    for (const a of this.carriers) {
      let index = 0
      for (const c of a.fit.wing) {
        const spec = performanceOf(c.kit)
        for (let i = 1; i <= c.n; i++) {
          this.units.push({
            craft: true,
            kind: 1,
            fighter: true,
            source: a,
            spec,
            kit: c.kit,
            name: c.name,
            number: i,
            index: index++,
            id: this.units.length,
            phase: 'ready',
            clock: 0,
            age: 0,
            ammo: spec.ammo,
            hp: spec.hp,
            max: spec.hp,
            sorties: 0,
            recoveries: 0,
            shots: 0,
            airborne: false,
            cycle: a.escort,
          })
        }
      }
      this.allocate(a, this.for(a))
    }
  }
  for(a) {
    return this.units.filter((d) => d.source === a)
  }
  allocate(a, units) {
    let spaces = alive(a) && !a.disabled[4] ? a.stats.fighters : 0
    for (const d of units) {
      if (!d.hp) continue
      d.reserve = spaces < d.spec.cost
      if (!d.reserve) spaces -= d.spec.cost
      if (d.reserve && d.phase === 'queued') state(d, 'ready')
    }
  }
  order(g, kind, units) {
    if (g.phase !== 'active') return false
    let accepted = false
    const cycle = units.some((d) => d.hp && !d.cycle)
    for (const d of units) {
      if (!d.hp) continue
      if (kind === 'recall') {
        d.cycle = false
        if (!canRecall(d)) continue
        d.recalled = true
        if (d.phase === 'queued') state(d, 'ready')
        else if (d.phase === 'attack') state(d, 'return')
      } else if (kind === 'cycle') {
        d.cycle = cycle
      } else if (
        kind === 'launch' &&
        canLaunch(d) &&
        alive(g.target) &&
        alive(d.source) &&
        !d.source.disabled[4]
      ) {
        state(d, 'queued')
      } else continue
      accepted = true
    }
    return accepted
  }
  tick(g, dt) {
    for (const a of this.carriers) {
      const units = this.for(a)
      this.allocate(a, units)
      const bays = alive(a) && !a.disabled[4] ? decks(a) : []
      const busy = new Set()
      for (const d of units) {
        if (!d.hp) continue
        if (!alive(a)) {
          destroy(g, d)
          continue
        }
        if (d.airborne) {
          d.age += dt
          d.fire -= dt
          if (d.phase === 'launch' || d.phase === 'dock') busy.add(lane(d.bay))
          if ((d.phase === 'return' || d.phase === 'dock') && !bays.some((b) => lane(b) === lane(d.bay))) {
            state(d, bays.length ? 'return' : 'hold')
            if (bays.length) d.bay = bays[d.index % bays.length]
          }
        }
      }
      for (const d of units) {
        if (!d.hp) continue
        d.clock += dt
        if (d.cycle && canLaunch(d) && alive(g.target) && d.clock > 0.38) state(d, 'queued')
        if (d.phase === 'queued' && bays.length) {
          const bay = bays[(d.index + d.sorties) % bays.length]
          if (
            !busy.has(lane(bay)) &&
            !g.drones.some(
              (other) =>
                !other.craft && other.source === a && other.lane === positionId(bay) && other.age < 0.2,
            )
          ) {
            eject(g, d, bay)
            busy.add(lane(bay))
          }
        } else if (d.phase === 'launch') {
          travel(d, dt)
          if (d.clock >= 0.28) state(d, d.recalled ? 'return' : 'attack')
        } else if (d.phase === 'attack') attack(g, d, dt)
        else if (d.phase === 'return') {
          const key = lane(d.bay)
          approach(g, d, dt, busy.has(key))
          if (d.phase === 'dock') busy.add(key)
        } else if (d.phase === 'dock') dock(g, d, dt)
        else if (d.phase === 'service' && !d.reserve) service(g, d, dt)
        else if (d.phase === 'hold') {
          if (bays.length) {
            d.bay = bays[d.index % bays.length]
            state(d, 'return')
          } else
            steer(d, { ...point(a), x: a.x - 80, y: a.y + 30 * d.index, vx: a.vx, vy: a.vy, vz: a.vz }, dt)
        }
      }
    }
    defend(g, this.units, dt)
  }
}
// Remove obstructions and hold heavy weapons in the practice lane.
// Enemy maneuvering, targeting and the complete service cycle stay live.
export function flightRange(g) {
  g.info.title = 'Wing trials'
  g.airRange = true
  g.rocks = []
  g.ship.gunTimer = Infinity
  for (const a of g.enemies) a.gunTimer = a.launchTimer = a.beamTimer = a.deck = Infinity
}
