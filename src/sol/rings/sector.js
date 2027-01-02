// Local metres. +Y is up, a launch faces -Z. Solids drive both navigation
// and the rendered hull so that the gaps in the ribs are real flight paths.
import { Box3, Vector3, Ray } from 'three'
import { random } from '../media.js'

export const v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z)
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))
export const cradle = v(0, 0, 24)
export const gate = v(0, 0, -56)
export const center = v(0, 0, -420)
export const arc = 1450
export const contacts = [
  {
    id: 'pod',
    name: 'Distress capsule',
    signal: 'SOS',
    action: 'Rescue',
    color: '#73fdd1',
    p: v(-102, 15, -278),
    cargo: 'Pilot • Nia Hale',
    message: 'Hale aboard. “There’s something still running inside the Caldera.”',
  },
  {
    id: 'core',
    name: 'Flight recorder',
    signal: 'Echo',
    action: 'Decode',
    color: '#9ce2ff',
    p: v(0, 0, -606),
    cargo: 'Caldera flight log',
    message: 'Archive recovered. The Caldera’s guidance lights are back online.',
  },
  {
    id: 'cache',
    name: 'Ion cache',
    signal: 'Salvage',
    action: 'Salvage',
    color: '#ffc174',
    p: v(262, 0, -606),
    cargo: 'Ion supercharger',
    message: 'Supercharger fitted. Boost now recharges twice as fast.',
  },
]
export const home = {
  id: 'home',
  name: 'Flight deck',
  signal: 'Home',
  action: 'Dock',
  color: '#c8d6ff',
  p: gate,
}

function hull() {
  const blocks = []
  function part(kind, x, y, z, w, h, d) {
    const p = v(x, y, z),
      half = v(w, h, d).multiplyScalar(0.5)
    blocks.push({ kind, p, w, h, d, box: new Box3(p.clone().sub(half), p.clone().add(half)) })
  }
  // A wreck with a clear axial gallery and both side hatches torn open.
  for (let i = 0; i < 7; i++) {
    const z = -426 - i * 60
    for (const sign of [-1, 1]) {
      if (i !== 3) part('wall', sign * 66, 0, z, 62, 94, 60)
      part('keel', 0, sign * 36, z, 70, 22, 60)
      if (i !== 3 && i !== 0 && !(i === 1 && sign === -1)) part('flank', sign * 113, -3, z, 32, 62, 58)
    }
  }
  for (const sign of [-1, 1]) {
    part('rib', sign * 61, 0, -382, 40, 80, 28)
    part('pod', sign * 136, -4, -753, 40, 74, 132)
    part('pod', sign * 70, -5, -845, 52, 66, 58)
    part('tower', sign * 60, 60, -692, 47, 26, 145)
  }
  part('tower', -57, 82, -707, 32, 18, 72)
  part('tower', -60, 102, -715, 13, 22, 18)
  part('tower', 68, -60, -510, 41, 26, 104)
  // Broken radiator booms leave an approach through the side hatches.
  for (const sign of [-1, 1]) {
    const length = sign === 1 ? 108 : 69
    part('truss', sign * (97 + length / 2), 32, -489, length, 14, 16)
    part('panel', sign * (86 + length), 65, -489, 21, 58, 6)
    part('panel', sign * (60 + length), sign === 1 ? 51 : 65, -489, 20, sign === 1 ? 29 : 58, 6)
    part('panel', sign * (86 + length), -7, -489, 21, 67, 6)
    part('fin', sign * 124, -54, -725, 12, 74, 72)
  }
  part('mast', -60, 139, -715, 5, 54, 6)
  part('mast', 69, 72, -435, 8, 55, 9)
  // Landing strip is open at the front. Stop shy of the hangar bulkhead.
  part('deck', 0, -7, 4, 33, 7, 90)
  for (const side of [-1, 1]) part('rail', side * 15, -2, 6, 3, 3, 85)
  part('carrier', 0, 0, 58, 52, 26, 22)
  return blocks
}
export const hullParts = hull()

const corridors = [
  ...[-965, -606, -300].flatMap((z) => [-236, 0, 236].map((x) => v(x, 0, z))),
  ...[-146, 150].flatMap((y) => [-770, -404].map((z) => v(0, y, z))),
  v(-315, 0, -520),
  v(315, 0, -520),
  v(-220, 0, -70),
  v(220, 0, -70),
  v(0, 0, -325),
  v(0, 0, -898),
  gate,
  ...contacts.map((c) => c.p),
]

export function iceField() {
  const rand = random(65023)
  const field = []
  for (let i = 0; i < 212; i++) {
    const p = v((rand() - 0.5) * 1900, (rand() - 0.5) * 530, (rand() - 0.5) * 1720 - 426)
    const r = 4 + rand() ** 2 * 29
    if (Math.abs(p.x) < 205 && p.z < 170 && p.z > -970) continue
    if (Math.abs(p.y) < 96 && Math.abs(p.x) < 440 && p.z < 120 && p.z > -1040) continue
    if (corridors.some((n) => n.distanceTo(p) < r + 42)) continue
    if (field.some((n) => n.p.distanceTo(p) < n.r + r + 15)) continue
    field.push({ p, base: p.clone(), r, phase: rand() * Math.PI * 2 })
  }
  return field
}

