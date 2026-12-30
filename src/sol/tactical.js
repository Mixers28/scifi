import { attitude } from './balance.js'
import { jets } from './inertialView.js'
import { picture, random, art } from './media.js'
import { craft } from '../craft.js'
import { flightDistance } from './flightUnits.js'
import { bounds, clamp, speed, dist, lead, rayHit, ahead, systems } from './flight.js'
import { byId } from './atlas.js'
import { aim, location } from './damage.js'
import { LiteCamera, drawObject, liveKit, drawFragment } from './lite.js'
import { yieldFor } from './campaign.js'
const { hypot, atan2, PI, min, max, sin, cos, sqrt, pow } = Math
const TAU = 2 * PI
const cyan = '#76dcff',
  orange = '#ff9a4f',
  danger = '#ff6852',
  green = '#65ecb9',
  purple = '#ca8cff'
const oreTints = ['#cadaeb', '#80dcff', '#ffbf62']
const trailColors = [cyan, orange, green, purple, cyan, danger]
const makeBuffer = () => document.createElement('canvas')
const stamps = new WeakMap()
function contactStamp(a) {
  const old = stamps.get(a)
  if (old?.revision === a.revision) return old.canvas
  const canvas = makeBuffer()
  canvas.width = canvas.height = 216
  const zero = { x: 0, y: 0, z: 0 }
  const rig = new LiteCamera(null)
  rig.camera(0, 1.413, 1000, 2050, zero, 108, 108)
  drawObject(canvas.getContext('2d'), rig, liveKit(a), zero, 1, PI, 0, a)
  stamps.set(a, { canvas, revision: a.revision })
  return canvas
}
function path(c, x, y, u, v, col, width = 1, dash = null) {
  c.lineWidth = width
  c.strokeStyle = col
  if (dash) c.setLineDash(dash)
  c.beginPath()
  c.moveTo(x, y)
  c.lineTo(u, v)
  c.stroke()
  if (dash) c.setLineDash([])
}
function ring(c, x, y, r, col, width = 1, a = 0, b = TAU, dash = null) {
  c.strokeStyle = col
  c.lineWidth = width
  if (dash) c.setLineDash(dash)
  c.beginPath()
  c.arc(x, y, r, a, b)
  c.stroke()
  if (dash) c.setLineDash([])
}
function disc(c, x, y, r, col) {
  c.fillStyle = col
  c.beginPath()
  c.arc(x, y, r, 0, TAU)
  c.fill()
}
const glows = {}
function light(c, x, y, r, col, alpha = 1) {
  if (!glows[col]) {
    const spot = makeBuffer()
    spot.width = spot.height = 144
    const p = spot.getContext('2d')
    const g = p.createRadialGradient(72, 72, 0, 72, 72, 72)
    g.addColorStop(0, col + 'f4')
    g.addColorStop(0.17, col + '91')
    g.addColorStop(0.46, col + '38')
    g.addColorStop(1, col + '00')
    p.fillStyle = g
    p.fillRect(0, 0, 144, 144)
    glows[col] = spot
  }
  const a = c.globalAlpha
  c.globalAlpha = clamp(a * alpha, 0, 1)
  c.drawImage(glows[col], x - r, y - r, 2 * r, 2 * r)
  c.globalAlpha = a
}
function label(c, t, x, y, col, size = 12, weight = 680) {
  c.font = weight + ' ' + size + 'px Oxanium, sans-serif'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.lineWidth = 3.5
  c.lineJoin = 'round'
  c.strokeStyle = '#000810d6'
  c.strokeText(t, x, y)
  c.fillStyle = col
  c.fillText(t, x, y)
}
function corners(c, x, y, r, col, pulse = 0) {
  c.save()
  c.translate(x, y)
  c.strokeStyle = col
  c.lineWidth = 1.6
  for (let i = 0; i < 4; i++) {
    c.beginPath()
    c.moveTo(-r * 0.57, -r)
    c.lineTo(-r, -r)
    c.lineTo(-r, -r * 0.57)
    c.stroke()
    c.rotate(PI / 2)
  }
  c.restore()
  if (pulse) ring(c, x, y, r + 5 + pulse * 5, col + '55')
}
function streak(c, x, y, angle, length, width, col) {
  c.save()
  c.translate(x, y)
  c.rotate(angle)
  const g = c.createLinearGradient(-length, 0, 0, 0)
  g.addColorStop(0, col + '00')
  g.addColorStop(0.77, col + 'd6')
  g.addColorStop(1, '#ffffff')
  c.fillStyle = g
  c.fillRect(-length, -width * 0.5, length, width)
  c.restore()
}
// Static orbital layer. Rebuild only on viewport change.
function backdrop(canvas, w, h, g) {
  const c = canvas.getContext('2d')
  const n = g.site
  c.fillStyle = '#02060d'
  c.fillRect(0, 0, w, h)
  const earth = n.id === 'earth' && !!assets.earth
  const bg = picture(earth ? 'earth' : 'world_galaxy')
  if (bg.naturalWidth) {
    const ratio = max(w / bg.width, h / bg.height)
    const W = ratio * bg.width,
      H = ratio * bg.height
    c.drawImage(bg, (w - W) * (earth ? 0.72 : 0.5), (h - H) * 0.5, W, H)
  }
  const shade = c.createLinearGradient(0, 0, 0, h)
  shade.addColorStop(0, '#000611ba')
  shade.addColorStop(0.48, '#01061218')
  shade.addColorStop(0.82, '#020a149a')
  shade.addColorStop(1, '#01050c')
  if (!earth) {
    const site =
      n.id === 'l1'
        ? 'earth'
        : n.group === 'belt'
          ? 'ceres'
          : n.group === 'bennu'
            ? null
            : n.id === 'luna'
              ? 'luna'
              : byId[n.group]
                ? n.group
                : n.id
    if (site) {
      const img = picture(art(site)),
        r = min(w * 0.62, h * 0.96)
      const x = w * 0.865,
        y = h * 0.74 + r * 0.57
      const ringed = site === 'saturn'
      const d = r * (ringed ? 4.76 : 2.17)
      if (img.naturalWidth) {
        light(c, x - r * 0.51, y - r * 0.8, r * 0.77, '#5794de', 0.34)
        c.save()
        c.translate(x, y)
        c.rotate(ringed ? -0.1 : -0.21)
        c.globalAlpha = 0.78
        c.drawImage(img, -d / 2, (-d * img.height) / img.width / 2, d, (d * img.height) / img.width)
        c.restore()
      }
    }
    const rng = random(n.id.length * 126 + g.grade)
    const density = n.group === 'bennu' || n.group === 'belt' || g.mine ? 1 : 0.16
    for (let i = 0; i < 161 * density; i++) {
      const rock = picture('world_rock' + (i % 4))
      if (!rock.naturalWidth) continue
      const x = rng() * w,
        y = (0.76 - (0.56 * x) / w + rng() * 0.52) * h,
        r = ((rng() ** 4 * 21 + 1) * w) / 1400
      c.globalAlpha = rng() * 0.29 + 0.05
      c.drawImage(rock, x - r, y - r, 2 * r, 2 * r)
    }
    c.globalAlpha = 1
  }
  c.fillStyle = shade
  c.fillRect(0, 0, w, h)
  c.lineWidth = 1
  const a = max(51, w / 16)
  for (let x = (w / 2) % a; x < w; x += a)
    for (let y = (h / 2) % a; y < h; y += a) {
      path(c, x - 2.6, y, x + 2.6, y, '#b6dafe29')
      path(c, x, y - 2.6, x, y + 2.6, '#b6dafe29')
    }
}
export class Plane {
  constructor(canvas, g, markers) {
    this.markers = markers
    this.canvas = canvas
    this.c = canvas.getContext('2d')
    this.background = makeBuffer()
    this.g = g
    this.effects = []
    this.particles = []
    this.trails = new Map()
    this.cursor = null
    this.shake = 0
    this.flash = 0
    this.now = 0
    this.rng = random(57453)
    this.reduced = matchMedia('(prefers-reduced-motion:reduce)').matches
  }
  resize(top, bottom) {
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight
    if (!w || !h) return
    this.w = w
    this.h = h
    this.top = top
    this.bottom = bottom
    this.dpr = min(2, window.devicePixelRatio || 1)
    this.canvas.width = w * this.dpr
    this.canvas.height = h * this.dpr
    this.cx = w * 0.5
    this.cy = (top + bottom) / 2
    this.rotate = w / (bottom - top) < 0.89
    this.factor = this.baseScale = min(
      w / ((this.rotate ? bounds.h : bounds.w) + 14),
      (bottom - top) / ((this.rotate ? bounds.w : bounds.h) + 2),
    )
    this.font = clamp(this.factor * 16, 10.5, 17)
    this.background.width = w * this.dpr
    this.background.height = h * this.dpr
    this.background.getContext('2d').scale(this.dpr, this.dpr)
    backdrop(this.background, w, h, this.g)
  }
  point(p) {
    if (this.volume) return this.volume.project(p)
    const u = this.rotate ? p.y : p.x,
      v = this.rotate ? -p.x : p.y
    return { x: this.cx + u * this.factor, y: this.cy + v * this.factor }
  }
  unproject(x, y) {
    if (this.volume) return this.volume.ground(x, y, this.g.altitude)
    const u = (x - this.cx) / this.factor,
      v = (y - this.cy) / this.factor
    return this.rotate ? { x: -v, y: u } : { x: u, y: v }
  }
  scale(p) {
    return this.volume ? clamp(this.point(p).k, 0.12, 4) : this.factor
  }
  viewAngle(a, p, velocity = false) {
    if (!this.volume) return a - (this.rotate ? PI / 2 : 0)
    const start = this.point(p)
    const end = this.point(
      velocity
        ? { x: p.x + p.vx * 0.028, y: p.y + p.vy * 0.028, z: p.z + p.vz * 0.028 }
        : { x: p.x + cos(a) * 15, y: p.y + sin(a) * 15, z: p.z },
    )
    return atan2(end.y - start.y, end.x - start.x)
  }
  pick(x, y) {
    const g = this.g
    const d = (b) => {
      const h = this.point(b)
      return h.behind ? Infinity : hypot(h.x - x, h.y - y)
    }
    const near = (g.combat ? g.alive : g.jobs.filter((b) => !b.taken))
      .filter((b) => d(b) < max(23, b.r * this.scale(b) * 1.36))
      .sort((a, b) => d(a) - d(b))[0]
    if (near) {
      if (g.combat) g.lock(near)
      else g.approach(near)
      return
    }
    if (d(g.ship) < max(18, g.ship.r * this.scale(g.ship))) {
      g.brake()
      return
    }
    const p = this.unproject(x, y)
    if (p) g.order(p.x, p.y)
  }
  fx(e) {
    const r = this.rng
    if (
      e.type === 'kill' ||
      e.type === 'impact' ||
      e.type === 'burst' ||
      e.type === 'spark' ||
      e.type === 'extract' ||
      e.type === 'shrapnel'
    ) {
      const big = e.type === 'kill',
        small = e.type === 'impact' || e.type === 'spark'
      const n = big ? 59 : small ? 5 : 13
      const size = big ? e.size : small ? 16 : 37
      const pos = small ? { x: e.at.x + (r() - 0.5) * 31, y: e.at.y + (r() - 0.5) * 30, z: e.at.z } : e.at
      for (let i = 0; i < n; i++) {
        const u = r() * TAU,
          d = (r() * 0.9 + 0.29) * (small ? 122 : big ? 217 : 179)
        const t = (r() * 0.77 + 0.23) * (small ? 0.26 : big ? 1.38 : 0.49)
        this.particles.push({
          x: pos.x,
          y: pos.y,
          z: pos.z || 0,
          vx: cos(u) * d,
          vy: sin(u) * d,
          vz: (r() - 0.5) * d,
          w: (0.61 + r() * 1.8) * (big ? 1.3 : 1),
          t,
          total: t,
          color: e.shield ? cyan : r() > 0.53 ? '#fff5b0' : '#ff7935',
        })
      }
      if (e.human && !e.shield) {
        this.flash = big ? 0.76 : 0.36
        this.shake = big ? 5 : 2
      }
      if (big) this.shake = max(this.shake, 3.8)
      this.effects.push({
        type: 'blast',
        at: pos,
        col: e.shield ? cyan : '#ff6818',
        size,
        t: 0,
        life: big ? 0.72 : small ? 0.13 : 0.3,
      })
    } else if (
      [
        'gun',
        'beam',
        'lance',
        'rail',
        'intercept',
        'droneFire',
        'blocked',
        'capture',
        'disabled',
        'flak',
      ].includes(e.type)
    ) {
      const life =
        {
          gun: 0.09,
          rail: 0.28,
          beam: 0.54,
          lance: 0.45,
          blocked: 0.75,
          capture: 1.75,
          disabled: 1.52,
          flak: 0.19,
        }[e.type] || 0.135
      this.effects.push({ ...e, t: 0, life })
      if (e.type === 'disabled') this.fx({ type: 'burst', at: e.at, human: e.human })
      if (e.type === 'beam' || e.type === 'lance' || e.type === 'rail')
        this.shake = e.type === 'rail' ? 2.9 : 4
    }
  }
  fragments() {
    const c = this.c
    const rig = this.volume || { project: (v) => ({ ...this.point(v), k: this.factor, depth: 1500 - v.z }) }
    for (const p of this.g.debris) {
      const q = p.section,
        r = this.point(p)
      if (r.behind) continue
      const w = clamp(p.size * this.scale(p), 6, 107)
      const clean = q.loot && q.hp === q.max
      const u = p.age * 1.41 + p.phase
      c.save()
      c.globalAlpha = min(1, 6 - p.age)
      const shown = this.volume?.wreckage || drawFragment(c, rig, p)?.length
      c.translate(r.x, r.y)
      c.rotate(u)
      if (!shown) {
        const h = w * (0.6 + 0.28 * cos(u * 0.87))
        c.fillStyle = q.hp ? '#a6b6c7' : '#4d4f59'
        c.fillRect(-w * 0.44, -h * 0.39, w * 0.88, h * 0.78)
        c.fillStyle = clean ? green : q.hp ? cyan : orange
        c.fillRect(-w * 0.4, -h * 0.12, w * 0.65, h * 0.22)
      }
      if (clean && !this.clean) {
        ring(c, 0, 0, w * 0.73, green, 0.99, 0, TAU, [2, 4])
        light(c, 0, 0, w, green, 0.38)
      } else if (!q.hp) light(c, 0, 0, w, orange, 0.87 * max(0, 1 - p.age * 0.41))
      c.restore()
    }
  }
  trailsAndDebris(dt) {
    const g = this.g,
      c = this.c,
      k = this.factor
    const roster = [...g.craft, ...g.drones, ...g.swarm, ...g.missiles]
    for (const a of this.trails.keys()) if (!roster.includes(a)) this.trails.delete(a)
    for (const a of roster) {
      if (a.hp <= 0 || a.wait > 0 || a.captured) continue
      const missile = !!a.from,
        drone = a.age != null
      const history = this.trails.get(a) || []
      if (!history.length || dist(a, history[history.length - 1]) >= 2) {
        history.push({ x: a.x, y: a.y, z: a.z, t: this.now })
        this.trails.set(a, history)
      }
      while (history.length && this.now - history[0].t > (missile ? 0.56 : 0.4)) history.shift()
      if (history.length < 2) continue
      const points = history.map((p) => this.point(p))
      if (points.some((p) => p.behind)) continue
      const tint = drone ? trailColors[a.kind] : a.human ? cyan : danger
      const first = points[0],
        last = points[points.length - 1]
      const line = c.createLinearGradient(first.x, first.y, last.x, last.y)
      line.addColorStop(0, tint + '00')
      line.addColorStop(1, tint + (missile ? 'd0' : '57'))
      c.strokeStyle = line
      c.lineWidth = missile ? max(1.6, k * 3.25) : 1.6
      c.beginPath()
      c.moveTo(first.x, first.y)
      for (const p of points) c.lineTo(p.x, p.y)
      c.stroke()
    }
    if (this.volume) return
    for (const b of g.rocks) {
      const { x, y } = this.point(b),
        r = b.r * k
      const img = picture('world_rock' + b.design)
      if (!b.taken && img.naturalWidth) {
        c.save()
        c.translate(x, y)
        c.rotate(-0.27 + b.id * 0.19)
        c.drawImage(img, -r * 1.14, -r * 1.14, r * 2.28, r * 2.28)
        c.restore()
      } else {
        c.globalAlpha = 0.38
        c.drawImage(img, x - r, y - r, r * 2, r * 2)
        c.globalAlpha = 1
      }
    }
  }
  flightPath(a, p, k) {
    const c = this.c,
      { stop, threat } = this.prediction
    if (p.behind || this.volume?.flier || this.volume?.watch) return
    // A chevron locked to the bow can move independently of the dashed
    // coasting track. Both are projected in 3D, even while the view rotates.
    if (this.g.direct || speed(a) > 16) {
      const pitch = a.pitch || 0,
        len = a.d * 0.62
      const n = this.point({
        x: a.x + cos(a.angle) * len * cos(pitch),
        y: a.y + sin(a.angle) * len * cos(pitch),
        z: a.z + sin(pitch) * len,
      })
      if (!n.behind) {
        c.save()
        c.translate(n.x, n.y)
        c.rotate(atan2(n.y - p.y, n.x - p.x))
        path(c, -5, -6, 1, 0, '#ecf8ffda', 2)
        path(c, -5, 6, 1, 0, '#ecf8ffda', 2)
        c.restore()
      }
    }
    const { coast, contactTrack } = this.prediction
    if (coast) {
      for (const line of [coast, contactTrack]) {
        if (!line) continue
        const color = line === coast ? '#85e3ffbd' : '#ff947da8'
        let prev = this.point(line[0])
        for (let i = 1; i < line.length; i++) {
          const next = this.point(line[i])
          if (!next.behind && !prev.behind) {
            if (i % 2) path(c, prev.x, prev.y, next.x, next.y, color, 1.5)
            if (i % 6 === 0) disc(c, next.x, next.y, 2.5, color)
          }
          prev = next
        }
      }
      if (this.volume && Math.abs(a.z) > 30) {
        const level = this.point({ ...a, z: 0 })
        if (!level.behind) {
          path(c, p.x, p.y, level.x, level.y, '#83cbf789', 1, [3, 5])
          ring(c, level.x, level.y, 5, '#83cbf789', 1)
        }
      }
    }
    if (speed(a) < 2 && !threat) return
    const d = this.point(ahead(a, { x: a.vx, y: a.vy, z: a.vz }, 2.8))
    if (!coast && !d.behind && speed(a) > 3) {
      path(c, p.x, p.y, d.x, d.y, '#96dfff91', 1.35, [6, 7])
      for (let t = 0.5; t <= 2.5; t += 0.5) {
        const v = this.point({ x: a.x + a.vx * t, y: a.y + a.vy * t, z: a.z + a.vz * t })
        if (!v.behind && hypot(v.x - p.x, v.y - p.y) > 0.5 * a.d * k)
          disc(c, v.x, v.y, Number.isInteger(t) ? 2.55 : 1.8, '#b1edffdf')
      }
    }
    const mark = this.point(stop)
    if (
      stop.complete &&
      !mark.behind &&
      stop.distance > 30 &&
      hypot(mark.x - p.x, mark.y - p.y) > max(38, 0.57 * a.d * k)
    ) {
      const { x, y } = mark
      ring(c, x, y, 9, cyan, 1.5)
      path(c, x - 13, y, x + 13, y, cyan, 1.4)
      path(c, x, y - 13, x, y + 13, cyan, 1.4)
      if (!threat && this.w >= 450)
        label(c, 'STOP  ' + stop.seconds.toFixed(1) + ' s', x, y + 23, cyan, this.font * 0.83)
    }
    if (threat?.closing > 18) {
      const h = this.point(threat)
      if (!h.behind) {
        const col = threat.seconds < 1.25 ? danger : orange
        path(c, p.x, p.y, h.x, h.y, col, 1.8, [6, 6])
        ring(c, h.x, h.y, 14, col, 2)
        corners(c, h.x, h.y, 20, col)
        label(c, 'IMPACT  ' + threat.seconds.toFixed(1) + ' s', h.x, h.y - 31, col, this.font)
      }
    }
  }
  attitudeJets() {
    const c = this.c,
      a = this.g.ship
    for (const jet of jets(a, this.g.elapsed)) {
      const p = this.point(jet.at)
      const q = this.point(ahead(jet.at, jet.dir, a.d * (0.06 + 0.07 * jet.strength)))
      if (p.behind || q.behind) continue
      const l = hypot(p.x - q.x, p.y - q.y)
      if (l < 1) continue
      light(c, p.x, p.y, l * 0.92, '#b4e6ff', 0.75)
      streak(c, p.x, p.y, atan2(p.y - q.y, p.x - q.x), l, max(2, l * 0.28), '#7dbdff')
    }
  }

