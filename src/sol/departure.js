// Carrier launches in hull space. The pilot only takes control once the
// craft has cleared the lip. Units below are those of the flight simulation.
import { mountOrigin, attitude, rotateBody } from './balance.js'
import { axes, positionId, pitch, isFighterDeck, bayCapacity } from './grid.js'

const { hypot, atan2, max, min } = Math
// Integral bays on the four prebuilt carriers. The last carrier uses its
// outboard sponsons. The others have opposing hatches on the main spine.
const fixed = [
  [
    [24.4, 6.3],
    [6, 6.3],
  ],
  [
    [15.9, 5.42],
    [37.9, 5.48],
  ],
  [
    [23, 5.83],
    [-21, 5.83],
  ],
  [
    [29, 14.57],
    [-26.3, 14.57],
  ],
]
export function decks(a) {
  if (a.stats.grid) return a.stats.grid.bays
  const k = a.sections.find((q) => q.slot === 'bay' && !q.lost)?.k
  return !k
    ? []
    : fixed[a.index].flatMap(([x, z]) =>
        [1, -1].map((sign) => ({ k, x, y: 0, z: sign * z, frame: true, d: sign > 0 ? 4 : 5 })),
      )
}
export function manifest(a, kind, n) {
  const bays = decks(a)
  if (!bays.length) return []
  // Dedicated decks stage craft in parallel. Divide a mixed strike by
  // actual capacity, so a tiny prospecting port never launches five fighters.
  if (!bays.some((b) => b.inset)) return Array.from({ length: n }, (_, i) => bays[i % bays.length])
  if (kind === 1) {
    const sequence = []
    for (let j = 0; j < 5; j++) for (const b of bays) if (j < bayCapacity(b.k)) sequence.push(b)
    return sequence.slice(0, n)
  }
  const specialist = kind === 2 ? 'hospital' : 'mixed'
  const preferred = bays.filter((b) => b.k === specialist)
  const group = preferred.length ? preferred : bays
  return Array.from({ length: n }, (_, i) => group[i % group.length])
}
export const gap = 0.16
export const craftLength = (fighter, step = pitch) => step * (fighter ? 0.38 : 0.239)
export const ejectionSpeed = (step) => max(60, min(132, step * 5.2))
export function exitPose(a, bay, t) {
  const euler = attitude(a, t)
  const dir = rotateBody(axes[bay.d % 6], euler)
  if (!bay.frame) return { point: mountOrigin(a, bay, t, 0.49), dir, step: a.d / a.stats.grid.span.length }
  const scale = a.d / (a.index === 2 ? 138 : 118)
  const shift = rotateBody([bay.x * scale, 0, bay.z * scale], euler)
  return {
    point: { x: a.x + shift.x, y: a.y + shift.y, z: a.z + shift.z },
    dir,
    step: scale * pitch * 0.65,
  }
}
function release(d, t) {
  const { source: a, bay } = d
  const { point, dir, step } = exitPose(a, bay, t)
  const push = ejectionSpeed(step)
  for (const key of ['x', 'y', 'z']) {
    d[key] = point[key]
    d['v' + key] = a['v' + key] + dir[key] * push
  }
  d.angle = atan2(dir.y, dir.x)
  d.launchPitch = atan2(dir.z, hypot(dir.x, dir.y))
  d.turn = d.angle + (d.index % 2 ? 1 : -1) * (0.24 + 0.25 * d.index)
  d.clearTime = min(0.35, max(0.18, (step * 1.2) / push))
  d.d = craftLength(d.fighter, step)
}
export function stageCraft(fleet, d, a, bay, time, count) {
  d.bay = bay
  d.source = a
  d.fighter = d.kind === 1 && isFighterDeck(bay.k)
  d.lane = positionId(bay)
  d.wait = 0
  release(d, time)
  if (bay.inset) {
    for (const other of fleet)
      if (other.source === a && other.lane === d.lane) d.wait = max(d.wait, gap + other.wait - other.age)
    return
  }
  // Original carriers have parallel launch tubes and commit the full wing
  // on command. Intercept their original formation on the way out so old
  // campaign replays retain their aim, repair timing and damage totals.
  d.turn = bay.frame ? (Math.PI * 2 * d.index) / count : d.angle + (d.index - (count - 1) / 2) * 0.16
  const p = bay.frame ? { x: a.x + Math.cos(d.turn) * 24, y: a.y + Math.sin(d.turn) * 24, z: a.z } : d
  d.formation = { x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, ax: 0, ay: 0, az: 0 }
  d.origin = { x: d.x, y: d.y, z: d.z }
}
export function formUp(d, dt) {
  const p = d.formation
  const u = min(1, d.age / (0.22 + 0.01 * (d.index % 4)))
  const weight = u * u * (3 - 2 * u)
  for (const key of ['x', 'y', 'z']) {
    d.origin[key] += d['v' + key] * dt
    d[key] = u === 1 ? p[key] : d.origin[key] * (1 - weight) + p[key] * weight
  }
  if (u === 1) {
    Object.assign(d, p)
    d.launchPitch = null
    d.formation = null
    d.origin = null
  }
}
// Returns true while the flight computer is still controlling this craft.
export function departing(d, dt, time) {
  if (!d.bay?.inset) return false
  if (d.wait > 0) {
    d.wait = max(0, d.wait - dt)
    if (!d.source.hp || !decks(d.source).some((b) => positionId(b) === d.lane)) {
      d.life = 0
      return true
    }
    if (d.wait > 0) return true
    release(d, time)
  }
  if (d.age >= d.clearTime) {
    d.launchPitch = null
    return false
  }
  d.age += dt
  d.fire -= dt
  d.x += d.vx * dt
  d.y += d.vy * dt
  d.z += d.vz * dt
  return true
}

// During a carrier handoff the flight reference is the plane of the hatch.
// Slide the model along its own longitudinal axis so the nose emerges
// first at launch and the tail passes through the opening before stowage.
export function railShift(d) {
  if (d.phase === 'launch') return -0.5 * max(0, 1 - d.clock / 0.1)
  if (d.phase !== 'dock') return 0
  const t = min(1, max(0, (d.clock - 0.43) / 0.31))
  return 0.53 * t * t * (3 - 2 * t)
}
