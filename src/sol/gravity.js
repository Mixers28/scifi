// Spatial restricted gravity. Positions in km, time in seconds. Match
// campaign phases and periods, never the compressed display radii.
import { sites, byId, parent } from './atlas.js'
import { localOrbits } from './ephemeris.js'
import { orbitalAngle } from './campaign.js'
import { circle, orbitalPlane } from './orbitAxes.js'
export { circle }
const { PI, sqrt, hypot, max, min } = Math
export const DAY = 86400,
  AU = 149597870.7
// Approximate gravitational parameter (km³/s²) and physical radius (km).
// The L1 relay is massless. Even Bennu can bend a very close local pass.
const constants = {
  sun: [132712440018, 696340],
  mercury: [22031.87, 2440],
  venus: [324858.59, 6052],
  earth: [398600.44, 6371],
  luna: [4902.8, 1737.4],
  l1: [0, 0],
  mars: [42828.38, 3389.5],
  phobos: [0.000711, 11.2],
  bennu: [4.89e-9, 0.25],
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
export const length = (a, b) => hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0))
export const slip = (a, b) => hypot(a.vx - b.vx, a.vy - b.vy, (a.vz ?? 0) - (b.vz ?? 0))
const origin = () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 })
function move(p, q, sign) {
  p.x += sign * q.x
  p.y += sign * q.y
  p.z += sign * q.z
  p.vx += sign * q.vx
  p.vy += sign * q.vy
  p.vz += sign * q.vz
  return p
}
export function gravityField(root, epoch) {
  const solar = root === 'sun'
  // For a battle around a moon, translate the whole local system into the
  // moon's accelerating frame. Keep its parent, siblings and the Sun.
  const base = parent(root)
  const aroundMoon = !solar && base !== root
  const local = aroundMoon ? gravityField(base, epoch) : null
  const ids = local
    ? local.ids
    : [root, ...sites.map((n) => n.id).filter((id) => id !== root && (solar || parent(id) === root))]
  const sources = solar ? ids : ids.concat('sun')
  const orbits = {}
  for (const id of sources) {
    if (id === root || aroundMoon) continue
    const target = id === 'sun' ? root : id,
      n = byId[target],
      moon = localOrbits[id]
    const w = (2 * PI) / (DAY * (moon ? moon[1] : 365.256 * n.au ** 1.5))
    orbits[id] = {
      w,
      r: moon ? n.local * AU : n.au * AU,
      phase: moon ? moon[2] + w * epoch * DAY : orbitalAngle({ day: epoch }, n) + (solar ? 0 : PI),
      plane: orbitalPlane(target),
    }
  }
  function body(id, t) {
    if (id === root) return origin()
    if (aroundMoon) return move(local.body(id, t), local.body(root, t), -1)
    const o = orbits[id]
    const p = circle(o.phase + o.w * t, o.r, o.w, o.plane)
    return solar && localOrbits[id] ? move(p, body(parent(id), t), 1) : p
  }
  // Source coordinates repeat across every integration in the shooting
  // method. Store height separately to support single-body planar fixtures.
  function frame(t) {
    const sourcesAt = [],
      zs = []
    let ix = 0,
      iy = 0,
      iz = 0
    for (const id of sources) {
      const p = body(id, t),
        m = mu(id)
      sourcesAt.push(p.x, p.y, m, radius(id))
      zs.push(p.z)
      if (id !== root && m) {
        const d = p.x * p.x + p.y * p.y + p.z * p.z
        const k = m / (d * sqrt(d))
        ix -= p.x * k
        iy -= p.y * k
        iz -= p.z * k
      }
    }
    return { t, sourcesAt, zs, ix, iy, iz, sample: frame }
  }
  return { root, epoch, ids, sources, body, orbits, frame }
}
export function gravity(p, frame) {
  const b = frame.sourcesAt,
    z = p.z ?? 0
  let ax = frame.ix,
    ay = frame.iy,
    az = frame.iz ?? 0
  for (let i = 0; i < b.length; i += 4) {
    if (!b[i + 2]) continue
    const dx = b[i] - p.x,
      dy = b[i + 1] - p.y,
      dz = (frame.zs?.[i / 4] ?? 0) - z
    // Flights terminate at the surface. Keep intermediate solves bounded.
    const r2 = max(b[i + 3] * b[i + 3], dx * dx + dy * dy + dz * dz)
    const k = b[i + 2] / (r2 * sqrt(r2))
    ax += dx * k
    ay += dy * k
    az += dz * k
  }
  return { ax, ay, az }
}
// Fourth-order Runge–Kutta–Nyström. Use exact ephemerides at each
// midpoint. Negative steps also work for backward shooting.
export function propagate(p, a, b, ax = 0, ay = 0, az = 0) {
  const h = b.t - a.t,
    h2 = h * h,
    t = a.t + h / 2
  const first = h > 0 ? a : b
  const mid = first.half?.t === t ? first.half : (first.half = a.sample(t))
  const z = p.z ?? 0,
    vz = p.vz ?? 0
  const d = gravity(p, a)
  const x1 = d.ax + ax,
    y1 = d.ay + ay,
    z1 = d.az + az
  const qx = p.x + h * p.vx,
    qy = p.y + h * p.vy,
    qz = z + h * vz
  const e = gravity(
    {
      x: p.x + (h * p.vx) / 2 + (h2 * x1) / 8,
      y: p.y + (h * p.vy) / 2 + (h2 * y1) / 8,
      z: z + (h * vz) / 2 + (h2 * z1) / 8,
    },
    mid,
  )
  const x2 = e.ax + ax,
    y2 = e.ay + ay,
    z2 = e.az + az
  const k = gravity({ x: qx + (h2 * x2) / 2, y: qy + (h2 * y2) / 2, z: qz + (h2 * z2) / 2 }, b)
  return {
    x: qx + (h2 * (x1 + 2 * x2)) / 6,
    y: qy + (h2 * (y1 + 2 * y2)) / 6,
    z: qz + (h2 * (z1 + 2 * z2)) / 6,
    vx: p.vx + (h * (x1 + 4 * x2 + k.ax + ax)) / 6,
    vy: p.vy + (h * (y1 + 4 * y2 + k.ay + ay)) / 6,
    vz: vz + (h * (z1 + 4 * z2 + k.az + az)) / 6,
  }
}
// Fraction of closest approach along a segment relative to a moving body.
export function impact(p, q, a, b) {
  const left = a.sourcesAt,
    right = b.sourcesAt
  for (let i = 0; i < left.length; i += 4) {
    const r = left[i + 3]
    if (!r) continue
    const x = p.x - left[i],
      dx = q.x - right[i] - x
    if (Math.abs(x) > r + Math.abs(dx)) continue
    const y = p.y - left[i + 1],
      dy = q.y - right[i + 1] - y
    if (Math.abs(y) > r + Math.abs(dy)) continue
    const z = (p.z ?? 0) - (a.zs?.[i / 4] ?? 0),
      dz = (q.z ?? 0) - (b.zs?.[i / 4] ?? 0) - z
    const f = max(0, min(1, -(x * dx + y * dy + z * dz) / (dx * dx + dy * dy + dz * dz || 1)))
    if ((x + f * dx) ** 2 + (y + f * dy) ** 2 + (z + f * dz) ** 2 <= r * r) return i / 4
  }
  return -1
}
