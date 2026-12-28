import { fleet, drones } from './fleet.js'

const TAU = Math.PI * 2
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
export const STEP = 1 / 60
export const types = {
  scout: { hp: 54, speed: 53, size: 16, hit: 110, points: 100 },
  raider: { hp: 110, speed: 40, size: 22, hit: 165, points: 180 },
  bomber: { hp: 196, speed: 28, size: 28, hit: 260, points: 320, cadence: 3.9 },
  boss: { hp: 1800, speed: 32, size: 64, hit: 500, points: 1800, cadence: 2.4 },
  missile: { hp: 22, speed: 95, size: 9, hit: 85, points: 35 },
}
export function nearest(list, p, valid = () => true) {
  let value = Infinity,
    best = null
  for (const e of list) {
    if (e.hp <= 0 || !valid(e)) continue
    const d = dist(p, e) - e.size
    if (d < value) {
      value = d
      best = e
    }
  }
  return best
}
// All positions are relative to the carrier. Hit tests use a single game-plane unit system.
export class Battle {
  constructor(ship = 0, hard = false, seed = 931) {
    this.index = ship
    this.ship = fleet[ship]
    this.hard = hard
    this.seed = seed
    this.resize(1280, 720)
    this.time = 0
    this.phase = 'active'
    this.wave = 0
    this.kills = this.score = this.launches = this.shots = this.hits = 0
    this.maxHull = this.hull = this.ship.hull
    this.heat = 0
    this.locked = false
    this.fireTimer = 0
    this.angle = -0.5
    this.priority = null
    this.aim = { x: 0, y: 0 }
    this.firing = false
    this.auto = false
    this.ships = []
    this.bots = []
    this.effects = []
    this.orders = drones.map(() => ({ active: 0, cool: 0, total: 0 }))
    this.draft = []
    this.upgrades = []
    this.nextId = 0
    this.center = { x: 0, y: 0 }
    this.strikeSize = ship === 2 ? 5 : 3
    this.coolant = this.ship.heat
    this.gun = this.ship.damage
    this.cycle = this.ship.cycle
    this.resetWave()
  }
  random() {
    this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0
    return this.seed / 4294967296
  }
  resize(w, h) {
    const scale = Math.min(w, h) / 760
    const oldRX = this.rx,
      oldRY = this.ry
    this.width = w / scale
    this.height = h / scale
    this.scale = scale
    // Keep new arrivals and their health bars outside the order buttons and HUD.
    this.rx = Math.min(740, this.width * 0.5 - 34)
    const room = Math.max(160, (0.15 * h + 32) / scale)
    this.ry = Math.max(160, Math.min(690, this.height * 0.5 - room))
    for (const s of [...(this.ships || []), ...(this.bots || [])]) {
      s.x *= this.rx / oldRX
      s.y *= this.ry / oldRY
    }
  }
  event(type, props = {}) {
    this.effects.push({ type, ...props })
  }
  drain() {
    const next = this.effects
    this.effects = []
    return next
  }
  resetWave() {
    this.phase = 'active'
    this.heat = this.fireTimer = 0
    this.locked = false
    this.waveTime = 0
    this.bots.length = 0
    this.priority = null
    for (const o of this.orders) o.active = o.cool = 0
    this.queue = []
    const spawn = (at, type, bearing = this.random() * TAU) => this.queue.push({ at, type, bearing })
    if (this.wave === 0) {
      spawn(0.35, 'scout', -0.48)
      spawn(1.5, 'scout', 2.95)
      spawn(3, 'raider', 0.6)
      for (let i = 0; i < 12; i++) {
        const t = 5 + i * 1.35
        spawn(t, i % 3 === 1 ? 'raider' : 'scout')
        if (i === 2 || i === 6 || i === 11) spawn(t + 0.28, 'scout')
      }
    } else if (this.wave === 1) {
      spawn(0.2, 'bomber', 3.4)
      spawn(0.8, 'scout', 0.24)
      for (let i = 0; i < 19; i++) {
        const t = 2 + i * 1.12
        spawn(t, ['raider', 'scout', 'bomber', 'raider', 'scout'][i % 5])
        if (i % 3 === 0) spawn(t + 0.1, 'scout')
      }
      spawn(22, 'bomber', -0.2)
    } else {
      spawn(12.5, 'boss', -0.24)
      for (let i = 0; i < 22; i++) {
        spawn(0.35 + i * 0.96, ['raider', 'scout', 'scout', 'bomber', 'raider', 'scout'][i % 6])
        if (i % 4 === 2) spawn(0.45 + i * 0.96, 'raider')
      }
    }
    if (this.hard) for (let i = 0; i < 6; i++) spawn(3.6 + i * 3.2, 'raider')
    this.queue.sort((a, b) => a.at - b.at)
    this.event('wave')
  }
  spawn({ type, bearing }, origin) {
    const spec = types[type]
    let x = Math.cos(bearing),
      y = Math.sin(bearing)
    const margin = type === 'boss' ? 60 : 0
    const len = Math.min((this.rx - margin) / Math.abs(x), (this.ry - margin) / Math.abs(y))
    x = origin?.x ?? x * len
    y = origin?.y ?? y * len
    const hp = spec.hp * (this.hard ? 1.36 : 1)
    const e = {
      id: this.nextId++,
      x,
      y,
      type,
      hp,
      max: hp,
      size: spec.size,
      flash: 0,
      born: this.time,
      angle: Math.atan2(-y, -x),
      spin: this.random() > 0.5 ? 1 : -1,
      shot: 1.25,
      beam: 7,
      speed: spec.speed * (this.hard ? 1.23 : 1) * clamp(Math.hypot(x, y) / 460, 0.75, 1.42),
    }
    this.ships.push(e)
    this.event('arrive', { e })
    return e
  }
  command(n) {
    const o = this.orders[n]
    if (this.phase !== 'active' || !o || o.cool > 0) return false
    if (n === 1 && this.hull >= this.maxHull) {
      this.event('full')
      return false
    }
    o.active = drones[n].time + (n === 2 && this.index === 1 ? 2 : 0)
    o.total = o.cool = o.active + this.cycle * (n === 1 ? 1.2 : 1)
    this.launches++
    const count = n === 0 ? this.strikeSize : n === 1 ? 2 : 1
    for (let i = 0; i < count; i++) {
      const t = (TAU * i) / count + n * 0.92 + this.time
      this.bots.push({ n, x: 0, y: 0, t, angle: t, fire: i * 0.16, life: 0, slot: i })
    }
    this.event('launch', { n })
    return true
  }
  damage(e, amount) {
    if (!e || e.hp <= 0) return
    e.hp -= amount * (this.orders[3].active > 0 ? 2 : 1)
    e.flash = 0.1
    if (e.hp <= 0) {
      this.kills += e.type !== 'missile' ? 1 : 0
      this.score += types[e.type].points
      this.event('kill', { e })
    } else this.event('spark', { e })
  }
  target() {
    if (this.auto) return nearest(this.ships, this.center)
    const pick = nearest(this.ships, this.aim)
    if (!pick) return null
    // Prefer the hull under the reticle. A shot aimed past a ship can also hit it.
    if (dist(pick, this.aim) < pick.size + 42) return pick
    const len = Math.hypot(this.aim.x, this.aim.y)
    if (len < 5) return null
    const x = this.aim.x / len,
      y = this.aim.y / len
    return nearest(
      this.ships,
      this.center,
      (e) => e.x * x + e.y * y > 0 && Math.abs(x * e.y - y * e.x) < e.size + 3,
    )
  }
  updateGun(dt) {
    this.fireTimer = Math.max(0, this.fireTimer - dt)
    if (this.locked || !(this.firing || this.auto)) {
      this.heat = Math.max(0, this.heat - (this.locked ? 39 : 54) * dt)
      if (this.heat === 0) this.locked = false
      return
    }
    const target = this.target()
    this.priority = this.firing && !this.auto ? target : null
    if (this.auto && !target) {
      this.heat = Math.max(0, this.heat - 54 * dt)
      return
    }
    const end = target || this.aim
    this.angle = Math.atan2(end.y, end.x)
    if (this.fireTimer > 0) return
    this.fireTimer = (this.auto ? Math.max(0.233, this.ship.damage / 85) : 0.1) - 0.00001
    this.shots++
    this.event('gun', { angle: this.angle, hit: target, x: end.x, y: end.y })
    if (target) {
      this.hits++
      this.damage(target, this.gun)
      if (this.upgrades.includes('arc')) {
        const other = nearest(this.ships, target, (t) => t !== target)
        if (other) {
          this.damage(other, this.gun * 0.7)
          this.event('arc', { from: target, to: other })
        }
      }
    }
    this.heat = clamp(this.heat + 3.8 * this.coolant, 0, 100)
    if (this.heat >= 100) {
      this.locked = true
      this.event('hot')
    }
  }
  updateBots(dt) {
    for (const o of this.orders) {
      o.active = Math.max(0, o.active - dt)
      o.cool = Math.max(0, o.cool - dt)
    }
    if (this.orders[1].active > 0)
      this.hull = Math.min(this.maxHull, this.hull + dt * (this.index === 1 ? 110 : 55))
    for (const d of this.bots) {
      const returning = this.orders[d.n].active <= 0
      d.life += dt
      d.fire -= dt
      const e =
        !returning && d.n === 0
          ? this.firing && this.priority?.hp > 0
            ? this.priority
            : nearest(this.ships, d)
          : null
      const radius = returning ? 0 : e ? 60 : [134, 86, 122, 170][d.n]
      const t = d.t + d.life * (d.n % 2 ? -1 : 1) * (e ? 2.1 : 1.3)
      const dx = (e?.x || 0) + Math.cos(t) * radius - d.x,
        dy = (e?.y || 0) + Math.sin(t) * radius - d.y
      const f = Math.min(1, (dt * clamp(Math.hypot(dx, dy) * 9, 140, 310)) / (Math.hypot(dx, dy) || 1))
      d.x += dx * f
      d.y += dy * f
      if (returning && Math.hypot(d.x, d.y) < 24) d.home = true
      d.angle = Math.atan2(dy, dx)
      if (e && dist(d, e) < 212) {
        d.angle = Math.atan2(e.y - d.y, e.x - d.x)
        if (d.fire <= 0) {
          d.fire = 0.33
          this.damage(e, 14)
          this.event('shot', { from: d, to: e })
        }
      }
    }
    this.bots = this.bots.filter((b) => !b.home)
  }
  advance(e, dt) {
    if (e.hp <= 0) return
    const r = Math.hypot(e.x, e.y)
    const a = Math.atan2(-e.y, -e.x)
    const spec = types[e.type]
    const boss = e.type === 'boss'
    const age = this.time - e.born
    const cut = this.orders[2].active > 0 ? 0.19 : 1
    const step = dt * cut
    const stand = boss ? Math.max(155, Math.min(270, this.rx * 0.75, this.ry - 42)) : 145
    if (boss) {
      e.beam -= dt
      if (e.beam <= 2.6 && !e.charging) {
        e.charging = true
        this.event('charging', { e })
      }
      if (e.charging && (this.orders[2].active > 0 || e.beam <= 0)) {
        if (this.orders[2].active > 0) {
          this.event('blocked', { e })
          this.score += 120
        } else {
          this.hull = Math.max(0, this.hull - 195)
          this.event('beam', { e, amount: 195 })
        }
        e.charging = false
        e.beam = 8.5
      }
    }
    if (spec.cadence) {
      e.shot -= step
      if (e.shot <= 0) {
        const launch = (angle) =>
          this.spawn(
            { type: 'missile' },
            { x: e.x + Math.cos(angle) * e.size, y: e.y + Math.sin(angle) * e.size },
          )
        launch(a - 0.92)
        if (boss) launch(a + 0.92)
        e.shot = spec.cadence
      }
    }
    if (spec.cadence && r <= stand) {
      const rot = e.spin * step * (boss ? 0.17 : 0.26)
      e.x = stand * Math.cos(a + rot + Math.PI)
      e.y = stand * Math.sin(a + rot + Math.PI)
      e.angle = a + rot
    } else {
      const slip = e.type === 'missile' ? 0 : Math.sin(age * 1.45 + e.id) * 0.25 * e.spin
      e.angle = a + slip
      e.x += Math.cos(e.angle) * e.speed * step
      e.y += Math.sin(e.angle) * e.speed * step
    }
    const edge = boss ? 40 : 0
    e.x = clamp(e.x, -this.rx + edge, this.rx - edge)
    e.y = clamp(e.y, -this.ry + edge, this.ry - edge)
    e.flash = Math.max(0, e.flash - dt)
    if (r <= 52 + e.size * 0.65 && !spec.cadence) {
      e.hp = 0
      this.hull = Math.max(0, this.hull - spec.hit)
      this.event('breach', { e, amount: spec.hit })
    }
  }
  tick(dt) {
    if (this.phase !== 'active') return
    this.time += dt
    this.waveTime += dt
    while (this.queue[0]?.at <= this.waveTime) this.spawn(this.queue.shift())
    this.updateGun(dt)
    this.updateBots(dt)
    for (const s of this.ships) this.advance(s, dt)
    this.ships = this.ships.filter((s) => s.hp > 0)
    if (this.hull <= 0) {
      this.phase = 'defeat'
      this.event('defeat')
    } else if (!this.queue.length && !this.ships.length) {
      this.score += 500
      if (this.wave === 2) {
        this.phase = 'victory'
        this.score += Math.round((this.hull / this.maxHull) * 1000)
        this.event('victory')
      } else {
        this.phase = 'refit'
        this.draft = this.wave === 0 ? ['burst', 'armor', 'wing'] : ['cool', 'fast', 'arc']
        this.event('refit')
      }
    }
    if (this.phase !== 'active') this.auto = this.firing = false
  }
  refit(id) {
    if (this.phase !== 'refit' || !this.draft.includes(id)) return false
    this.upgrades.push(id)
    if (id === 'burst') this.gun *= 1.4
    if (id === 'armor') {
      this.maxHull += 400
      this.hull = Math.min(this.maxHull, this.hull + 700)
    }
    if (id === 'wing') this.strikeSize += 2
    if (id === 'cool') this.coolant *= 0.5
    if (id === 'fast') this.cycle *= 0.7
    this.draft = []
    this.wave++
    this.resetWave()
    return true
  }
}
