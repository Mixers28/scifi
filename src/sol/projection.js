// Construction camera. Use the same central projection for WebGL, the
// software renderer, DOM controls and pointing on a touch screen.
import { LiteCamera, drawObject } from './lite.js'
import { modelSpan, pitch } from './grid.js'
const { min, max, sin, cos, hypot, PI } = Math
export const clampView = (v, a, b) => min(b, max(a, v))
export const startView = () => ({ yaw: -0.61, tilt: 0.5, zoom: 1, dx: 0, dy: 0 })
export class Projection {
  constructor() {
    this.rig = new LiteCamera(null)
    this.reset()
  }
  reset() {
    Object.assign(this, startView())
    this.explode = 0
  }
  rotate(dx, dy) {
    this.yaw -= dx * 0.009
    this.tilt = clampView(this.tilt + dy * 0.009, -1.561, 1.561)
  }
  dolly(scale) {
    this.zoom = clampView(this.zoom * scale, 0.45, 5)
  }
  set(w, h, cells, margin = 0) {
    this.w = w
    this.h = h
    const span = (this.span = modelSpan(cells))
    const center = span.center
    const step = (this.step = pitch * (1 + this.explode * 0.66))
    this.f = 2.45 * h
    this.x = w * 0.5 + this.dx
    this.y = h * 0.5 + this.dy
    const point = this.point({ x: center[0], y: center[1], z: center[2] })
    this.rig.camera(this.yaw, this.tilt, 1, this.f, point, this.x, this.y)
    const { s, c, cp, sp } = this.rig
    const capX = max(60, w * 0.48 - margin),
      capY = max(46, h * 0.48 - margin)
    let range = 0
    // Fit the occupied volume. The empty space between the arms of a
    // sparse ship should not force the camera to zoom out. The lower
    // bound leaves space for all six ports on a bare core.
    for (const part of cells) {
      const x = (part.x - center[0]) * step,
        y = (part.y - center[1]) * step,
        z = (part.z - center[2]) * step
      const u = c * x - s * z,
        v = s * x + c * z
      const depth = cp * v + sp * y
      const radius = pitch * 0.54
      range = max(
        range,
        depth + this.f * max((Math.abs(u) + radius) / capX, (Math.abs(v * sp - y * cp) + radius) / capY),
      )
    }
    range = max(range, (this.f * pitch) / (min(w, h) * 0.427))
    this.range = range / this.zoom
    this.rig.range = this.range
    this.target = point
  }
  point(c, scale = this.step) {
    return { x: c.x * scale, y: c.z * scale, z: c.y * scale }
  }
  project(c) {
    return this.rig.project(this.point(c))
  }
  lite(ctx, model, cells, alpha = 1) {
    ctx.save()
    ctx.globalAlpha = alpha
    const { center, length } = this.span
    this.polys = drawObject(ctx, this.rig, model, this.target, (length * pitch) / 100, PI) || []
    ctx.restore()
  }
  // Keep sockets reachable with a touch screen even when the two ends
  // of a through-axis project to the same pixel.
  sockets(draft, size = 36) {
    const center = this.project(draft.anchor)
    const reserve = size * 0.5 + 1,
      w = this.w,
      h = this.h
    const result = []
    const fit = (x, y) => ({ x: clampView(x, reserve, w - reserve), y: clampView(y, reserve, h - reserve) })
    for (const port of draft.ports) {
      const point = this.project(port)
      const dx = point.x - center.x,
        dy = point.y - center.y,
        len = hypot(dx, dy)
      const ang = len < 3 ? (port.d * PI) / 3 : Math.atan2(dy, dx)
      const r = max(size * 1.48, len)
      const goal = fit(center.x + cos(ang) * r, center.y + sin(ang) * r)
      let best,
        score = Infinity
      const trySpot = (p) => {
        if (
          hypot(p.x - center.x, p.y - center.y) < size * 0.87 ||
          result.some((s) => hypot(s.x - p.x, s.y - p.y) < size + 1)
        )
          return
        const penalty = hypot(p.x - goal.x, p.y - goal.y)
        if (penalty < score) {
          score = penalty
          best = p
        }
      }
      trySpot(goal)
      for (let i = 1; !best && i <= 5; i++) {
        for (let j = 0; j < 16; j++) {
          const theta = ang + (PI * j) / 8
          trySpot(fit(goal.x + cos(theta) * i * (size + 2), goal.y + sin(theta) * i * (size + 2)))
        }
      }
      result.push({ ...(best || goal), port, point })
    }
    return result
  }
  pick(x, y) {
    const list = this.polys || []
    for (let i = list.length - 1; i >= 0; i--) {
      const ring = list[i].list
      if (
        ring.every((p, j) => {
          const q = ring[(j + 1) % ring.length]
          return (q.x - p.x) * (y - p.y) >= (q.y - p.y) * (x - p.x)
        })
      )
        return list[i].id
    }
  }
}
