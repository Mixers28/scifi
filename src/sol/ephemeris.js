// The orrery uses the transfer planner's circular-orbit angles. Display
// radii are deliberately compressed and moon orbits exaggerated for selection.
import { orbitalPlane, circle } from './orbitAxes.js'
import { byId } from './atlas.js'
import { orbitalAngle } from './campaign.js'
export const orbitRadius = {
  mercury: 32,
  venus: 57,
  earth: 86,
  bennu: 103,
  mars: 123,
  vesta: 147,
  ceres: 157,
  psyche: 168,
  jupiter: 202,
  saturn: 241,
  uranus: 272,
  neptune: 299,
  pluto: 321,
}
export const size = {
  mercury: 5.7,
  venus: 9.1,
  earth: 10.3,
  luna: 3.75,
  l1: 2.85,
  bennu: 3.8,
  mars: 7.7,
  phobos: 2.6,
  vesta: 3.58,
  ceres: 5.7,
  psyche: 3.4,
  jupiter: 20.9,
  io: 4,
  europa: 3.9,
  saturn: 16.5,
  titan: 5.2,
  uranus: 11.5,
  miranda: 3,
  neptune: 11,
  triton: 4,
  pluto: 4.7,
}
// Visual radius, approximate orbital period in Earth days, starting phase.
export const localOrbits = {
  luna: [30, 27.32, -2.52],
  // The listening array is between Earth and the Moon as the Moon orbits.
  l1: [21, 27.32, -2.52],
  phobos: [14, 0.31891, 0.85],
  io: [29, 1.769, 1.34],
  europa: [39, 3.55, -0.89],
  titan: [46, 15.945, 0.58],
  miranda: [19, 1.413, 0.31],
  triton: [22, -5.88, 2.54],
}
const planes = new Map()
export function chartPoint(id, angle, origin = { x: 0, y: 0, z: 0 }) {
  if (!planes.has(id)) planes.set(id, orbitalPlane(id))
  const p = circle(angle, localOrbits[id]?.[0] ?? orbitRadius[id], 0, planes.get(id))
  return { x: p.x + origin.x, y: p.z + origin.y, z: p.y + origin.z }
}
export function position(id, day) {
  const n = byId[id]
  if (!localOrbits[id]) return chartPoint(id, orbitalAngle({ day }, n))
  const [, period, phase] = localOrbits[id]
  return chartPoint(id, phase + (Math.PI * 2 * day) / period, position(n.group, day))
}
// A visual transfer curve with fixed endpoints at departure and arrival.
// It never determines the cost or arrival day.
export function arc(from, to, first, last) {
  const a = position(from, first),
    b = position(to, last)
  const d = Math.hypot(a.x - b.x, a.z - b.z)
  const side = Math.sign(a.x * b.z - b.x * a.z) || 1
  const mx = (a.x + b.x) * 0.5 + (b.z - a.z) * side * 0.24
  const mz = (a.z + b.z) * 0.5 - (b.x - a.x) * side * 0.24
  return (t) => {
    const s = 1 - t,
      k = 2 * t * s
    return {
      x: a.x * s * s + k * mx + b.x * t * t,
      y: s * a.y + t * b.y + k * d * 0.19,
      z: a.z * s * s + k * mz + b.z * t * t,
    }
  }
}
