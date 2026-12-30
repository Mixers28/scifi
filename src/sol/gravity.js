// Coplanar restricted gravity. Positions in km, time in seconds. Match
// campaign phases and periods, never the compressed display radii.
import { sites, byId, parent } from './atlas.js'
import { localOrbits } from './ephemeris.js'
import { orbitalAngle } from './campaign.js'
const { sin, cos, PI, sqrt, hypot, max, min } = Math
export const DAY = 86400,
  AU = 149597870.7
// Approximate gravitational parameter (km³/s²) and physical radius (km).
// Relay stations and rocks without a useful gravity well don't pull the ship.
const constants = {
  sun: [132712440018, 696340],
  mercury: [22031.87, 2440],
  venus: [324858.59, 6052],
  earth: [398600.44, 6371],
  luna: [4902.8, 1737.4],
  l1: [0, 0],
  mars: [42828.38, 3389.5],
  phobos: [0.000711, 11.2],
  bennu: [0, 0.25],
  vesta: [17.29, 263],
  ceres: [62.63, 470],
  psyche: [1.53, 111],
  jupiter: [126686534, 69911],
  io: [5959.92, 1821.6],
  europa: [3202.74, 1560.8],
  saturn: [37931187, 58232],
  titan: [8978.14, 2574.7],
  uranus: [5793939, 25362],
  miranda: [4.32, 235.8],
  neptune: [6836529, 24622],
  triton: [1427.6, 1353.4],
  pluto: [869.61, 1188.3],
}
export const mu = (id) => constants[id][0]
export const radius = (id) => constants[id][1]
export const length = (a, b) => hypot(a.x - b.x, a.y - b.y)
export const slip = (a, b) => hypot(a.vx - b.vx, a.vy - b.vy)
export function circle(a, r, w) {
  const x = r * cos(a),
    y = r * sin(a)
  return { x, y, vx: -w * y, vy: w * x }
}
const tau = 2 * PI
export function gravityField(root, epoch) {
  const solar = root === 'sun'
  const ids = [
    root,
    ...sites.map((n) => n.id).filter((id) => id !== root && (solar || parent(id) === root)),
  ]
  // Keep a solar tide in planet-centred mode. In the accelerated frame,
  // subtract each secondary's acceleration at the origin.
  const sources = solar ? ids : ids.concat('sun')
  const orbits = {}
  for (const id of sources) {
    if (id === root) continue
    const n = byId[id === 'sun' ? root : id]
    const moon = localOrbits[id]
    const w = tau / (DAY * (moon ? moon[1] : 365.256 * n.au ** 1.5))
    orbits[id] = {
      w,
      r: moon ? n.local * AU : n.au * AU,
      phase: moon ? moon[2] + w * epoch * DAY : orbitalAngle({ day: epoch }, n) + (solar ? 0 : PI),
    }
  }
  function body(id, t) {
    if (id === root) return { x: 0, y: 0, vx: 0, vy: 0 }
    const o = orbits[id]
    const p = circle(o.phase + o.w * t, o.r, o.w)
    if (solar && localOrbits[id]) {
      const q = body(parent(id), t)
      p.x += q.x
      p.y += q.y
      p.vx += q.vx
      p.vy += q.vy
    }
    return p
  }
  // Reuse the ephemerides throughout the shooting iterations and the flight.
  function frame(t) {
    const sourcesAt = []
    let ix = 0,
      iy = 0
    for (const id of sources) {
      const p = body(id, t),
        m = mu(id)
      sourcesAt.push(p.x, p.y, m, radius(id))
      if (id !== root && m) {
        const d = p.x * p.x + p.y * p.y
        const k = m / (d * sqrt(d))
        ix -= p.x * k
        iy -= p.y * k
      }
    }
    return { t, sourcesAt, ix, iy, sample: frame }
  }
  return { root, epoch, ids, sources, body, orbits, frame }
}
export function gravity(p, frame) {
  const b = frame.sourcesAt
  let ax = frame.ix,
    ay = frame.iy
  for (let i = 0; i < b.length; i += 4) {
    const dx = b[i] - p.x,
      dy = b[i + 1] - p.y
    if (!b[i + 2]) continue
    // A real flight terminates at the surface. Only intermediate solutions
    // in the planner can go inside a body. Bound their accelerations.
    const r2 = max(b[i + 3] * b[i + 3], dx * dx + dy * dy)
    const k = b[i + 2] / (r2 * sqrt(r2))
    ax += dx * k
    ay += dy * k
  }
  return { ax, ay }
}
// Fourth-order Runge–Kutta–Nyström integration for position-dependent
// forces. Midpoints are exact samples of the ephemeris, cached between
// shooting iterations. It also works backwards to construct a free flyby.
export function propagate(p, a, b, ax = 0, ay = 0) {
  const h = b.t - a.t,
    h2 = h * h
  const t = a.t + h / 2
  const first = h > 0 ? a : b
  const mid = first.half?.t === t ? first.half : (first.half = a.sample(t))
  const d = gravity(p, a)
  const x1 = d.ax + ax,
    y1 = d.ay + ay
  const qx = p.x + h * p.vx,
    qy = p.y + h * p.vy
  const e = gravity(
    { x: p.x + (h * p.vx) / 2 + (h2 * x1) / 8, y: p.y + (h * p.vy) / 2 + (h2 * y1) / 8 },
    mid,
  )
  const x2 = e.ax + ax,
    y2 = e.ay + ay
  const k = gravity({ x: qx + (h2 * x2) / 2, y: qy + (h2 * y2) / 2 }, b)
  return {
    x: qx + (h2 * (x1 + 2 * x2)) / 6,
    y: qy + (h2 * (y1 + 2 * y2)) / 6,
    vx: p.vx + (h * (x1 + 4 * x2 + k.ax + ax)) / 6,
    vy: p.vy + (h * (y1 + 4 * y2 + k.ay + ay)) / 6,
  }
}
// A swept relative segment prevents a very fast coast from skipping a planet.
export function impact(p, q, a, b) {
  const left = a.sourcesAt,
    right = b.sourcesAt
  for (let i = 0; i < left.length; i += 4) {
    const x = p.x - left[i],
      y = p.y - left[i + 1]
    const dx = q.x - right[i] - x,
      dy = q.y - right[i + 1] - y
    const r = left[i + 3]
    if (!r || Math.abs(x) > r + Math.abs(dx) || Math.abs(y) > r + Math.abs(dy)) continue
    const f = max(0, min(1, -(x * dx + y * dy) / (dx * dx + dy * dy || 1)))
    if ((x + f * dx) ** 2 + (y + f * dy) ** 2 <= r * r) return i / 4
  }
  return -1
}