export function driftIce(field, time) {
  for (const rock of field) {
    const t = time * 0.078 + rock.phase
    rock.p.set(rock.base.x + 7 * Math.cos(t), rock.base.y + 5 * Math.sin(t), rock.base.z + 6 * Math.sin(t))
  }
}

// A short visibility graph keeps the optional guidance outside the solid
// bulkheads, including returns from the far end of the wreck.
export class Sector {
  constructor() {
    this.blocks = hullParts.slice()
    this.ice = iceField()
  }
  // Use the chosen flagship's model bounds. The common deck is forward of it.
  carrier(box) {
    this.blocks = [...hullParts, { kind: 'hull', box }]
  }
  clear(a, b, margin = 0, plan = false) {
    const delta = b.clone().sub(a)
    const len = delta.length()
    if (len < 1e-6) return true
    const ray = new Ray(a, delta.divideScalar(len))
    const bound = new Box3(),
      hit = v()
    for (const { box } of this.blocks) {
      bound.copy(box).expandByScalar(margin)
      if (bound.containsPoint(a) || (ray.intersectBox(bound, hit) && a.distanceTo(hit) < len)) return false
    }
    for (const ice of this.ice) {
      // A drifting chunk stays within 8 m of its origin. Reserve its whole
      // orbit for guidance, except when the pilot is already inside it.
      const padded = ice.r + margin + 8
      const reserve = plan && a.distanceToSquared(ice.base) > padded ** 2
      const p = reserve ? ice.base : ice.p
      const t = clamp(hit.subVectors(p, a).dot(delta), 0, len)
      if (
        hit.copy(a).addScaledVector(delta, t).distanceToSquared(p) <
        (reserve ? padded : ice.r + margin) ** 2
      )
        return false
    }
    return true
  }
  course(start, end, radius) {
    const canFly = (a, b) => this.clear(a, b, radius, true)
    if (canFly(start, end)) return [end]
    const nodes = [start, end, ...corridors]
    // Nearby obstacles can obscure every standard waypoint. Offer a short
    // detour around them as well as the channels above and below the hull.
    for (const rock of this.ice) {
      if (start.distanceTo(rock.p) > rock.r + 180) continue
      for (const d of [v(1), v(-1), v(0, 1), v(0, -1), v(0, 0, 1), v(0, 0, -1)])
        nodes.push(d.multiplyScalar(rock.r + 26).add(rock.p))
    }
    const distance = nodes.map(() => Infinity),
      previous = [],
      visited = new Set()
    distance[0] = 0
    for (;;) {
      let i = -1
      for (let j = 0; j < nodes.length; j++)
        if (!visited.has(j) && distance[j] < (i < 0 ? Infinity : distance[i])) i = j
      if (i < 0) return null
      if (i === 1) break
      visited.add(i)
      for (let j = 1; j < nodes.length; j++) {
        if (visited.has(j)) continue
        const next = distance[i] + nodes[i].distanceTo(nodes[j])
        if (next < distance[j] && canFly(nodes[i], nodes[j])) {
          distance[j] = next
          previous[j] = i
        }
      }
    }
    const path = []
    for (let i = 1; i; i = previous[i]) path.unshift(nodes[i])
    return path
  }
  // Resolve closing velocity along the surface normal. A boosted interceptor
  // can cross the surface in one step, so handle a centre inside a block.
  contact(body, radius) {
    const { p, velocity } = body
    const n = v()
    let impact = 0
    function push(gap) {
      const speed = velocity.dot(n)
      if (speed < 0) {
        impact = Math.max(impact, -speed)
        velocity.addScaledVector(n, -speed * 1.32)
      }
      p.addScaledVector(n, gap + 0.12)
    }
    for (const { box } of this.blocks) {
      box.clampPoint(p, n)
      n.subVectors(p, n)
      const d = n.length()
      if (!d) {
        let depth = Infinity
        for (const axis of ['x', 'y', 'z'])
          for (const side of [-1, 1]) {
            const gap = side * ((side > 0 ? box.max : box.min)[axis] - p[axis])
            if (gap < depth) {
              depth = gap
              n.set(0, 0, 0)[axis] = side
            }
          }
        push(radius + depth)
      } else if (d < radius) {
        n.divideScalar(d)
        push(radius - d)
      }
    }
    for (const rock of this.ice) {
      const limit = rock.r + radius
      if (p.distanceToSquared(rock.p) >= limit * limit) continue
      const d = n.subVectors(p, rock.p).length()
      if (d < 1e-7) n.set(0, 1, 0)
      else n.divideScalar(d)
      push(limit - d)
    }
    return impact
  }
}
