import { performanceOf, presets } from '../airframe.js'
import { fitFor } from '../yard.js'
import { deckPlans } from '../ships.js'
import { v, clamp, Sector, home, contacts, cradle, gate, center, arc, driftIce } from './sector.js'

export const STEP = 1 / 60
export const pickupRange = 27
const pi = Math.PI
const wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x))
const approach = (a, b, step) => a + clamp(b - a, -step, step)
export function nose(yaw, pitch) {
  const h = Math.cos(pitch)
  return v(Math.sin(yaw) * h, Math.sin(pitch), -Math.cos(yaw) * h)
}

// Copy only loadout data. A practice sortie has no campaign settlement path.
export function loadouts(state) {
  const current = fitFor(state)
  const fighters = []
  for (const { name, kit } of [
    ...(current.wing || []),
    ...(state.hangar || []),
    presets[1],
    presets[0],
    presets[2],
  ]) {
    if (!fighters.some((f) => f.kit === kit && f.name === name)) fighters.push({ name, kit })
  }
  return { carriers: [structuredClone(deckPlans[0]), structuredClone(current)], fighters }
}

const gunSpeed = 418,
  patrolRate = 0.28
function patrolPoint(angle, p = v()) {
  const site = contacts[2].p
  return p.set(
    site.x + Math.sin(angle) * 52,
    site.y + 16 * Math.cos(angle * 2),
    site.z + Math.cos(angle) * 52,
  )
}
function patrol() {
  return [0, 1].map((i) => ({
    p: v(),
    hp: 26,
    angle: 0,
    armed: false,
    rest: 1.5 + i * 0.75,
    hit: 0,
  }))
}
export class Expedition {
  constructor(state) {
    this.options = loadouts(state)
    this.carrierIndex = 0
    this.fighterIndex = 0
    this.sector = new Sector()
    this.reset()
  }
  reset() {
    this.receipt = null
    this.time = 0
    this.sorties = 0
    this.stored = new Set()
    this.found = new Set(['pod'])
    this.sentries = patrol()
    driftIce(this.sector.ice, 0)
    this.events = []
    this.bay()
    this.updateSentries(0)
  }
  get carrier() {
    return this.options.carriers[this.carrierIndex]
  }
  get fighter() {
    return this.options.fighters[this.fighterIndex]
  }
  get speed() {
    return this.velocity.length()
  }
  get distance() {
    return this.p.distanceTo(this.target.p)
  }
  get active() {
    return this.phase === 'free'
  }
  get flying() {
    return this.active || this.phase === 'launch' || this.phase === 'dock'
  }
  get forward() {
    return nose(this.yaw, this.pitch)
  }
  get radius() {
    return Math.min(3.1, this.spec.size * 0.31)
  }
  get ready() {
    return this.active && this.distance <= pickupRange && this.speed < 16
  }
  get payload() {
    return contacts.filter((c) => this.cargo.has(c.id))
  }
  get threat() {
    return this.sentries.some((s) => s.hp > 0 && s.armed)
  }
  get available() {
    return contacts.filter((c) => !this.taken(c))
  }
  taken(c) {
    return this.stored.has(c.id) || this.cargo.has(c.id)
  }
  bay() {
    this.phase = 'bay'
    this.spec = performanceOf(this.fighter.kit)
    this.p = cradle.clone()
    this.velocity = v()
    this.hp = this.spec.hp
    this.ammo = this.spec.ammo
    this.charge = 1
    this.bank = this.pitch = this.yaw = this.turn = this.lift = 0
    this.transit = this.cooldown = this.flash = this.hit = this.thrust = 0
    this.cargo = new Set()
    this.target = this.available.find((c) => this.found.has(c.id)) || this.available[0] || home
    this.guide = null
    this.scanAge = Infinity
    this.shots = []
    this.effects = []
    this.driveCue = 0
    this.inside = false
    this.danger = false
  }
  select(kind, delta) {
    if (this.phase !== 'bay') return
    const list = this.options[kind + 's']
    const key = kind + 'Index'
    this[key] = (this[key] + delta + list.length) % list.length
    this.bay()
  }
  emit(sound, message = '') {
    this.events.push({ sound, message })
  }
  launch() {
    if (this.phase !== 'bay') return
    this.phase = 'launch'
    this.sorties++
    this.transit = 0
    this.emit('launch')
  }
  scan() {
    if (!this.active || this.scanAge < 1.5) return
    this.scanAge = 0
    for (const c of contacts) this.found.add(c.id)
    this.emit(
      'beacon',
      this.available.length
        ? 'Sweep complete · ' + this.available.length + ' signals remaining'
        : 'Sweep complete · No further signals',
    )
  }
  focus(item) {
    if (!this.active || this.taken(item)) return
    this.target = item
    this.guide = null
    this.emit('click')
  }
  cycle() {
    if (!this.active || !this.available.length) return
    const choices = [...this.available, home]
    this.focus(choices[(choices.indexOf(this.target) + 1) % choices.length])
  }
  guideTo(item) {
    if (!this.active || this.taken(item)) return
    this.target = item
    this.guide = { route: null }
    this.emit('select', 'Guidance on · Steer to take over')
  }
  track(dt, accel) {
    // Slow first. Plotting from the handoff point while still sliding at
    // boost speed would cut corners on the first leg of the return.
    this.turn = this.lift = 0
    const item = this.target
    if (!this.guide.route) {
      if (this.speed > 9) {
        this.velocity.setLength(Math.max(0, this.speed - accel * 2.7 * dt))
        this.thrust = 0
        return false
      }
      const route = this.sector.course(this.p, item.p, this.radius)
      if (!route) {
        this.guide = null
        this.emit('hot', 'Course blocked · Move clear and try again')
        return false
      }
      // Hold off the beacon so the pilot can see it before bringing it aboard.
      const last = route.at(-2) || this.p
      const leg = last.distanceTo(item.p)
      if (item !== home && leg > 20) route[route.length - 1] = item.p.clone().lerp(last, 16 / leg)
      this.guide.route = route
    }
    const route = this.guide.route
    const dir = route[0].clone().sub(this.p)
    const d = dir.length()
    const targetSpeed = Math.min(78, this.spec.speed * 0.22, Math.sqrt(1.28 * accel * d), d * 2.3)
    if (d > 1) {
      this.yaw += clamp(wrap(Math.atan2(dir.x, -dir.z) - this.yaw), -2.6 * dt, 2.6 * dt)
      this.pitch = approach(this.pitch, Math.asin(clamp(dir.y / d, -1, 1)), dt * 2)
    }
    const correction = dir
      .setLength(targetSpeed)
      .sub(this.velocity)
      .clampLength(0, accel * dt)
    this.velocity.add(correction)
    this.thrust = clamp(correction.length() / (accel * dt), 0, 1)
    if (d >= 3 || this.speed >= 9) return false
    route.shift()
    if (route.length) return false
    this.guide = null
    this.velocity.set(0, 0, 0)
    this.thrust = 0
    if (item === home) this.interact()
    else this.emit('select', 'In range · ' + item.action)
    return true
  }
  recall() {
    if (!this.active) return
    if (this.target === home && this.ready) this.interact()
    else this.guideTo(home)
  }
  interact() {
    if (!this.active) return
    if (!this.ready) {
      if (!this.guide) this.guideTo(this.target)
      else {
        this.guide = null
        this.emit('click', 'Manual flight')
      }
      return
    }
    const c = this.target
    if (this.guide) this.velocity.set(0, 0, 0)
    this.guide = null
    if (c === home) {
      this.phase = 'dock'
      this.dockFrom = this.p.clone()
      this.dockYaw = this.yaw
      this.dockPitch = this.pitch
      this.transit = 0
      this.shots = []
      this.emit('select', 'Docking clamps armed')
      return
    }
    this.found.add(c.id)
    this.cargo.add(c.id)
    this.fx('pickup', c.p, c.color, 1.1)
    this.emit('secured', c.message)
    this.target = this.available[0] || home
  }
  fx(type, p, color, duration = 0.65) {
    this.effects.push({ type, p: p.clone(), color, duration, age: 0 })
  }
  damage(amount) {
    if (!this.active || this.hit > 0.22) return
    this.hit = 0.41
    this.hp = Math.max(0, this.hp - amount)
    this.emit('impact')
    if (this.hp > 0) return
    this.phase = 'lost'
    this.guide = null
    this.shots = []
    this.fx('burst', this.p, '#ff8c53', 1.35)
    this.emit('defeat')
  }
  updateTransit(dt) {
    this.transit += dt
    if (this.phase === 'launch') {
      const t = Math.min(1, this.transit / 2)
      // Leave the rails under thrust, then settle into a gentle coast.
      this.p.z = cradle.z - 64 * t * t * (2.75 - 1.75 * t)
      this.velocity.z = -32 * t * (5.5 - 5.25 * t)
      this.thrust = Math.sin(t * pi)
      if (t === 1) {
        this.phase = 'free'
        this.emit(
          'mainDrive',
          this.available.length
            ? 'Flight controls live · Scan for signals'
            : 'Free flight · All signals recovered',
        )
      }
      return
    }
    const t = Math.min(1, this.transit / 3.5)
    const align = Math.min(1, t * 2.7)
    this.yaw = this.dockYaw + wrap(pi - this.dockYaw) * align
    this.pitch = this.dockPitch * (1 - align)
    this.bank *= Math.exp(-4 * dt)
    const last = this.p.clone()
    // Finish lining up before entering the clamp rails.
    if (t < 0.4) this.p.lerpVectors(this.dockFrom, gate, t / 0.4)
    else {
      const k = (t - 0.4) / 0.6
      this.p.lerpVectors(gate, cradle, k * k * (3 - 2 * k))
    }
    this.velocity.subVectors(this.p, last).divideScalar(dt)
    if (t === 1) {
      this.receipt = { hp: this.spec.hp - this.hp, ammo: this.spec.ammo - this.ammo, items: this.payload }
      for (const id of this.cargo) this.stored.add(id)
      this.bay()
      this.emit(this.stored.size === contacts.length ? 'victory' : 'refit')
    }
  }
  recover() {
    if (this.phase !== 'lost') return
    this.receipt = { lost: true, items: this.payload }
    this.bay()
    this.emit('refit')
  }
  fly(dt, controls) {
    const { yaw = 0, pitch = 0, power = 0, brake, boost } = controls
    if (yaw || pitch || power || brake || boost) this.guide = null
    const accel = this.spec.force * 0.119
    const previous = this.yaw
    if (this.guide) {
      if (this.track(dt, accel)) return
    } else {
      const rate = 1.75 + this.spec.force * 0.00047
      this.turn = approach(this.turn, yaw * rate, dt * 11)
      this.lift = approach(this.lift, pitch * rate * 0.76, dt * 10)
      this.yaw += this.turn * dt
      this.pitch = clamp(this.pitch + this.lift * dt, -1.48, 1.48)
      const burn = boost && this.charge > 0.02 && !brake
      if (burn) {
        if (this.time >= this.driveCue) {
          this.emit('mainDrive')
          this.driveCue = this.time + 0.52
        }
        this.charge = Math.max(0, this.charge - dt * 0.32)
      }
      const force = brake ? 0 : burn ? 1.85 : power
      this.thrust = approach(this.thrust, Math.abs(force), dt * 6)
      if (brake) this.velocity.setLength(Math.max(0, this.speed - accel * 1.7 * dt))
      else if (force) {
        // Attitude jets damp side slip under thrust. Cutting thrust coasts.
        const axis = this.forward
        const slip = this.velocity.clone().addScaledVector(axis, -this.velocity.dot(axis))
        this.velocity.addScaledVector(slip, -dt * 1.6).addScaledVector(axis, force * accel * dt)
        this.velocity.clampLength(
          0,
          Math.max(this.speed - accel * 1.9 * dt, this.spec.speed * (burn ? 0.38 : 0.235)),
        )
      }
    }
    const upgraded = this.stored.has('cache') || this.cargo.has('cache')
    if (!boost) this.charge = Math.min(1, this.charge + dt * (upgraded ? 0.42 : 0.21))
    this.bank = approach(this.bank, clamp((this.yaw - previous) / dt, -1, 1) * -0.54, dt * 2.1)
    // Do not step a fast interceptor past the near side of a thin rail.
    const steps = Math.max(1, Math.ceil((this.speed * dt) / this.radius))
    let impact = 0
    for (let k = 0; k < steps; k++) {
      this.p.addScaledVector(this.velocity, dt / steps)
      impact = Math.max(impact, this.sector.contact(this, this.radius))
    }
    if (impact > 7) {
      this.damage(Math.max(1, Math.round((impact - 6) * 0.43)))
      if (this.guide) {
        this.guide.route = null
        this.emit('hot', 'Hull impact · Recalculating course')
      }
    }
    const distance = this.p.distanceTo(center)
    if (distance > arc) {
      const inward = center.clone().sub(this.p).normalize()
      this.p.copy(center).addScaledVector(inward, -arc + 2)
      this.velocity.addScaledVector(inward, Math.max(0, 34 - this.velocity.dot(inward)))
      this.emit('hot', 'Signal boundary · Returning to the rings')
    }
    for (const c of contacts) {
      if (this.found.has(c.id) || this.p.distanceTo(c.p) > 132) continue
      this.found.add(c.id)
      this.emit('beacon', c.name + ' detected')
    }
    if (
      !this.inside &&
      Math.abs(this.p.x) < 34 &&
      Math.abs(this.p.y) < 25 &&
      this.p.z < -397 &&
      this.p.z > -812
    ) {
      this.inside = true
      this.emit('spool', 'Inside the Caldera · Follow the blue lights')
    }
  }
  aim() {
    const f = this.forward
    let locked = null,
      score = 0.925
    for (const s of this.sentries) {
      if (s.hp <= 0) continue
      const dir = s.p.clone().sub(this.p)
      if (dir.length() > this.spec.range * 1.35) continue
      const a = dir.normalize().dot(f)
      if (a > score && this.sector.clear(this.p, s.p)) {
        locked = s
        score = a
      }
    }
    return locked
  }
  fire() {
    if (!this.active || this.cooldown > 0 || this.ammo < 1) return
    const enemy = this.aim()
    const dir = this.forward
    // Lead a patrolling target by the projectile travel time. The reticle
    // still requires a sight line, and bulkheads still intercept each shot.
    if (enemy) {
      const flight = this.p.distanceTo(enemy.p) / gunSpeed
      const intercept = patrolPoint(-enemy.angle + flight * patrolRate)
      dir.subVectors(intercept, this.p).normalize()
    }
    this.shots.push({ p: this.p.clone(), v: dir.multiplyScalar(gunSpeed), age: 0, enemy: false })
    this.cooldown = this.spec.interval
    this.ammo--
    this.flash = 0.11
    this.emit(this.spec.gun === 1 ? 'rail' : 'gun')
  }
  updateSentries(dt) {
    for (const [i, s] of this.sentries.entries()) {
      if (s.hp <= 0) continue
      const a = this.time * patrolRate + i * pi
      patrolPoint(a, s.p)
      s.angle = -a
      s.hit = Math.max(0, s.hit - dt)
      const dist = s.p.distanceTo(this.p)
      const visible = dist < 194 && this.sector.clear(s.p, this.p)
      // Quiet, low-speed approaches escape detection until the guard is hit.
      const alarm = s.armed ? 194 : this.speed < 16 && !this.flash ? 0 : 128
      if (!this.active || !visible || dist > alarm) {
        s.armed = false
        s.rest = 1.65
        continue
      }
      s.armed = true
      s.rest -= dt
      if (s.rest <= 0) {
        const lead = this.p.clone().addScaledVector(this.velocity, Math.min(0.45, dist / 265))
        this.shots.push({ p: s.p.clone(), v: lead.sub(s.p).setLength(148), age: 0, enemy: true })
        s.rest = 2.35
        this.emit('pd')
      }
    }
    if (this.threat && !this.danger) this.emit('hot', 'Sentries tracking · Fire or break away')
    this.danger = this.threat
  }
  combat(dt) {
    const next = []
    for (const b of this.shots) {
      const before = b.p.clone()
      b.p.addScaledVector(b.v, dt)
      b.age += dt
      if (b.age > 1.7 || !this.sector.clear(before, b.p)) continue
      if (b.enemy) {
        if (b.p.distanceTo(this.p) < this.radius + 1.8) {
          this.damage(8)
          continue
        }
      } else {
        const hit = this.sentries.find((s) => s.hp > 0 && s.p.distanceTo(b.p) < 7.5)
        if (hit) {
          hit.hp = Math.max(0, hit.hp - this.spec.damage)
          hit.hit = 0.2
          hit.armed = true
          this.fx('burst', hit.p, hit.hp ? '#ffbf72' : '#ff6340', hit.hp ? 0.25 : 0.83)
          this.emit(hit.hp ? 'impact' : 'kill', hit.hp ? '' : 'Sentry disabled')
          continue
        }
      }
      next.push(b)
    }
    this.shots = next
  }
  tick(input = {}, dt = STEP) {
    if (!this.flying) return
    this.time += dt
    driftIce(this.sector.ice, this.time)
    for (const e of this.effects) e.age += dt
    this.effects = this.effects.filter((e) => e.age < e.duration)
    this.hit = Math.max(0, this.hit - dt)
    this.flash = Math.max(0, this.flash - dt)
    this.cooldown = Math.max(0, this.cooldown - dt)
    this.scanAge += dt
    if (this.active) {
      this.fly(dt, input)
      if (this.active && input.fire) this.fire()
    } else this.updateTransit(dt)
    this.updateSentries(dt)
    if (this.active) this.combat(dt)
  }
}
