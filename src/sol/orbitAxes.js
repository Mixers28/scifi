// Right-handed physical space: XY ecliptic, +Z north. Plain vectors also
// run in the compact build, without allocating Three.js objects in a solve.
const { cos, sin, hypot, atan2, PI } = Math
export const deg = PI / 180
export const north = { x: 0, y: 0, z: 1 }
export const plus = (a, b, k = 1) => ({ x: a.x + k * b.x, y: a.y + k * b.y, z: a.z + k * b.z })
export const times = (a, k) => ({ x: a.x * k, y: a.y * k, z: a.z * k })
export const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z
export const cross = (a, b) => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
})
export const mag = (a) => hypot(a.x, a.y, a.z)
export const unit3 = (a) => times(a, 1 / (mag(a) || 1))
export const vel = (a) => ({ x: a.vx, y: a.vy, z: a.vz })
export const pose = (p, v) => ({ x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z })
export const axis = (yaw, pitch = 0) => ({
  x: cos(yaw) * cos(pitch),
  y: sin(yaw) * cos(pitch),
  z: sin(pitch),
})
export const vectorAngle = (a, b) => atan2(mag(cross(a, b)), dot(a, b))
export const direction = (a) => ({ facing: atan2(a.y, a.x), pitch: atan2(a.z, hypot(a.x, a.y)) })
export const mixAxes = (a, b, theta) => plus(times(a, cos(theta)), b, sin(theta))
export const swivel = (a, n, theta) => plus(mixAxes(a, cross(n, a), theta), n, dot(n, a) * (1 - cos(theta)))
export const horizontal = (a, n) => plus(a, n, -dot(a, n))
// Slew on the shortest great circle. A half-turn needs a deterministic
// rotation axis, including when either vector points straight up.
export function slew(a, b, u) {
  const q = cross(a, b)
  const n = mag(q) < 1e-9 ? unit3(cross(a, Math.abs(a.z) < 0.97 ? north : { x: 1, y: 0, z: 0 })) : unit3(q)
  return swivel(a, n, vectorAngle(a, b) * u)
}

// Rounded, fixed gameplay inclinations and longitudes of the ascending
// node, in degrees. Moon angles are relative to the same reference as
// their parent's translation. Orbital sense comes from the signed period.
const tilts = {
  mercury: [7, 48],
  venus: [3.39, 77],
  earth: [0, 0],
  luna: [5.145, 125],
  l1: [5.145, 125],
  mars: [1.85, 49],
  phobos: [26, 83],
  bennu: [6.03, 2],
  vesta: [7.14, 104],
  ceres: [10.59, 80],
  psyche: [3.1, 150],
  jupiter: [1.3, 100],
  io: [2.21, 337],
  europa: [1.79, 333],
  saturn: [2.49, 114],
  titan: [27, 168],
  uranus: [0.77, 74],
  miranda: [82, 73],
  neptune: [1.77, 132],
  triton: [23, 165],
  pluto: [17.16, 110],
}
export function orbitalPlane(id) {
  const [i, o] = tilts[id] || [0, 0]
  const n = axis(o * deg),
    turn = (v) => swivel(v, n, i * deg)
  return { u: turn(axis(0)), v: turn({ x: 0, y: 1, z: 0 }), normal: turn(north) }
}
export function circle(a, r, w, plane) {
  const x = r * cos(a),
    y = r * sin(a)
  if (!plane) return { x, y, z: 0, vx: -w * y, vy: w * x, vz: 0 }
  const { u, v } = plane
  return {
    x: x * u.x + y * v.x,
    y: x * u.y + y * v.y,
    z: x * u.z + y * v.z,
    vx: w * (x * v.x - y * u.x),
    vy: w * (x * v.y - y * u.y),
    vz: w * (x * v.z - y * u.z),
  }
}
