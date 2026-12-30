// Orthographic chart lens. Unlike the compressed strategic map, one
// kilometre on all three axes shares a scale here and in fleet view.
import { dot, axis, cross, deg } from './orbitAxes.js'
const { hypot, min, max, atan2 } = Math
export function lens(yaw, elevation) {
  const right = axis(yaw),
    up = axis(yaw + Math.PI / 2, Math.PI / 2 - elevation),
    out = cross(right, up)
  function project(p) {
    return { x: dot(right, p), y: -dot(up, p), depth: dot(out, p) }
  }
  function direction(v) {
    const p = project(v)
    return { angle: atan2(p.y, p.x), pitch: atan2(p.depth, hypot(p.x, p.y)) }
  }
  return { right, up, out, project, direction }
}
// The tactical renderer maps simulation (x,y,z) to Three.js (x,z,y).
// Use the same screen basis when zooming in on the final approach. The
// camera changes from orthographic to perspective with no axis reversal.
export const contactView = (rolled) =>
  rolled ? { yaw: 0.065, elevation: 0.795 } : { yaw: 0.245, elevation: 0.692 }
export const portraitOrbit = (width, height) => width < height * 0.67

// Match the perspective, zoom pivot and roll on both render paths. A
// device losing WebGL mid-flight should still see the same formation.
export function orbitCamera(p, rig, focal) {
  const { abs, sin, cos, PI } = Math
  const { w, h, g, top, bottom, rotate } = p
  const rolled = !!(g.orbit && (g.orbit.entry ? portraitOrbit(w, h) : rotate))
  const view = g.orbit ? contactView(rolled) : null
  const heading = (view ? PI - view.yaw : rotate ? -PI / 2 - 0.061 : -0.225) + rig.twist
  const elevation = max(0.14, min(1.516, (view?.elevation ?? (rotate ? 0.66 : 0.692)) + rig.tilt))
  const along = 1160 * abs(cos(heading)) + 555 * abs(sin(heading))
  const across = (1040 * abs(sin(heading)) + 474 * abs(cos(heading))) * sin(elevation) + 96 * cos(elevation)
  const horizontal = rolled ? across : along
  const vertical = rolled ? along : across
  const size = max(horizontal / (w * 0.975), vertical / max(112, bottom - top))
  const range = (g.framing * (focal * size + 149)) / rig.zoom
  const k = max(0, min(1, (rig.zoom - 1) * 0.84))
  const center = { x: g.ship.x * k, y: g.ship.y * k, z: g.ship.z * k }
  return { rolled, heading, elevation, range, center }
}
export function contactLens(yaw, elevation, rolled) {
  const cam = lens(yaw, elevation)
  function project(p) {
    const a = cam.project(p)
    return { x: rolled ? -a.y : -a.x, y: rolled ? -a.x : a.y, depth: a.depth }
  }
  function direction(p) {
    const q = project(p)
    return { angle: atan2(q.y, q.x), pitch: atan2(q.depth, hypot(q.x, q.y)) }
  }
  return { project, direction }
}
// Track touches independently. Zoom and orbit respond without changing
// simulation time. A one-finger orbit resumes after a two-finger zoom.
export function cameraGestures(canvas, zoom, turn) {
  const contacts = new Map()
  canvas.onwheel = (e) => {
    e.preventDefault()
    zoom(e.deltaY < 0 ? 1.25 : 0.8, e.offsetX, e.offsetY)
  }
  canvas.onpointerdown = (e) => {
    if (contacts.size >= 2) return
    canvas.setPointerCapture(e.pointerId)
    contacts.set(e.pointerId, { x: e.offsetX, y: e.offsetY })
  }
  canvas.onpointermove = (e) => {
    const p = contacts.get(e.pointerId)
    if (!p) return
    const x = e.offsetX,
      y = e.offsetY
    if (contacts.size === 2) {
      const q = [...contacts.values()].find((a) => a !== p)
      zoom(
        max(5, hypot(q.x - x, q.y - y)) / max(5, hypot(q.x - p.x, q.y - p.y)),
        (p.x + q.x) / 2,
        (p.y + q.y) / 2,
      )
    } else turn(x - p.x, y - p.y, e.shiftKey)
    p.x = x
    p.y = y
  }
  canvas.onlostpointercapture =
    canvas.onpointerup =
    canvas.onpointercancel =
      (e) => contacts.delete(e.pointerId)
  return () => {
    contacts.clear()
    canvas.onwheel =
      canvas.onpointerdown =
      canvas.onpointermove =
      canvas.onpointerup =
      canvas.onlostpointercapture =
      canvas.onpointercancel =
        null
  }
}
export const tip = (n) => max(-89 * deg, min(89 * deg, n))
