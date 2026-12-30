import { stockArrays, deployPanels } from './stockArrays.js'
// Lightweight compound hulls for contact in the 60 Hz simulation. Collision
// centres use the same pivots as muzzles, docking ports and detached meshes.
import { attitude, rotateBody } from './balance.js'
const { max, min, hypot, sqrt, abs } = Math
const cache = new WeakMap()

function hull(a) {
  const saved = cache.get(a)
  if (saved && saved.revision === a.revision) return saved
  const parts = []
  let reach = 0
  const add = (q, x, y, z, r) => {
    if (q?.lost) return
    parts.push({ q, p: [x, y, z], r })
    reach = max(reach, hypot(x, y, z) + r)
  }
  if (a.derelict) {
    // Long derelict, with broken fins either side of the central spine.
    for (let i = -3; i <= 3; i++) add(null, 20 * i, 0, 0, 13.5)
    for (const side of [-1, 1])
      for (const x of [-24, 0, 24]) for (const z of [18, 35]) add(null, x, 0, z * side, 11)
  } else if (a.stats?.grid) {
    const step = a.d / a.stats.grid.span.length
    for (const q of a.sections) {
      const fraction = q.slot === 'gun' || q.k === 'truss' || q.k === 'cruise' ? 0.43 : 0.5
      add(q, ...q.local.map((n) => n * a.d), step * fraction)
    }
  } else if (a.sections && a.human) {
    const d = a.d,
      [core, gun, engine, solar, bay] = [0, 1, 2, 3, 4].map((i) => a.sections.find((q) => q.i === i))
    // Normalized spine and panel extents measured on the four stock frames.
    // Keep the stern at the nozzle faces. The bounds used to fit the
    // model also include the light sprites behind it.
    const aft = [0.424, 0.43, 0.437, 0.454][a.index]
    // The nose narrows ahead of the pressure hull. Taper the contact
    // radii as well, especially for an oblique pass during a flip.
    for (let i = -4; i <= 3; i++) {
      const x = i < 0 ? i * 0.113 : (i * (aft - 0.071)) / 3
      const r = i === -4 ? 0.048 : i < 0 || i === 3 ? 0.071 : 0.089
      add(i === -4 ? gun || core : i === 3 ? engine || core : core, x * d, 0, 0, d * r)
    }
    if (bay) add(bay, ...bay.local.map((v) => v * d), d * 0.093)
    // Convert the model's hardpoints into the centered, scaled flight rig.
    // Outboard sections and angled panel tips can hit above or below the keel.
    const i = a.index
    const unit = d / [123.6, 118.36, 141.3, 119.5][i]
    const put = (part, x, y, z, r) =>
      add(
        part,
        (x - [5, 5.39, 3.83, 3.63][i]) * unit,
        (y - [1.34, 0, 0, 2.59][i]) * unit,
        z * unit,
        r * unit,
      )
    if (solar && !solar.lost)
      for (const args of stockArrays[i]) {
        if (solar.k === 'core') {
          const [x, z, width, , , tilt] = args
          const scale = min(1, width / 14)
          for (const side of [-1, 1]) {
            const off = side * (z + 6 * scale)
            const turn = tilt + side * 0.14
            for (const end of [-1, 1])
              put(solar, x + end * 2.5 * scale, -off * Math.sin(turn), off * Math.cos(turn), 4.6 * scale)
          }
        } else
          deployPanels(
            solar.k,
            (x, z, width, length, n, tilt) => {
              const r = 4.3,
                banks = Math.ceil(width / 11)
              for (const side of [-1, 1])
                for (let j = 0; j < banks; j++) {
                  const px = x + ((j - (banks - 1) / 2) * width) / banks
                  for (let l = z + length - r * 0.83; l >= z - 1; l -= 8) {
                    put(solar, px, -side * l * Math.sin(tilt), side * l * Math.cos(tilt), r)
                  }
                }
            },
            args,
          )
      }
    if (i === 1)
      for (let j = 0; j < 12; j++) {
        const t = (j * Math.PI) / 6
        put(core, -3, 18 * Math.sin(t), 18 * Math.cos(t), 5.8)
      }
    if (i === 3)
      for (const side of [-1, 1]) {
        for (let j = -4; j <= 4; j++) put(j === 4 ? engine : core, 11 * j, 0, side * 10, 5)
      }
  } else if (a.sections) {
    for (const q of a.sections)
      add(q, ...q.local.map((v) => v * a.d), a.d * (q.i === 0 ? 0.21 : q.i === 5 ? 0.183 : 0.122))
  } else add(null, 0, 0, 0, a.r)
  const shape = { parts, reach, revision: a.revision }
  cache.set(a, shape)
  return shape
}
export const extent = (a) => (a.sections || a.derelict ? hull(a).reach : a.r)
export function contactPoints(a, t) {
  if (!a.sections && !a.derelict) return [{ x: 0, y: 0, z: 0, r: a.r }]
  const angles = attitude(a, t)
  return hull(a).parts.map(({ q, p, r }) => ({ ...rotateBody(p, angles), q, r }))
}
// Surface to surface, so docking range follows the actual ship envelope
// through a flip, a lost module or a rolling wreck.
export function clearance(a, b, t) {
  const right = contactPoints(b, t)
  let distance = Infinity
  for (const p of contactPoints(a, t))
    for (const q of right)
      distance = min(
        distance,
        hypot(a.x + p.x - b.x - q.x, a.y + p.y - b.y - q.y, a.z + p.z - b.z - q.z) - p.r - q.r,
      )
  return max(0, distance)
}
export function mass(a) {
  if (a.human) return a.stats.mass * (a.load || 1)
  if (a.sections) return max(14, (a.d * a.d) / 132)
  return a.derelict ? 148 : max(4, 0.014 * a.r ** 3)
}
// Normal impulse at an offset contact, including changes in angular momentum.
// No tangential drag. Positions are depenetrated separately, without changing
// kinetic energy. Avoid running narrow-phase checks across the whole scene.
function closest(a, b, t, dt) {
  const dx = a.x - b.x,
    dy = a.y - b.y,
    dz = a.z - b.z
  const x = (a.vx - b.vx) * dt,
    y = (a.vy - b.vy) * dt,
    z = (a.vz - b.vz) * dt
  const d2 = x * x + y * y + z * z
  const radius = extent(a) + extent(b) + sqrt(d2)
  if (dx * dx + dy * dy + dz * dz > radius * radius) return
  let best,
    overlap = -1
  const left = contactPoints(a, t),
    right = contactPoints(b, t)
  for (const p of left)
    for (const q of right) {
      let u = dx + p.x - q.x,
        v = dy + p.y - q.y,
        w = dz + p.z - q.z
      const r = p.r + q.r
      let gap = u * u + v * v + w * w
      // A fast pass can cross a thin module completely between two ticks.
      // Also sweep when the endpoint is inside the far hemisphere. In
      // that case using the endpoint normal would push us out the wrong side.
      if (d2 > 1) {
        const k = (u * x + v * y + w * z) / d2
        if (k > 0 && k < 1) {
          const near = gap - k * k * d2
          if (near < r * r) {
            const first = k + sqrt((r * r - near) / d2)
            if (first <= 1) {
              u -= x * first
              v -= y * first
              w -= z * first
              gap = r * r
            }
          }
        }
      }
      if (gap > r * r) continue
      const d = sqrt(gap)
      if (d > 1e-8) {
        u /= d
        v /= d
        w /= d
      } else {
        u = 1
        v = 0
        w = 0
      }
      const depth = r - ((dx + p.x - q.x) * u + (dy + p.y - q.y) * v + (dz + p.z - q.z) * w)
      if (depth <= overlap) continue
      best = { u, v, w, p, q, depth }
      overlap = depth
    }
  return best
}
export function contact(a, b, t, dt = 0) {
  const pair = closest(a, b, t, dt)
  if (!pair) return
  const { p, q, u, v, w, depth } = pair
  const im = 1 / mass(a),
    jm = 1 / mass(b)
  const ia = a.sections ? im / (0.08 * a.d * a.d) : 0,
    ja = b.sections ? jm / (0.08 * b.d * b.d) : 0
  const da = p.x * v - p.y * u,
    db = q.x * v - q.y * u
  const pitchLever = (body, arm) => {
    if (!body.inertial) return 0
    const c = Math.cos(body.angle),
      s = Math.sin(body.angle)
    return (arm.x * c + arm.y * s) * w - arm.z * (u * c + v * s)
  }
  const ea = pitchLever(a, p),
    eb = pitchLever(b, q)
  const rate =
    (a.vx - b.vx) * u +
    (a.vy - b.vy) * v +
    (a.vz - b.vz) * w +
    da * (a.omega || 0) -
    db * (b.omega || 0) +
    ea * (a.pitchRate || 0) -
    eb * (b.pitchRate || 0)
  const correction = (depth + 0.018) / (im + jm)
  const impulse = (1.16 * max(0, -rate)) / (im + jm + (da * da + ea * ea) * ia + (db * db + eb * eb) * ja)
  for (const [i, axis] of ['x', 'y', 'z'].entries()) {
    const n = [u, v, w][i]
    a[axis] += n * correction * im
    b[axis] -= n * correction * jm
    a['v' + axis] += n * impulse * im
    b['v' + axis] -= n * impulse * jm
  }
  if (ia) a.omega = (a.omega || 0) + da * impulse * ia
  if (ja) b.omega = (b.omega || 0) - db * impulse * ja
  if (ea) a.pitchRate = (a.pitchRate || 0) + ea * impulse * ia
  if (eb) b.pitchRate = (b.pitchRate || 0) - eb * impulse * ja
  if (impulse === 0) return
  const at = { x: a.x + p.x - p.r * u, y: a.y + p.y - p.r * v, z: a.z + p.z - p.r * w }
  return {
    at,
    p: p.q,
    q: q.q,
    normal: -rate,
    dva: impulse * im,
    dvb: impulse * jm,
    angle: Math.atan2(v, u),
  }
}