  guidance() {
    const g = this.g,
      c = this.c,
      a = g.ship,
      k = this.scale(a)
    const p = this.point(a)
    const to = (p2) => path(c, p.x, p.y, p2.x, p2.y, '#6ad4ff97', 1.45, [6, 4])
    const v = this.point({ x: a.x + 1.66 * a.vx, y: a.y + 1.66 * a.vy, z: a.z + 1.66 * a.vz })
    if (this.prediction) this.flightPath(a, p, k)
    else if (speed(a) > 20) {
      path(c, p.x, p.y, v.x, v.y, '#8bdcffbe', 1, [2, 4])
      ring(c, v.x, v.y, 4, cyan)
    }
    if (g.dest && !g.dest.brake) {
      const h = this.point(g.aimPoint())
      to(h)
      if (!g.dest.target) {
        ring(c, h.x, h.y, 8, cyan)
        disc(c, h.x, h.y, 2, cyan)
        label(c, 'BURN', h.x, h.y + 21, cyan, this.font * 0.85)
      }
    }
    if (this.cursor) {
      const { x, y } = this.cursor
      ring(c, x, y, 7, '#c4f6ff90', 1)
      path(c, x - 10, y, x + 10, y, '#a4efffb5')
      path(c, x, y - 10, x, y + 10, '#a4efffb5')
    }
    if (g.combat && g.target) {
      const t = this.point(g.target)
      const cover = g.obstruction
      if (!g.rail && !t.behind) path(c, p.x, p.y, t.x, t.y, cover ? '#ff8b6a99' : '#efaa6048', 1, [4, 7])
      if (cover) {
        const b = this.point(cover)
        if (!b.behind) label(c, 'COVER', b.x, b.y, orange, this.font * 0.85)
      }
      if (g.rail) {
        const u = lead(a, g.rail.target, 935)
        const m = this.point(ahead(a, u, 1430))
        path(c, p.x, p.y, m.x, m.y, '#9bdeffdf', 1.5, [9, 3])
        light(c, p.x, p.y, 98 * k, cyan, 0.6 * (1 - g.rail.time))
      }
      for (const e of g.alive)
        if (e.charge > 0) {
          const q = this.point(e)
          const d = min(1610, ...g.rocks.map((r) => rayHit(e, e.aim, r)))
          const b = this.point(ahead(e, e.aim, d))
          const alpha = 1 - e.charge / 3.1
          path(c, q.x, q.y, b.x, b.y, '#ff382917', 14 * alpha + 3)
          path(c, q.x, q.y, b.x, b.y, '#ff5348cc', 1 + alpha * 2.25, e.charge > 1.55 ? [9, 7] : null)
          light(c, q.x, q.y, 120 * k, '#ff3824', alpha)
        }
    }
    if (g.jammed > 0) {
      const u = (a.index === 1 ? 5 : 3.55) - g.jammed
      for (let i = 0; i < 3; i++) {
        const r = k * (u * 610 - i * 68)
        if (r > 0) ring(c, p.x, p.y, r, '#cf85fc88', 1.7)
      }
    }
    if (g.marked > 0) {
      const r = (8 - g.marked) * 685 * k
      ring(c, p.x, p.y, r, '#69d9ff99', 1)
    }
  }
  drawJobs() {
    const g = this.g,
      c = this.c
    for (const b of g.jobs) {
      const { x, y, behind } = this.point(b),
        k = this.scale(b),
        r = b.r * k
      if (behind || (this.volume && this.markers && !this.markers.contains(x, y))) continue
      const active = g.job === b
      if (b.derelict && !this.volume) {
        const img = picture('foe4')
        c.save()
        c.translate(x, y)
        c.rotate(this.viewAngle(PI - attitude(b, g.elapsed)[1], b))
        if (img.naturalWidth) c.drawImage(img, -r * 1.5, -r * 1.5, r * 3, r * 3)
        c.restore()
        light(c, x, y, 53 * k, orange, 0.54)
      }
      if (b.taken) {
        label(c, 'CLEARED', x, y, green, this.font * 0.92)
        continue
      }
      const color = b.derelict ? purple : oreTints[b.quality]
      if (active) {
        ring(c, x, y, (g.range + dist(g.ship, b) - g.clearance) * k, '#82cfff5c', 1, 0, TAU, [5, 6])
        corners(c, x, y, r + 3, color)
      }
      light(c, x - r * 0.24, y - r * 0.21, r * 0.74, color, 0.52)
      const title = b.derelict
        ? 'DERELICT'
        : '+' + (yieldFor(g.site.id, b.quality) + g.ship.stats.mining) + ' ALLOY'
      label(c, title, x, y + r + max(10, k * 18), color, this.font)
      if (!b.derelict) {
        c.save()
        c.translate(x, y)
        c.rotate(PI / 4)
        c.fillStyle = '#08111eec'
        c.strokeStyle = color
        c.lineWidth = 2
        c.fillRect(-6, -6, 12, 12)
        c.strokeRect(-6, -6, 12, 12)
        c.restore()
      }
      if (b.progress > 0) ring(c, x, y, r + 7, green, 3, -PI / 2, -PI / 2 + TAU * b.progress)
      if (active && (g.status === 'Mining' || g.status === 'Docking')) {
        const from = this.point(g.ship)
        for (let i = -1; i <= 1; i++) {
          const a = bearingXY(x, y, from.x, from.y) + i * 0.69
          const t = g.elapsed * 3 + i * 1.25
          const u = x + cos(a) * (r + 14 + 3 * cos(t)),
            v = y + sin(a) * (r + 14 + 3 * cos(t))
          this.sprite(craft(1), u, v, clamp(23 * k, 11, 26), a + PI, 1)
          const b = a + sin(t) * 0.32
          const px = x + cos(b) * r * 0.69,
            py = y + sin(b) * r * 0.69
          path(c, u, v, px, py, green + '45', 4)
          path(c, u, v, px, py, green, 1.6)
          light(c, px, py, 11, green)
        }
      }
    }
  }
  sprite(img, x, y, d, a, ratio = 1) {
    const c = this.c
    if (!img.width) return
    c.save()
    c.translate(x, y)
    c.rotate(a)
    c.drawImage(img, -d / 2, (-d * ratio) / 2, d, d * ratio)
    c.restore()
  }

