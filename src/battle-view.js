import { craft } from './craft.js'
import { drones } from './fleet.js'
import { types } from './battle.js'

const TAU = 2 * Math.PI,
  PI = Math.PI
const ice = '#75dfff',
  orange = '#ff963f',
  red = '#ff4b42',
  white = '#f0f8ff'
const cos = Math.cos,
  sin = Math.sin,
  rand = Math.random
const reduce = matchMedia('(prefers-reduced-motion:reduce)')
const units = [0, 1, 2, 3].map((i) => {
  const img = new Image()
  img.src = assets['unit' + i]
  return img
})
const flagship = new Image()
flagship.src = assets.foe4
const lights = {}
function glowTexture(color) {
  if (lights[color]) return lights[color]
  const a = document.createElement('canvas')
  a.width = a.height = 96
  const c = a.getContext('2d'),
    g = c.createRadialGradient(48, 48, 0, 48, 48, 48)
  g.addColorStop(0, color)
  g.addColorStop(0.2, color + '9c')
  g.addColorStop(0.51, color + '32')
  g.addColorStop(1, color + '00')
  c.fillStyle = g
  c.fillRect(0, 0, 96, 96)
  return (lights[color] = a)
}
const loc = (a, r) => [cos(a) * r, sin(a) * r]
export class BattleView {
  constructor(canvas) {
    this.canvas = canvas
    this.c = canvas.getContext('2d')
    this.clear()
  }
  clear() {
    this.fx = []
    this.shake = 0
    this.damage = 0
    this.cursor = false
  }
  resize(g) {
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight
    g.resize(w, h)
    const r = Math.min(devicePixelRatio, 2, 2200 / Math.max(w, h))
    this.canvas.width = Math.round(w * r)
    this.canvas.height = Math.round(h * r)
    this.dpr = r
  }
  add(type, duration, props) {
    this.fx.push({ type, duration, age: 0, ...props })
  }
  event(e) {
    const boom = (s, r, col) => {
      this.add('blast', 0.48, { x: s.x, y: s.y, r, col })
      for (let i = 0; i < Math.min(64, r); i++) {
        const a = rand() * TAU,
          speed = (rand() + 0.17) * r * 6
        this.add('fragment', 0.18 + rand() * 0.58, {
          x: s.x,
          y: s.y,
          vx: cos(a) * speed,
          vy: sin(a) * speed,
          w: rand() * 2 + 0.8,
          col: i % 2 ? col : '#fff1bc',
        })
      }
    }
    const txt = (p, text, col) => this.add('label', 0.75, { x: p.x, y: p.y, text, col })
    switch (e.type) {
      case 'gun': {
        const a = e.angle
        const [x, y] = loc(a, 29)
        const len = e.hit ? Math.hypot(e.x, e.y) : 1780
        this.add('bolt', 0.117, { x, y, tx: cos(a) * len, ty: sin(a) * len, col: ice, width: 2.1 })
        break
      }
      case 'blocked':
        this.add('ripple', 0.75, { r: 470, col: drones[2].color })
        txt(e.e, '+120', drones[2].color)
        break
      case 'beam':
        this.add('bolt', 0.53, { x: e.e.x, y: e.e.y, tx: 0, ty: 0, col: red, width: 9 })
        this.shake = 12
        this.damage = 1
        boom({ x: 0, y: 0 }, 80, red)
        txt({ x: 0, y: -27 }, '−' + e.amount, '#ff7654')
        break
      case 'arc':
      case 'shot':
        this.add('bolt', 0.136, {
          x: e.from.x,
          y: e.from.y,
          tx: e.to.x,
          ty: e.to.y,
          col: e.type === 'arc' ? '#cda5ff' : orange,
          width: e.type === 'arc' ? 2 : 1.65,
        })
        break
      case 'kill':
        boom(e.e, e.e.size * 1.6, orange)
        txt(e.e, '+' + types[e.e.type].points, '#ffc083')
        if (e.e.type === 'boss') this.shake = 6
        break
      case 'spark':
        this.add('blast', 0.12, {
          x: e.e.x + (rand() - 0.5) * 19,
          y: e.e.y + (rand() - 0.5) * 23,
          r: 9,
          col: '#ffbd5b',
        })
        break
      case 'breach':
        this.shake = 8
        this.damage = 0.72
        boom(e.e, e.e.size * 2.1, red)
        txt(e.e, '−' + e.amount, '#ff695c')
        break
      case 'launch':
        this.add('ripple', 1.4, { r: [180, 123, 920, 920][e.n], col: drones[e.n].color })
        break
      case 'arrive':
        if (e.e.type !== 'missile')
          this.add('warp', 0.36, { x: e.e.x, y: e.e.y, r: e.e.size * 1.7, col: red })
        break
      case 'defeat':
        boom({ x: 0, y: 0 }, 148, orange)
        this.shake = 16
        break
    }
  }
  draw(g, dt) {
    const c = this.c,
      w = this.canvas.width,
      h = this.canvas.height,
      t = g.time
    const jam = g.orders[2].active > 0,
      mark = g.orders[3].active > 0
    const glow = (x, y, r, col, a = 1, ry = r) => {
      if (a <= 0 || r <= 0) return
      c.save()
      c.globalCompositeOperation = 'lighter'
      c.globalAlpha *= a
      c.drawImage(glowTexture(col), x - r, y - ry, r * 2, ry * 2)
      c.restore()
    }
    const line = (x, y, tx, ty, col, size = 1, a = 1) => {
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(tx, ty)
      c.lineWidth = size
      c.strokeStyle = col
      c.globalAlpha = a
      c.stroke()
      c.globalAlpha = 1
    }
    const arc = (x, y, r, col, size = 1, a = 1, from = 0, to = TAU) => {
      c.beginPath()
      c.arc(x, y, r, from, to)
      c.strokeStyle = col
      c.lineWidth = size
      c.globalAlpha = a
      c.stroke()
      c.globalAlpha = 1
    }
    const label = (x, y, s, col, a = 1, size = 15) => {
      c.save()
      c.fillStyle = col
      c.globalAlpha = a
      c.font = '700 ' + size + 'px Oxanium,sans-serif'
      c.textAlign = 'center'
      c.shadowColor = '#000'
      c.shadowBlur = 4
      c.fillText(s, x, y)
      c.restore()
    }
    const brackets = (x, y, r, col, a = 0.9) => {
      for (const k of [-1, 1])
        for (const s of [-1, 1]) {
          line(x + k * r, y + s * r, x + k * r, y + s * r * 0.64, col, 1.6, a)
          line(x + k * r, y + s * r, x + k * r * 0.64, y + s * r, col, 1.6, a)
        }
    }
    c.resetTransform()
    c.imageSmoothingQuality = 'high'
    c.clearRect(0, 0, w, h)
    c.translate(w / 2, h / 2)
    c.scale(this.dpr * g.scale, this.dpr * g.scale)
    if (this.shake > 0 && !reduce.matches)
      c.translate((rand() - 0.5) * this.shake, (rand() - 0.5) * this.shake)
    this.shake = Math.max(this.shake - dt * 24, 0)
    this.damage = Math.max(this.damage - dt * 1.66, 0)

    // Graduated reference circles on the carrier plane.
    c.setLineDash([2.5, 8])
    arc(0, 0, 222, ice, 1, 0.19)
    c.setLineDash([])
    arc(0, 0, 108, '#9bdefc', 1, 0.23)
    for (let i = 0; i < 48; i++) {
      const a = (TAU * i) / 48
      line(...loc(a, 109), ...loc(a, i % 6 === 0 ? 118 : 112), '#a0def7', 1, 0.45)
    }
    for (let i = 0; i < 4; i++) {
      const a = 0.25 + PI * 0.5 * i
      arc(0, 0, 104, ice, 1.7, 0.43, a, a + 0.47)
      arc(0, 0, 222, ice, 1.5, 0.19, a + 0.5, a + 0.56)
    }
    if (mark) {
      c.save()
      c.rotate((t * 1.9) % TAU)
      for (let i = 1; i < 18; i++) arc(0, 0, i * 30, ice, 1, 0.24, -0.5, 0)
      line(0, 0, 530, 0, ice, 1.7, 0.47)
      c.restore()
    }
    if (jam) {
      for (let j = 0; j < 3; j++) {
        const u = (t * 0.51 + j / 3) % 1
        arc(0, 0, u * 495, drones[2].color, 2, 0.64 * (1 - u))
      }
    }
    const target = g.auto || this.cursor ? g.target() : null
    if (target) g.angle = Math.atan2(target.y, target.x)
    if ((target || this.cursor) && !g.locked) {
      c.setLineDash([5, 6])
      line(...loc(g.angle, 74), target?.x ?? g.aim.x, target?.y ?? g.aim.y, ice, 1.1, 0.48)
      c.setLineDash([])
    }
    // Warning sweeps show the location of new attackers.
    for (const next of g.queue) {
      if (next.at - g.waveTime > 0.94) break
      const a = next.bearing
      const margin = next.type === 'boss' ? 60 : 0
      const len = Math.min((g.rx - margin) / Math.abs(cos(a)), (g.ry - margin) / Math.abs(sin(a)))
      c.save()
      c.translate(...loc(a, len))
      c.rotate(a)
      for (let i = 0; i < 2; i++) {
        const x = 10 * i - 6
        const alpha = (1 - (next.at - g.waveTime)) * 0.82
        line(x, -9, x - 7, 0, red, 2.7, alpha)
        line(x - 7, 0, x, 9, red, 2.7, alpha)
      }
      c.restore()
    }

    for (const e of g.ships) {
      const r = e.size,
        a = e.angle,
        rock = e.type === 'missile'
      const x = e.x,
        y = e.y
      const big = e.type === 'boss' || e.type === 'bomber'
      const start = Math.min(1, 0.26 + (t - e.born) * 5)
      c.save()
      if (e.charging) {
        const u = 1 - e.beam / 2.6
        c.setLineDash([10, 5])
        line(0, 0, x, y, red, 2 + 3 * u, 0.63 + 0.28 * sin(t * 24))
        c.setLineDash([])
        arc(x, y, r + 7, red, 3, 0.93, -PI * 0.5, TAU * u - PI * 0.5)
        glow(x + r * 0.62 * cos(a), y + r * 0.62 * sin(a), 19 + u * 55, red)
      }
      c.translate(x, y)
      c.scale(start, start)
      c.rotate(a)
      glow(-r * 0.35, 0, 2.12 * r, red, 0.29)
      const trail = rock ? 54 : r * 1.37
      const grad = c.createLinearGradient(-r * 0.52, 0, -r - trail, 0)
      grad.addColorStop(0, '#fff2c1')
      grad.addColorStop(0.26, '#ff562a')
      grad.addColorStop(1, '#f00a0600')
      const capital = e.type === 'boss'
      for (const k of rock ? [0] : capital ? [-1.57, -0.68, 0, 0.68, 1.57] : [-1, 1]) {
        const yp = k * r * (big ? 0.47 : 0.32)
        c.fillStyle = grad
        const shift = capital && Math.abs(k) > 1 ? 0.19 * r : 0
        c.fillRect(-r - trail + shift, yp - r * 0.09, r * 0.48 + trail, r * 0.18)
        glow(-r + shift, yp, r * 0.93, red, 0.96, r * 0.5)
      }
      if (capital) {
        c.save()
        c.rotate(PI)
        c.drawImage(flagship, -r * 1.18, -r * 1.18, r * 2.36, r * 2.36)
        c.restore()
      } else c.drawImage(craft(e.type), -r * 1.22, -r * 1.22, r * 2.44, r * 2.44)
      if (e.flash > 0) glow(0, 0, r * 1.7, '#ffdeae', e.flash * 8)
      if (jam) glow(0, 0, r * 1.34, drones[2].color, 0.74)
      c.restore()
      if (!rock) {
        const limit = r + 6
        arc(x, y, limit, red, 1.4, 0.75, a + PI - 0.68, a + PI + 0.68)
        if (big || e.hp < e.max) {
          const wd = big ? r * 1.94 : 34,
            b = y - r - 12
          c.fillStyle = '#1e161a'
          c.fillRect(x - wd / 2, b, wd, 4)
          c.fillStyle = red
          c.fillRect(x - wd / 2, b, (wd * e.hp) / e.max, 3.1)
          if (e.type === 'boss') label(x, b - 7, 'DREADNOUGHT', '#ff9386', 1, 14)
        }
      }
      if (mark || target === e) brackets(x, y, r + 4, target === e ? white : ice, target === e ? 0.98 : 0.7)
    }

    const R = [200, 201, 222, 198][g.index]
    if (g.phase !== 'defeat') {
      c.save()
      c.rotate(reduce.matches ? 0 : sin(t * 0.31) * 0.06)
      if (!reduce.matches && g.wave === 0 && t < 1.3) {
        const u = Math.pow(1 - t / 1.3, 3)
        c.scale(1 + 1.44 * u, 1 + 1.44 * u)
        c.rotate(-0.13 * u)
        glow(85, -24, 85, '#39aaff', u)
      }
      glow(-6, 2, 134, '#59bcff', 0.13)
      c.drawImage(units[g.index], -R / 2, (-R * 200) / 470, R, (R * 400) / 470)
      if (g.upgrades.includes('armor')) {
        c.rotate(-0.29)
        for (let i = 0; i < 5; i++)
          for (const k of [-1, 1]) {
            const x = -52 + i * 25
            line(x - 1, k * 11, x + 10, k * 11, '#223546', 7)
            line(x, k * 11, x + 9, k * 11, '#b1c1cd', 4)
            line(x, k * 11, x + 3, k * 11, orange, 3)
          }
      }
      c.restore()
      if (g.orders[1].active > 0) {
        const col = drones[1].color
        glow(0, 0, 123, col, 0.22)
        arc(0, 0, 99, col, 2, 0.56)
      }
      if (g.locked) {
        arc(0, 0, 107, red, 4, 0.86, -PI * 0.5, (TAU * g.heat) / 100 - PI * 0.5)
        label(0, -125, 'COOLING', '#ff9974', 1, 17)
      } else if (g.heat > 0) {
        const seg = (g.heat * PI) / 100
        arc(0, 0, 100, g.heat > 74 ? red : orange, 3, 0.92, PI * 0.5 - seg, PI * 0.5 + seg)
      }
      const a = g.angle
      c.save()
      c.rotate(a)
      const col = g.locked ? red : g.upgrades.includes('arc') ? '#cda5ff' : ice
      c.fillStyle = '#07111b'
      c.beginPath()
      c.arc(0, 0, 13, 0, TAU)
      c.fill()
      arc(0, 0, 12, '#99aabb', 1.9)
      arc(0, 0, 8, '#455869', 4)
      arc(0, 0, 5, col, 1.8)
      if (g.upgrades.includes('burst')) {
        line(11, 0, 32, 0, '#151e29', 6)
        line(11, 0, 32, 0, orange, 2)
      }
      for (const s of [-1, 1]) {
        line(6, s * 4, 27, s * 4, '#101a22', 5)
        line(6, s * 4, 27, s * 4, white, 2.6)
        line(24, s * 4, 29, s * 4, col, 3.6)
      }
      glow(27, 0, 17, col, 0.65)
      arc(0, 0, 106, col, 3, 0.97, -0.09, 0.09)
      line(109, -4, 115, 0, col, 2)
      line(115, 0, 109, 4, col, 2)
      c.restore()
    }
    for (const b of g.bots) {
      const col = drones[b.n].color
      if (b.n === 1 && !b.home) {
        line(b.x, b.y, b.x * 0.4, b.y * 0.4, col, 5, 0.22)
        line(b.x, b.y, b.x * 0.4, b.y * 0.4, white, 1, 0.82)
      }
      c.save()
      c.translate(b.x, b.y)
      c.rotate(b.angle)
      const grad = c.createLinearGradient(-55, 0, -6, 0)
      grad.addColorStop(0, col + '00')
      grad.addColorStop(1, col)
      c.fillStyle = grad
      c.fillRect(-55, -1.2, 49, 2.4)
      glow(-10, 0, 17, col, 0.85)
      c.drawImage(craft(b.n), -15, -15, 30, 30)
      c.restore()
    }
    for (const f of this.fx) {
      const u = f.age / f.duration,
        a = 1 - u
      const { x, y, r, col } = f
      switch (f.type) {
        case 'bolt':
          line(x, y, f.tx, f.ty, col, f.width * 4, 0.25 * a)
          line(x, y, f.tx, f.ty, col, f.width * 1.9, 0.88 * a)
          line(x, y, f.tx, f.ty, white, f.width * 0.9, a)
          glow(x, y, 25, col, a)
          glow(f.tx, f.ty, 24, col, a)
          break
        case 'fragment': {
          const t0 = f.age * (1 - u * 0.48),
            x1 = x + f.vx * t0,
            y1 = y + f.vy * t0
          line(x1, y1, x1 - f.vx * 0.034 * a, y1 - f.vy * 0.034 * a, col, f.w * a + 0.3, a)
          break
        }
        case 'blast':
          glow(x, y, r * 2.4, col, 0.93 * a)
          glow(x, y, r * 1.17, '#fff3b6', a)
          glow(x, y, r * 3.7, col, 0.66 * a, r * 0.12 * a)
          arc(x, y, (1 - a * a) * r * 1.64, col, 1.4, a)
          break
        case 'warp':
          arc(x, y, r * (0.4 + u), col, 2, a)
          glow(x, y, r * 2.1, col, 0.65 * a, r * 0.32)
          break
        case 'ripple':
          arc(0, 0, r * u, col, 3, a * 0.89)
          break
        case 'label':
          label(x, y - 12 - u * 37, f.text, col, Math.min(1, a * 2.5), 17)
          break
      }
      f.age += dt
    }
    this.fx = this.fx.filter((f) => f.age < f.duration)
    if (this.cursor && !g.auto && g.phase === 'active') {
      const { x, y } = g.aim
      const color = g.locked ? red : white
      arc(x, y, 12, color, 1.6, 0.91)
      for (let i = 0; i < 4; i++) {
        const a = PI * 0.5 * i
        line(x + cos(a) * 9, y + sin(a) * 9, x + cos(a) * 18, y + sin(a) * 18, color, 1.8)
      }
      c.fillStyle = color
      c.fillRect(x - 1, y - 1, 2, 2)
    }
    if (this.damage > 0) {
      const grad = c.createRadialGradient(0, 0, 130, 0, 0, Math.max(g.width, g.height) * 0.61)
      grad.addColorStop(0, '#ff3b2000')
      grad.addColorStop(1, '#ff1900')
      c.globalAlpha = this.damage * 0.73
      c.fillStyle = grad
      c.fillRect(-g.width / 2, -g.height / 2, g.width, g.height)
      c.globalAlpha = 1
    }
  }
}