export function collide(g, a, b, dt) {
  const hit = contact(a, b, g.elapsed, dt)
  if (!hit || hit.normal < 18) return
  const { normal, at, p, q, dva, dvb, angle } = hit
  g.event('spark', { at })
  if (a === g.ship || b === g.ship) {
    const part = a === g.ship ? p : q
    g.bump = { at, when: g.elapsed, speed: normal, part: part?.label }
    g.impacts++
    g.event('contact', { at, speed: normal, part: part?.label })
  }
  if (g.combat && normal > 68) {
    // The normal component of closing speed sets damage. A fast skim is
    // safer than a head-on ram and the lighter body takes the larger hit.
    const energy = (normal - 68) * 0.0075
    if (a.sections) g.hit(a, dva * energy, p?.i, angle, false, at, p)
    if (b.sections) g.hit(b, dvb * energy, q?.i, angle + Math.PI, false, at, q)
  }
}

// First predicted hit along a coasting path, in relative coordinates. Freeze
// the hull attitude here. The next tick reevaluates the sweep as it rotates.
export function hazard(g, seconds = 3, ignore) {
  const a = g.ship
  let closest
  const parts = contactPoints(a, g.elapsed)
  for (const b of [...g.rocks, ...g.craft, ...(g.wreck ? g.jobs : [])]) {
    if (a === b || b === ignore || b.captured || b.hp <= 0) continue
    const x = a.vx - b.vx,
      y = a.vy - b.vy,
      z = a.vz - b.vz
    const v2 = x * x + y * y + z * z
    if (v2 < 100) continue
    const near = extent(a) + extent(b) + sqrt(v2) * seconds
    if (hypot(a.x - b.x, a.y - b.y, a.z - b.z) > near) continue
    const body = contactPoints(b, g.elapsed)
    for (const p of parts)
      for (const q of body) {
        const u = b.x + q.x - a.x - p.x,
          v = b.y + q.y - a.y - p.y,
          w = b.z + q.z - a.z - p.z
        const projection = u * x + v * y + w * z
        if (projection <= 0) continue
        const d = projection * projection - v2 * (u * u + v * v + w * w - (p.r + q.r) ** 2)
        if (d < 0) continue
        const t = max(0, (projection - sqrt(d)) / v2)
        if (t >= seconds) continue
        seconds = t
        const k = p.r / (p.r + q.r)
        closest = {
          x: a.x + p.x + x * t * (1 - k) + u * k + b.vx * t,
          y: a.y + p.y + y * t * (1 - k) + v * k + b.vy * t,
          z: a.z + p.z + z * t * (1 - k) + w * k + b.vz * t,
          seconds,
          body: b,
          closing: sqrt(d) / (p.r + q.r),
        }
      }
  }
  return closest
}

// Small craft have negligible mass on the scale of a rock. Keep their
// tangential momentum and reject the incoming normal component, including
// the motion of a loose rock. A flight computer can then fly around the limb.
export function skim(a, rocks, r = 4) {
  for (const b of rocks) {
    const dx = a.x - b.x,
      dy = a.y - b.y,
      dz = a.z - b.z
    const d2 = dx * dx + dy * dy + dz * dz,
      radius = b.r + r
    if (d2 >= radius * radius) continue
    const d = sqrt(d2)
    const x = d ? dx / d : 1,
      y = d ? dy / d : 0,
      z = d ? dz / d : 0
    const v = min(0, (a.vx - b.vx) * x + (a.vy - b.vy) * y + (a.vz - b.vz) * z)
    a.x = b.x + x * radius
    a.y = b.y + y * radius
    a.z = b.z + z * radius
    a.vx -= 1.17 * v * x
    a.vy -= 1.17 * v * y
    a.vz -= 1.17 * v * z
  }
}
