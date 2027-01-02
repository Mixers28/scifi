import { contacts, home, clamp } from './sector.js'

export const meters = (n) => (n >= 1000 ? (n / 1000).toFixed(2) + ' km' : Math.round(n) + ' m')
export const known = (g, c) => c === home || g.found.has(c.id)
export const nameOf = (g, c) => (known(g, c) ? c.name : 'Unidentified signal')

export function instruments(screen, g, view) {
  const ctx = screen.getContext('2d')
  let w, h
  const line = (a, b, x, y) => {
    ctx.beginPath()
    ctx.moveTo(a, b)
    ctx.lineTo(x, y)
    ctx.stroke()
  }
  const circle = (x, y, r, start = 0, end = 2 * Math.PI) => {
    ctx.beginPath()
    ctx.arc(x, y, r, start, end)
    ctx.stroke()
  }
  function marker(obj, label, color, primary, enemy = false) {
    const a = view.project(obj.p)
    const dx = a.x - w / 2,
      dy = a.y - h / 2
    const limitX = w / 2 - 41,
      limitY = Math.max(32, h / 2 - (w < 685 ? 140 : 117))
    const on = a.front && Math.abs(dx) < limitX && Math.abs(dy) < limitY
    ctx.save()
    ctx.lineWidth = primary ? 2 : 1.35
    ctx.strokeStyle = ctx.fillStyle = color
    ctx.shadowColor = '#020815'
    ctx.shadowBlur = 4
    if (!on) {
      if (primary || (enemy && obj.armed)) {
        const angle = Math.atan2(dy, dx || 0.01)
        const r = Math.min(limitX / Math.abs(Math.cos(angle)), limitY / Math.abs(Math.sin(angle)))
        ctx.translate(w / 2 + Math.cos(angle) * r, h / 2 + Math.sin(angle) * r)
        ctx.rotate(angle)
        ctx.beginPath()
        ctx.moveTo(9, 0)
        ctx.lineTo(-6, -7)
        ctx.lineTo(-2, 0)
        ctx.lineTo(-6, 7)
        ctx.closePath()
        ctx.fill()
      }
    } else {
      const near = primary && obj !== home && g.distance < 46
      const r = clamp(5 * a.scale, primary ? 14 : 8, near ? h * 0.113 : primary ? 36 : 18)
      ctx.translate(a.x, a.y)
      if (enemy) {
        for (const s of [-1, 1]) {
          line(s * r, -r, s * r, r)
          line(s * r, r, s * r * 0.6, r)
          line(s * r, -r, s * r * 0.6, -r)
        }
        ctx.fillRect(-r, r + 5, (2 * r * obj.hp) / 26, 2)
      } else {
        if (!near) {
          ctx.save()
          ctx.rotate(Math.PI / 4)
          ctx.strokeRect(-r * 0.61, -r * 0.61, r * 1.22, r * 1.22)
          ctx.restore()
        }
        if (primary) {
          const angle = near ? Math.PI * 0.25 : 0
          for (let i = 0; i < 4; i++)
            circle(0, 0, r + 5, angle + (i * Math.PI) / 2 - 0.25, angle + (i * Math.PI) / 2 + 0.25)
        }
      }
      if (label) {
        ctx.textAlign = 'center'
        ctx.font = '600 ' + (w < 600 ? 10 : 12) + 'px Plex,monospace'
        const x =
          clamp(a.x, ctx.measureText(label).width / 2 + 8, w - ctx.measureText(label).width / 2 - 8) - a.x
        const y = -r - 14
        ctx.lineWidth = 3
        ctx.strokeStyle = '#07101bd6'
        ctx.strokeText(label, x, y)
        ctx.fillText(label, x, y)
      }
    }
    ctx.restore()
  }
  function scope() {
    const r = Math.min(62, h * 0.1)
    const x = w - r - 38,
      y = 112 + r
    ctx.fillStyle = '#06101c8a'
    ctx.beginPath()
    ctx.arc(x, y, r, 0, 2 * Math.PI)
    ctx.fill()
    ctx.strokeStyle = '#a7c5da55'
    ctx.lineWidth = 1
    circle(x, y, r)
    circle(x, y, r * 0.5)
    line(x - r, y, x + r, y)
    line(x, y - r, x, y + r)
    ctx.fillStyle = '#d7e5f8'
    ctx.beginPath()
    ctx.moveTo(x, y - 5)
    ctx.lineTo(x - 3, y + 3)
    ctx.lineTo(x + 3, y + 3)
    ctx.fill()
    for (const o of [...g.available, home, ...g.sentries]) {
      if (o.hp === 0) continue
      const p = o.p.clone().sub(g.p)
      const k = r / Math.max(510, p.length() * 1.08)
      const a = x + (p.x * Math.cos(g.yaw) + p.z * Math.sin(g.yaw)) * k
      const b = y + (p.z * Math.cos(g.yaw) - p.x * Math.sin(g.yaw)) * k
      ctx.fillStyle = o.hp ? '#ff8464' : known(g, o) ? o.color : '#b0beca'
      ctx.fillRect(a - 2, b - 2, 4, 4)
      if (o === g.target) {
        ctx.strokeStyle = ctx.fillStyle
        circle(a, b, 6)
      }
    }
  }
  return {
    resize() {
      w = screen.clientWidth
      h = screen.clientHeight
      const scale = Math.min(devicePixelRatio, 2)
      screen.width = Math.round(w * scale)
      screen.height = Math.round(h * scale)
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
    },
    draw(stick, clean) {
      ctx.clearRect(0, 0, w, h)
      if (!g.flying) return
      if (g.hit > 0.01) {
        const grad = ctx.createRadialGradient(w / 2, h / 2, h * 0.23, w / 2, h / 2, Math.hypot(w, h) / 2)
        grad.addColorStop(0, '#ff471600')
        grad.addColorStop(1, 'rgba(255,66,24,' + g.hit * 1.9 + ')')
        ctx.fillStyle = grad
        ctx.fillRect(0, 0, w, h)
      }
      for (const e of g.effects) {
        const p = view.project(e.p)
        if (!p.front) continue
        const t = e.age / e.duration
        ctx.globalAlpha = 1 - t
        ctx.strokeStyle = e.color
        ctx.lineWidth = 3
        circle(p.x, p.y, 7 + Math.min(125, p.scale * 13) * t)
        for (let i = 0; i < 19; i++) {
          const r = (35 + 83 * Math.abs(Math.cos(i * 51))) * t
          const x = r * Math.sin(i * 1.4),
            y = r * Math.cos(i * 1.4)
          line(p.x + x, p.y + y, p.x + x * 0.72, p.y + y * 0.72)
        }
        ctx.globalAlpha = 1
      }
      if (clean || !g.active) return
      const x = w / 2,
        y = h / 2
      ctx.lineWidth = 1.35
      const locked = g.aim()
      ctx.strokeStyle = locked ? '#ff754c' : '#edfaffcc'
      if (!g.ready || g.threat || g.target === home) {
        for (let i = 0; i < 4; i++) circle(x, y, 11, (i * Math.PI) / 2 + 0.23, (i * Math.PI) / 2 + 1.35)
        line(x - 24, y, x - 15, y)
        line(x + 15, y, x + 24, y)
        ctx.fillStyle = ctx.strokeStyle
        ctx.fillRect(x - 1, y - 1, 2, 2)
      }
      if (g.scanAge < 1.5) {
        const f = g.scanAge / 1.5
        ctx.strokeStyle = 'rgba(100,230,255,' + (1 - f) * 0.85 + ')'
        ctx.lineWidth = 2
        for (let i = 0; i < 3; i++) circle(x, y, Math.max(0, Math.hypot(w, h) * 0.65 * f - 13 * i))
      }
      for (const c of [...g.available, home]) {
        const primary = c === g.target
        if (!primary && !known(g, c)) continue
        let label = ''
        if (primary) label = (known(g, c) ? c.signal : 'Signal').toUpperCase() + '  ' + meters(g.distance)
        else if (g.scanAge < 4 && w > 600) label = c.signal.toUpperCase()
        marker(c, label, known(g, c) ? c.color : '#a9cbe7', primary)
      }
      if (g.guide?.route?.length > 1) marker({ p: g.guide.route[0] }, 'TURN', '#f4fbff', false)
      for (const d of g.sentries) {
        if (d.hp && g.p.distanceTo(d.p) < 330 && g.sector.clear(g.p, d.p))
          marker(
            d,
            d === locked ? 'IN SIGHTS' : d.armed ? 'ALERT' : '',
            d.armed ? '#ff5445' : '#ffab67',
            false,
            true,
          )
      }
      if (w >= 920 && h >= 600) scope()
      if (stick) {
        ctx.strokeStyle = '#b7dfff88'
        circle(stick.x, stick.y, 46)
        ctx.strokeStyle = '#94ebff'
        circle(stick.x + stick.yaw * 38, stick.y - stick.pitch * 38, 13)
      }
    },
  }
}
