import { Projection, clampView } from './projection.js'
import { pitch, faces } from './grid.js'

export function draftView(canvas, design, act, refresh) {
  const ctx = canvas.getContext('2d'),
    cam = new Projection()
  let targets = [],
    theme,
    ink
  // Canvas does not resolve light-dark() in all runtimes. Read the actual
  // colors from the current theme before drawing interactive controls.
  const chip = canvas.appendChild(document.createElement('span'))
  chip.hidden = true
  function color(name, fallback = 'foreground') {
    chip.style.color = 'var(--' + name + ',var(--' + fallback + '))'
    return getComputedStyle(chip).color
  }
  const { max, hypot, PI } = Math
  function draw(w, h) {
    const d = design()
    cam.set(w, h, d.cells, 10)
    cam.lite(ctx, d.model, d.cells)
    const current = getComputedStyle(canvas).color
    if (theme !== current) {
      theme = current
      ink = [
        color('primary'),
        color('primary-foreground', 'background'),
        color('viz-series-1', 'blue'),
        color('red'),
      ]
    }
    const [back, front, accent, warning] = ink
    const center = cam.project(d.anchor)
    function circle(p, r, stroke, width = 2, fill) {
      ctx.lineWidth = width
      ctx.beginPath()
      ctx.arc(p.x, p.y, r, 0, 2 * PI)
      if (fill) {
        ctx.fillStyle = fill
        ctx.fill()
      }
      ctx.strokeStyle = stroke
      ctx.stroke()
    }
    const ring = max(12, pitch * 0.49 * center.k)
    circle(center, ring, back, 4)
    circle(center, ring, accent)
    targets = cam.sockets(d, 44)
    ctx.textAlign = 'center'
    ctx.font = '500 11px system-ui,sans-serif'
    ctx.lineCap = 'round'
    for (const p of targets) {
      const dx = p.x - center.x,
        dy = p.y - center.y,
        l = hypot(dx, dy) || 1
      ctx.beginPath()
      ctx.moveTo(center.x + dx * 0.45, center.y + dy * 0.45)
      ctx.lineTo(p.x - (14 * dx) / l, p.y - (14 * dy) / l)
      ctx.setLineDash([3, 4])
      for (const [col, width] of [
        [back, 3],
        [front, 1.4],
      ]) {
        ctx.lineWidth = width
        ctx.strokeStyle = col
        ctx.stroke()
      }
      ctx.setLineDash([])
      circle(p, 15, front, 1.5, back)
      ctx.lineWidth = 2
      ctx.strokeStyle = front
      ctx.beginPath()
      ctx.moveTo(p.x - 6, p.y)
      ctx.lineTo(p.x + 6, p.y)
      ctx.moveTo(p.x, p.y - 6)
      ctx.lineTo(p.x, p.y + 6)
      ctx.stroke()
      const x = clampView(p.x, 30, w - 30),
        y = p.y < h - 36 ? p.y + 29 : p.y - 21
      if (!targets.some((a) => a !== p && Math.abs(a.y - y) < 25 && Math.abs(a.x - x) < 43)) {
        ctx.lineWidth = 4
        ctx.strokeStyle = back
        ctx.fillStyle = front
        ctx.strokeText(faces[p.port.d], x, y)
        ctx.fillText(faces[p.port.d], x, y)
      }
    }
    for (const issue of d.bill.issues || []) {
      const p = cam.project(d.lookup.get(issue.at))
      circle(p, 10, front, 2, warning)
      ctx.fillStyle = front
      ctx.fillText('!', p.x, p.y + 4)
    }
  }
  return {
    draw,
    refresh,
    reset: () => cam.reset(),
    drag: (x, y) => cam.rotate(x, y),
    dolly: (f) => cam.dolly(f),
    pick(x, y) {
      const hit = targets.find((p) => hypot(p.x - x, p.y - y) <= 22)
      if (hit) return act('step:' + hit.port.d)
      const id = cam.pick(x, y)
      if (id != null) act('locate:' + id)
    },
  }
}
