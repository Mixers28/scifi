import { gate, act } from './campaign.js'
import { barred } from './recovery.js'
import { orbitPace, correction } from './intercept.js'
import { gravity, length, slip, propagate, impact } from './gravity.js'

const { abs, min, sin, cos, hypot } = Math
export const captureRadius = 1,
  captureSlip = 0.001
export const completed = (status) => ['missed', 'arrived', 'impact'].includes(status)
export function readyToFly(s, p) {
  if (
    !p ||
    s.hull !== p.hull ||
    s.here !== p.from ||
    gate(s, p.to) ||
    (p.via && gate(s, p.via)) ||
    barred(s, 'fly')
  )
    return false
  const quote = orbitPace(s, p.to, p.fast, p.wait, p.via)
  return (
    quote.available &&
    p.endDay === s.day + p.wait + quote.days &&
    s.alloy >= quote.cost &&
    p.flight.cost === quote.cost
  )
}

// The dashed continuation predicts free fall only. A steering input or a
// missed turn changes this forecast because the next solve starts at the ship.
export function coastTrack(plan, i, p) {
  const { nodes, field } = plan
  const track = [p]
  let hit = null
  for (let k = i; k < nodes.length - 1; k++) {
    const a = nodes[k],
      b = nodes[k + 1]
    const next = propagate(p, a, b)
    const index = impact(p, next, a, b)
    track.push(next)
    p = next
    if (index >= 0) {
      hit = field.sources[index]
      break
    }
  }
  return { track, hit, miss: length(p, plan.goal), slip: slip(p, plan.goal) }
}

export class OrbitRun {
  constructor(plan, practice = true) {
    this.original = plan
    this.practice = practice
    this.reset()
  }
  reset() {
    this.plan = this.original
    this.p = this.plan.initial
    this.facing = this.plan.nodes[0].facing
    this.pitch = this.plan.nodes[0].pitch
    this.power = 0
    this.spent = 0
    this.i = 0
    this.trail = [this.p]
    this.status = 'plot'
    this.manual = false
    this.armed = false
    this.settled = false
    this.struck = null
    this.corrections = 0
    this.entrySpeed = null
    this.gain = null
  }
  get node() {
    return this.plan.nodes[this.i]
  }
  get time() {
    return this.node.t
  }
  get untilFlip() {
    return this.plan.nodes[this.plan.flip].t - this.time
  }
  get untilBurn() {
    return this.plan.nodes[this.plan.fire].t - this.time
  }
  get remaining() {
    return this.plan.total - this.time
  }
  get active() {
    return this.status === 'flying'
  }
  get done() {
    return completed(this.status)
  }
  get distance() {
    return length(this.p, this.plan.goal)
  }
  get mismatch() {
    return slip(this.p, this.plan.goal)
  }
  get matched() {
    return this.distance <= captureRadius && this.mismatch <= captureSlip
  }
  get objective() {
    return this.plan.target(this.time)
  }
  get acceleration() {
    const a = gravity(this.p, this.node)
    return hypot(a.ax, a.ay, a.az)
  }
  launch() {
    if (this.status !== 'plot') return
    this.status = 'flying'
    this.power = hypot(this.node.ax, this.node.ay, this.node.az)
  }
  pause() {
    if (this.active) this.status = 'paused'
    else if (this.status === 'paused') this.status = 'flying'
  }
  // Arm ahead of time or accept the command when the clock holds at the turn.
  arm() {
    if (this.manual || this.done || this.status === 'plot' || this.i > this.plan.flip) return false
    this.armed = !this.armed
    if (this.status === 'cue') this.status = 'flying'
    return true
  }
  cut() {
    if (this.done || this.status === 'plot') return
    this.manual = true
    this.power = 0
    this.armed = false
    if (this.status === 'cue') this.status = 'flying'
  }
  replot() {
    if (!this.manual || this.done) return false
    const next = correction(this.plan, this.i, this.p, this.facing, this.pitch)
    if (!next) {
      this.status = 'paused'
      return false
    }
    this.plan = next
    this.manual = false
    this.armed = false
    this.i = 0
    this.power = 0
    this.corrections++
    this.status = 'paused'
    return true
  }
  // The warp controls the number of integration steps per rendered frame.
  // No interpolation is used to force a match with the route preview.
  tick(stick = {}) {
    if (!this.active) return
    const p = this.plan,
      a = this.node,
      b = p.nodes[this.i + 1]
    if (stick.turn || stick.burn || stick.pitch) this.cut()
    let { ax, ay, az } = a
    if (this.manual) {
      const step = p.turn * 2.65 * min(1, ((b.t - a.t) * 25) / p.total)
      this.facing += (stick.turn || 0) * step
      this.pitch = Math.max(-Math.PI / 2, min(Math.PI / 2, this.pitch + (stick.pitch || 0) * step))
      const f = (stick.burn || 0) * p.limit * 0.5
      ax = f * cos(this.facing) * cos(this.pitch)
      ay = f * sin(this.facing) * cos(this.pitch)
      az = f * sin(this.pitch)
    } else {
      this.facing = b.facing
      this.pitch = b.pitch
    }
    this.power = hypot(ax, ay, az) * (stick.burn < 0 ? -1 : 1)
    this.spent += abs(this.power) * (b.t - a.t)
    const next = propagate(this.p, a, b, ax, ay, az)
    const hit = impact(this.p, next, a, b)
    this.p = next
    this.i++
    this.trail.push(next)
    if (this.i === p.pass?.entry) this.entrySpeed = hypot(next.vx, next.vy, next.vz)
    if (this.i === p.pass?.exit && this.entrySpeed != null && !this.manual)
      this.gain = hypot(next.vx, next.vy, next.vz) - this.entrySpeed
    if (hit >= 0) {
      this.struck = p.field.sources[hit]
      this.status = 'impact'
    } else if (this.i === p.nodes.length - 1) {
      this.status = this.matched ? 'arrived' : 'missed'
    } else if (this.i === p.flip && !this.manual && !this.armed) {
      this.status = 'cue'
    }
    // Indicate the throttle selected at this node. The interval just
    // completed may have ended exactly at engine cutoff or ignition.
    if (this.done || this.status === 'cue') this.power = 0
    else if (!this.manual) this.power = hypot(b.ax, b.ay, b.az)
  }
  advance(count, stick) {
    for (let n = 0; n < count && this.active; n++) this.tick(stick)
  }
  // A campaign checkpoint is a single existing travel command. Closing,
  // practice flights, repeated clicks and missed approaches cannot spend.
  land(s, commit = (type, arg) => act(s, type, arg)) {
    const p = this.original
    if (this.practice || this.settled || this.status !== 'arrived' || !readyToFly(s, p)) return null
    const r = commit('fly', {
      id: p.to,
      fast: p.fast,
      wait: p.wait,
      via: p.via,
      diverted: this.gain === null,
    })
    if (r) this.settled = true
    return r
  }
}
