import { clamp } from './flight.js'
const { min, max, abs, atan2 } = Math
const TAU = 2 * Math.PI

// World labels and bearings share an unobstructed rectangle. Otherwise a
// distant wreck can be labelled twice, once behind the camera buttons.
export class EdgeMarkers {
  resize(plane, controls, levels) {
    this.left = 23
    this.right = min(plane.w - 23, (levels.left || plane.w) - 14)
    this.bottom = plane.bottom - 18
    this.top = min(this.bottom - 65, max(plane.top + 25, ...controls.map((r) => r.bottom + 14)))
  }
  contains(x, y) {
    return x >= this.left && x <= this.right && y >= this.top && y <= this.bottom
  }
  draw(plane) {
    const { c, g } = plane,
      a = g.ship
    const { left, right, top, bottom } = this
    if (bottom <= top || right - left < 88) return
    // Keep the command target discoverable while zoomed in or looking aft.
    // A plumb line links a selected vessel to its orbital-plane footprint.
    const show = (b, color, name) => {
      if (!b || b.captured || b.hp === 0) return
      const h = plane.point(b)
      if (!h.behind && this.contains(h.x, h.y)) {
        if (abs(b.z) > 15 && plane.volume.mode === 0) {
          const foot = plane.point({ x: b.x, y: b.y, z: 0 })
          c.lineWidth = 1.3
          c.strokeStyle = color + 'a6'
          c.beginPath()
          c.arc(foot.x, foot.y, 4, 0, TAU)
          c.stroke()
          c.setLineDash([2, 4])
          c.beginPath()
          c.moveTo(h.x, h.y)
          c.lineTo(foot.x, foot.y)
          c.stroke()
          c.setLineDash([])
        }
        return
      }
      const cx = (left + right) / 2,
        cy = (top + bottom) / 2,
        u = h.x - cx,
        v = h.y - cy
      const scale = min((right - cx) / max(1, abs(u)), (bottom - cy) / max(1, abs(v)))
      const x = cx + u * scale,
        y = cy + v * scale
      c.save()
      c.translate(x, y)
      c.rotate(atan2(v, u))
      c.fillStyle = color
      c.strokeStyle = '#000810'
      c.lineWidth = 2.4
      c.beginPath()
      c.moveTo(9, 0)
      c.lineTo(-7, -6)
      c.lineTo(-4, 0)
      c.lineTo(-7, 6)
      c.closePath()
      c.stroke()
      c.fill()
      c.restore()
      if (!name) return
      c.font = '700 ' + clamp(plane.font * 0.94, 10, 14) + 'px Oxanium,sans-serif'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.fillStyle = color
      c.strokeStyle = '#030713ed'
      c.lineWidth = 3.1
      const tx = clamp(x, left + 32, right - 32),
        ty = y + (v < 0 ? 16 : -16)
      c.strokeText(name, tx, ty)
      c.fillText(name, tx, ty)
    }
    show(a, '#82e1ff', 'FLAGSHIP')
    if (g.target) show(g.target, '#ffb161', 'TARGET')
    if (g.job) show(g.job, '#ffd181', g.wreck ? 'WRECK' : 'ORE')
    for (const b of g.alive) if (b !== g.target) show(b, '#ff745a')
  }
}
