// A translating, non-rotating tactical frame. Its axes are frozen at contact.
// The reference is the free orbit of the enemy leader had it never fired.
import { gravityField, mu, radius } from './gravity.js'
import { parent } from './atlas.js'
import { plus, times, dot, mag, cross, unit3, vel, pose, axis, deg, mixAxes } from './orbitAxes.js'

export const theatre = (id) => (id === 'phobos' ? parent(id) : id === 'l1' ? 'earth' : id)
export function patrol(id, day) {
  const root = theatre(id)
  const R = radius(root)
  // Stations use the local primary's gravity. Distances are measured
  // from the physical globe, independently of the strategic map scale.
  if (!mu(root)) return null
  const field = gravityField(root, day)
  const r = R * 1.62,
    frequency = Math.sqrt(mu(root) / r ** 3)
  const longitude = (23 + day * 0.03) * deg
  const u = axis(longitude),
    v = axis(longitude + Math.PI / 2, 24 * deg)
  const f = -1.35 + ((day * 86400 * frequency) % (2 * Math.PI))
  const target = pose(times(mixAxes(u, v, f), r), times(mixAxes(u, v, f + Math.PI / 2), frequency * r))
  return { field, frequency, target, r, R }
}

export function combatFrame(ref, field, t, frequency) {
  const x = unit3(vel(ref)),
    z = unit3(cross(ref, x)),
    y = cross(z, x)
  // Convert rather than clamp velocities. One local second advances the
  // reference orbit ~0.038 radians. Models are enlarged for recognition.
  const km = mag(ref) / 12500,
    seconds = 0.038 / frequency
  return { x, y, z, ref, field, t, km, seconds }
}
export function toLocal(f, a) {
  return { x: dot(a, f.x), y: dot(a, f.y), z: dot(a, f.z) }
}
export function toWorld(f, a) {
  return plus(plus(times(f.x, a.x), f.y, a.y), f.z, a.z)
}
export function toTactical(f, a) {
  const p = toLocal(f, plus(a, f.ref, -1)),
    v = toLocal(f, plus(vel(a), vel(f.ref), -1))
  return pose(times(p, 1 / f.km), times(v, f.seconds / f.km))
}
export function toInertial(f, a) {
  return pose(plus(f.ref, toWorld(f, a), f.km), plus(vel(f.ref), toWorld(f, vel(a)), f.km / f.seconds))
}
// LOS to a point target, measured against the actual sphere in the frame.
export function masked(a, b, R) {
  const d = plus(b, a, -1)
  const u = Math.max(0, Math.min(1, -dot(a, d) / (dot(d, d) || 1)))
  return mag(plus(a, d, u)) <= R
}