  drawShips() {
    const g = this.g,
      c = this.c
    for (const a of [...g.enemies, ...g.humans]) {
      if (!a.hp) continue
      const { x, y, behind } = this.point(a),
        k = this.scale(a),
        d = max(21, a.d * k)
      if (behind) continue
      const rot = this.viewAngle(a.angle, a),
        col = a.human ? cyan : danger
      const boss = a.kind === 'archon' || a.kind === 'cruiser' || a.kind === 'frigate'
      const liveImage = !a.human || a.revision
      const image = this.volume ? null : liveImage ? contactStamp(a) : a.sprite || picture('unit' + a.index)
      if (a.captured) c.globalAlpha = 0.46
      const accel = a === g.ship ? a.main : hypot(a.ax, a.ay)
      if (accel > 1 && !a.captured && !this.volume) {
        const face = a === g.ship ? rot : this.viewAngle(atan2(a.ay, a.ax), a)
        const size = clamp(accel / (a.human ? 148 : 55), 0.16, 1.9)
        const u = x - cos(face) * d * 0.32,
          v = y - sin(face) * d * 0.32
        light(c, u, v, d * 0.35 * size, col, 0.84)
        streak(c, u, v, face, d * (0.15 + 0.49 * size), 4.6 * max(0.64, k), col)
      }
      if (a.human && a.shield > 0)
        ring(c, x, y, d * 0.51, '#87dfff7d', 1.8, -PI / 2, -PI / 2 + (TAU * a.shield) / a.maxShield)
      if (!this.volume) this.sprite(image, x, y, d, rot + PI, liveImage ? 1 : 0.851)
      for (const q of a.sections) {
        if (!q.i || q.lost || q.hp / q.max > 0.66) continue
        const p = this.point(location(a, q, g.elapsed))
        if (p.behind) continue
        const r = clamp(d * 0.09, 4, 25)
        light(c, p.x, p.y, r * 1.4, orange, 0.76 + 0.21 * cos(this.now * 21 + q.i))
        c.fillStyle = '#ffe193'
        c.fillRect(p.x - 1.5, p.y - 1.5, 3, 3)
      }
      c.globalAlpha = 1
      if (a.captured) {
        label(c, 'CAPTURED', x, y, green, this.font * 0.85)
        continue
      }
      if (a.human) {
        const r = d * 0.55
        if (this.volume && d > 178) {
          ring(c, x, y, r * 0.84, '#77caff85', 1.3, rot - 0.18, rot + 0.18)
        } else {
          ring(c, x, y, r, '#6eb6df66', 1)
          ring(c, x, y, r + 3, '#77caffad', 1.4, rot - 0.53, rot + 0.53)
        }
        if (a === g.ship) {
          if (d < 179) ring(c, x, y, r + 2, '#90ccff15', 1, 0, TAU, [2, 6])
          if (g.recoil > 0) light(c, x, y, r * 1.41, '#92d8ff', g.recoil * 1.5)
        }
      }
      if (!a.human && g.marked > 0) ring(c, x, y, d * 0.62, '#56dcffac', 1, 0, TAU, [5, 6])
      const selected = g.target === a
      if (!this.volume && selected && Math.abs(a.z - g.ship.z) > 30) {
        label(
          c,
          (a.z > g.ship.z ? '↑ ' : '↓ ') + flightDistance(g, Math.abs(a.z - g.ship.z)),
          x,
          y + d * 0.49 + 27,
          cyan,
          this.font * 0.82,
        )
      }
      const r = d * (boss ? 0.435 : 0.475)
      if (selected) {
        corners(c, x, y, r + 5, orange, 0.35 + 0.35 * sin(this.now * 4))
        if (g.part && !a.disabled[g.part]) {
          const { x: sx, y: sy } = this.point(aim(a, g.part, g.elapsed))
          ring(c, sx, sy, 7, orange, 1.7)
          path(c, sx - 10, sy, sx + 10, sy, orange, 1)
          path(c, sx, sy - 10, sx, sy + 10, orange, 1)
        }
      }
      const barWidth = clamp(d * 0.78, 30, 116),
        barY = y + r + (a.human ? 13 : selected ? 10 : 4)
      if (!a.human || a.escort) {
        c.fillStyle = '#070e17'
        c.fillRect(x - barWidth / 2 - 2, barY - 1, barWidth + 4, 5)
        c.fillStyle = col
        c.fillRect(x - barWidth / 2, barY, (barWidth * a.hp) / a.max, 2.5)
      }
      if (selected || a.charge > 0 || a.escort || (a === g.ship && (g.flip || g.boosting))) {
        const msg = a.human
          ? a.escort
            ? 'ESCORT'
            : g.flip
              ? 'FLIP'
              : 'BOOST'
          : a.charge > 0
            ? 'FIRING IN ' + a.charge.toFixed(1)
            : a.name.toUpperCase()
        const yy = y - r - (a.human ? 18 : 15)
        // In a steep approach the portrait projection can put the target
        // label over a second contact. Keep its hull and health bar visible.
        const overlaps = (tx, ty) =>
          selected &&
          this.volume &&
          g.enemies.some((b) => {
            if (b === a || b.hp <= 0) return false
            const q = this.point(b)
            const reach = max(11, q.k * b.d * 0.54)
            return (
              !q.behind &&
              Math.abs(q.x - tx) < reach + this.font * msg.length * 0.32 &&
              Math.abs(q.y - ty) < reach + 10
            )
          })
        let labelX = clamp(x, 51, this.w - 51)
        let labelY = yy < this.top + 7 || (overlaps(labelX, yy) && barY + 24 < this.bottom) ? barY + 15 : yy
        if (overlaps(labelX, labelY)) {
          const half = this.font * msg.length * 0.32
          const offset = r + half + 16
          for (const tx of [x + offset, x - offset]) {
            if (tx - half < 6 || tx + half > this.w - 6 || overlaps(tx, y)) continue
            labelX = tx
            labelY = y
            break
          }
        }
        label(c, msg, labelX, labelY, a.human ? cyan : a.charge > 0 ? danger : orange, this.font * 0.93)
      }
    }
    for (const d of g.swarm) {
      const { x, y, behind } = this.point(d),
        k = this.scale(d)
      if (behind || d.life <= 0) continue
      if (!this.volume) this.sprite(craft('raider'), x, y, max(11, 23 * k), this.viewAngle(d.angle, d))
      light(c, x, y, max(9, 18 * k), danger, 0.61)
      ring(c, x, y, clamp(10 * k, 4, 12), '#ff665aaa', 1.16)
    }
    for (const d of g.drones) {
      if (d.wait > 0) continue
      const { x, y, behind } = this.point(d),
        k = this.scale(d)
      if (behind) continue
      // A distant craft is identified by its paint. At inspection distances
      // keep cockpit glass, wings and the actual port lip visible.
      if (d.craft && this.volume && d.d * k > 18) continue
      const ink = d.craft ? d.spec.color : trailColors[d.kind]
      const glow = max(4, min(16, (d.d || 18) * 1.2)) * k
      light(c, x, y, d.craft ? clamp(glow, 5, 15) : glow, ink, 0.42)
      if (d.fighter && !this.clean)
        ring(c, x, y, clamp(8 * k, 3, 9), d.craft ? ink + 'c0' : '#ffb565ae', 1.12)
      if (!this.volume) this.sprite(craft(d.kind - 1), x, y, max(12, 29 * k), this.viewAngle(d.angle, d))
    }
  }
  lifesigns() {
    const c = this.c
    for (const pod of this.g.air?.pods || []) {
      if (pod.phase === 'aboard') continue
      const ink = pod.secured ? green : orange
      const { x, y, k, behind } = this.point(pod),
        r = pod.d * (k || this.factor)
      const drone = pod.drone ? this.point(pod.drone) : null
      c.save()
      if (drone && !drone.behind) {
        const size = (drone.k || this.factor) * pod.drone.d
        if (!this.volume || size < 19) {
          light(c, drone.x, drone.y, 14, cyan, 0.72)
          c.fillStyle = cyan
          c.fillRect(drone.x - 2, drone.y - 2, 4, 4)
        }
        if (!behind && !pod.secured && !this.clean && hypot(drone.x - x, drone.y - y) > 32) {
          c.beginPath()
          c.moveTo(x, y)
          c.lineTo(drone.x, drone.y)
          c.setLineDash([4, 7])
          c.lineWidth = 1.35
          c.strokeStyle = '#90e8ff99'
          c.stroke()
          c.setLineDash([])
        }
      }
      if (!behind) {
        if (!this.volume || r < 19) {
          light(c, x, y, 18, ink, 0.68)
          c.fillStyle = ink
          c.fillRect(x - 3, y - 3, 6, 6)
        }
        if (!this.clean && r < 60) {
          const pulse = this.reduced ? 0 : (this.now * 0.85) % 1
          const radius = clamp(r * 0.74, 8, 41)
          c.globalAlpha = 1 - pulse
          ring(c, x, y, radius + pulse * 12, ink, 1.4)
          c.globalAlpha = 1
          ring(c, x, y, radius, ink, 1.5)
          c.font = '500 ' + clamp(this.font, 11, 14) + 'px Plex'
          c.textAlign = 'center'
          const str = (pod.secured ? 'SAFE ' : pod.drone ? 'SAR ' : 'SOS ') + pod.name.toUpperCase()
          const w = c.measureText(str).width + 12
          c.fillStyle = '#06101de8'
          c.fillRect(x - w / 2, y + radius + 7, w, 20)
          c.fillStyle = ink
          c.fillText(str, x, y + radius + 21)
        }
      }
      c.restore()
    }
  }
  drawWeapons() {
    const c = this.c
    for (const s of this.g.rounds) {
      const { x, y, behind } = this.point(s),
        k = this.scale(s)
      if (behind) continue
      const rot = this.viewAngle(s.angle, s, true)
      const color = s.rail ? '#89e4ff' : s.human ? '#ffbf6a' : '#ff5532'
      if (s.rail) {
        streak(c, x, y, rot, 197 * k, 15 * k, '#1c698b')
        streak(c, x, y, rot, 172 * k, max(2, k * 6), color)
        light(c, x, y, 19, cyan)
      } else {
        light(c, x, y, max(4, 8 * k), color)
      }
      streak(c, x, y, rot, s.rail ? 89 * k : max(9, 24 * k), max(1.7, 2.3 * k), color)
      disc(c, x, y, 1.16, '#fffada')
    }
    for (const m of this.g.missiles) {
      if (m.wait > 0) continue
      const { x, y, behind } = this.point(m),
        k = this.scale(m)
      if (behind) continue
      const angle = this.viewAngle(m.angle, m, true),
        color = m.human ? cyan : danger
      const d = clamp(k * 25, 11, 30)
      light(c, x, y, d, color, 0.5)
      streak(c, x, y, angle, d * 1.9, 3.8, color)
      if (!this.volume) this.sprite(craft('missile'), x, y, d, angle)
      if (!m.human && !this.clean) ring(c, x, y, d * 0.65, '#fe694e94', 1)
    }
    for (const p of this.g.flak) {
      const { x, y, behind } = this.point(p),
        k = this.scale(p)
      if (behind) continue
      if (p.fuse > 0) {
        streak(c, x, y, this.viewAngle(p.angle, p, true), 19 * k, 2.3, '#ff9944')
        continue
      }
      c.globalAlpha = 1 - p.age / 0.9
      const r = p.r * k
      for (let i = 0; i < 8; i++) {
        const u = p.angle + i * 2.39
        const rad = r * ((i % 3) + 1) * 0.16
        disc(c, x + cos(u) * rad, y + sin(u) * rad, r * (0.42 + 0.1 * sin(i)), '#4e504f59')
      }
      light(c, x, y, r * 0.92, '#ff8b38', max(0.1, 1 - p.age * 2.6))
      ring(c, x, y, r, '#ffd9a537', 1.25, 0, TAU, [1, 7])
      for (let i = 0; i < 23; i++) {
        const u = i * 0.273 + p.angle
        const rad = r * (0.7 + 0.3 * sin(u * 7))
        path(
          c,
          x + cos(u) * rad,
          y + sin(u) * rad,
          x + cos(u) * (rad - 4),
          y + sin(u) * (rad - 4),
          '#ffd381aa',
          1,
        )
      }
      c.globalAlpha = 1
    }
  }
  drawEffects(dt) {
    const c = this.c
    for (const e of this.effects) {
      e.t += dt
      const t = clamp(e.t / e.life, 0, 1),
        p = this.point(e.at),
        x = p.x,
        y = p.y
      const b = e.to && this.point(e.to),
        k = this.scale(e.at)
      if (p.behind) continue
      c.globalAlpha = 1 - t * t
      if (e.type === 'blast') {
        const r = max(12, e.size * k * (0.38 + sqrt(t)))
        light(c, x, y, r * 1.26, e.col)
        light(c, x, y, r * 0.73, '#ffd854', 1 - t)
        disc(c, x, y, r * 0.23 * (1 - t), '#fffbdd')
        if (e.size > 40) {
          ring(c, x, y, r * 0.92, '#ffffb276', 0.9)
          streak(c, x + r * 1.7, y, 0, r * 3.4, 2.1, '#ffc480')
        }
      } else if (e.type === 'gun' || e.type === 'rail' || e.type === 'flak') {
        light(c, x, y, e.type === 'rail' ? 50 : 16, e.type === 'rail' ? cyan : orange, 0.76)
      } else if (e.type === 'intercept' || e.type === 'droneFire') {
        for (let j = 0; j < 3; j++) {
          const h = clamp(t * 1.36 - j * 0.19, 0, 1)
          const u = clamp(h - 0.12, 0, 1)
          path(
            c,
            x + (b.x - x) * u,
            y + (b.y - y) * u,
            x + (b.x - x) * h,
            y + (b.y - y) * h,
            e.human || (e.type === 'droneFire' && !e.enemy) ? '#ffdd9c' : '#ff755c',
            1.6,
          )
        }
      } else if (b) {
        const col = e.human ? '#44caff' : '#ff3e1f'
        c.globalCompositeOperation = 'lighter'
        for (const [w, tail] of [
          [39, '24'],
          [17, '61'],
          [9, 'ce'],
        ])
          path(c, x, y, b.x, b.y, col + tail, max(1.4, w * (1 - t) * k))
        path(c, x, y, b.x, b.y, '#ffffff', max(1, 4.7 * k * (1 - t)))
        light(c, x, y, 105 * k, col)
        c.globalCompositeOperation = 'source-over'
      } else {
        const text =
          e.type === 'capture'
            ? 'BOARDED'
            : e.type === 'blocked'
              ? 'JAMMED'
              : e.name.toUpperCase() + (e.n > 1 ? ' · ' + e.n + ' SEVERED' : ' DOWN')
        if (!this.clean) label(c, text, x, y - 22 - t * 47, e.human ? danger : green, this.font)
      }
      c.globalAlpha = 1
    }
    this.effects = this.effects.filter((e) => e.t < e.life)
    for (const p of this.particles) {
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.z += p.vz * dt
      p.t -= dt
      const { x, y, behind } = this.point(p)
      if (behind) continue
      const u = this.point({ x: p.x - p.vx * 0.028, y: p.y - p.vy * 0.028, z: p.z - p.vz * 0.028 })
      c.globalAlpha = clamp(p.t / p.total, 0, 1)
      path(c, x, y, u.x, u.y, p.color, p.w)
    }
    c.globalAlpha = 1
    this.particles = this.particles.filter((p) => p.t > 0)
  }
  draw(dt) {
    if (!this.w) return
    this.now += dt
    this.factor = this.baseScale / (this.volume ? 1 : this.g.framing)
    const c = this.c
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    if (this.volume) {
      c.clearRect(0, 0, this.w, this.h)
      this.volume.draw(dt)
    } else c.drawImage(this.background, 0, 0, this.w, this.h)
    c.save()
    this.shake = max(0, this.shake - dt * 18)
    if (this.shake && !this.reduced)
      c.translate(this.shake * sin(this.now * 217), this.shake * cos(this.now * 264))
    this.trailsAndDebris(dt)
    this.fragments()
    if (!this.volume || this.volume.light) this.attitudeJets()
    if (!this.clean || !this.volume) {
      this.guidance()
      this.drawJobs()
      this.drawShips()
    }
    this.drawWeapons()
    this.drawEffects(dt)
    if (this.g.air?.pods.length) this.lifesigns()
    if (!this.clean && this.volume) this.markers?.draw(this)
    c.restore()
    this.flash = max(0, this.flash - dt * 2.6)
    if (this.flash && !this.reduced) {
      const g = c.createRadialGradient(this.cx, this.cy, 0, this.cx, this.cy, max(this.w, this.h) * 0.69)
      g.addColorStop(0.42, '#e8221100')
      g.addColorStop(1, '#f9392380')
      c.fillStyle = g
      c.globalAlpha = this.flash
      c.fillRect(0, 0, this.w, this.h)
      c.globalAlpha = 1
    }
  }
}
function bearingXY(x, y, u, v) {
  return atan2(v - y, u - x)
}
