import { Flight, speed, clamp } from './flight.js'
import { extent } from './contact.js'
import { relativeSpeed, steeringRate } from './helm.js'

// A training sortie can use the current design, including a ship under repair.
// This pristine instance never settles campaign damage, cargo or time.
export class DriftRun extends Flight {
  constructor(s) {
    super({ ...s, damage: undefined }, 'free')
    this.mode = 'drift'
    this.wreck = true
    this.direct = true
    this.altHold = false
    this.info = { title: 'Drift run' }
    this.stage = 0
    this.coast = 0
    this.started = null
    this.peak = 0
    // Leave the player two seconds to react, even on a long, slow-turning
    // modular frame. Account for the turn, acceleration and braking runs.
    const turn = steeringRate(this.ship, 1),
      f = this.boostRate
    const delay = 3 + 1.5 / turn
    const safe = 1000 / (delay + Math.sqrt(delay * delay + 2000 / f))
    this.goal = clamp(Math.round(Math.min(safe, Math.sqrt(70 * f))), 22, 105)
    const gap = Math.max(73, extent(this.ship) + 8)
    // A clear transit corridor between two tilted walls of rock. A matching
    // burn is needed to close with the drifting hulk beyond the pass.
    const move = (i, x, y, z, r) => ({ ...this.rocks[i], x, y, z, r, quality: -1 })
    this.ship.x = -404
    this.jobs = [{ ...move(6, 354, -64, 28, 57), derelict: true }]
    this.job = this.jobs[0]
    this.rocks = [
      move(0, -191, gap + 76, 12, 76),
      move(1, -68, -gap - 100, 25, 87),
      move(2, 285, 235, 8, 65),
      move(3, -533, -204, -76, 51),
      move(4, 505, -212, 55, 64),
      move(5, -380, 202, -97, 40),
    ]
  }
  get threshold() {
    return 4
  }
  get range() {
    return 64
  }
  get status() {
    return this.stage < 3 ? 'Training' : super.status
  }
  get progress() {
    return [
      speed(this.ship) / this.goal,
      this.coast,
      1 - speed(this.ship) / (this.peak || 1),
      this.job.progress,
    ][this.stage]
  }
  advance() {
    this.stage++
    this.event('step', { stage: this.stage })
  }
  cut() {
    super.cut()
    this.assistBurn = false
  }
  brake() {
    this.assistBurn = false
    super.brake()
  }
  approach() {
    if (this.stage === 3) super.approach()
    else if (!this.stage) {
      this.dest = null
      this.assistBurn = true
    } else if (this.stage === 1) this.cut()
    else this.brake()
  }
  pilot(dt) {
    const k = this.steering
    if (k.pitch || k.spin || k.slide || k.throttle || k.x || k.y || k.brake || this.dest)
      this.assistBurn = false
    // Tap-to-burn is a convenience for small screens. A held key or touch
    // remains fully manual, so the pilot can overshoot the exercise.
    if (this.assistBurn) this.steering = { ...k, throttle: 1 }
    super.pilot(dt)
    this.steering = k
  }
  work(dt) {
    const a = this.ship,
      v = speed(a),
      b = this.job
    if (!this.started) {
      if (v < 0.01) return
      this.started = this.elapsed
      b.vx = -1.5
      b.vy = 5
    }
    if (this.elapsed - this.started > 65) {
      this.finish('missed')
      return
    }
    this.peak = Math.max(v, this.peak)
    if (this.stage === 0) {
      if (v >= this.goal) {
        this.assistBurn = false
        this.advance()
      }
    } else if (this.stage === 1) {
      if (v < 10) {
        this.stage = 0
        this.coast = 0
      } else {
        this.coast = Math.hypot(a.ax, a.ay, a.az) < 0.01 ? this.coast + dt : 0
        if (this.coast >= 1) this.advance()
      }
    } else if (this.stage === 2) {
      if (v < 2) this.advance()
    } else {
      const slip = relativeSpeed(a, b)
      const aligned = this.clearance <= this.range && slip <= this.threshold
      b.progress = aligned ? Math.min(1, b.progress + dt / 1.6) : 0
      if (b.progress >= 1) {
        this.slip = slip
        this.finish('victory')
      }
    }
  }
}
