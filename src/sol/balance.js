// Mass, inertia and the position of the thrust line are derived from the
// actual kit for every launch. They are never accepted from a save file.
import { axes, decode, modelSpan, slotsById, structure, flightPort, bayCapacity } from './grid.js'
const { min, max, hypot, sqrt, abs } = Math
const massBase = { gun: 13, bay: 14, engine: 16, power: 13, extra: 6 }
const thrust = { boost: 1.45, vector: 1.25, cruise: 0.9, rift: 1.5, main: 1 }
const transfer = { boost: 1.16, vector: 0.88, cruise: 0.65, rift: 0.6, main: 1 }
// The deck uses a pressure section already aboard. Add rails and equipment
// to that section's mass, without charging a second 14-tonne bay shell.
export const blockMass = (c, parts) =>
  (structure[c.k]?.mass ?? massBase[slotsById[c.k]] + parts[c.k].mass) +
  (c.port ? 4 + parts[c.port.k].mass : 0)
export function gridBus(cells, parts, form) {
  let mass = 0,
    draw = 0,
    supply = 0
  for (const c of cells) {
    mass += blockMass(c, parts)
    const net = parts[c.port?.k ?? c.k]?.draw || 0
    if (net > 0) draw += net
    else supply -= net
  }
  mass = Math.round(mass * (form === 'rampart' ? 1.12 : form === 'delta' ? 0.84 : 1))
  return { mass, draw, supply }
}
export const railMount = (c, batteryRail) => c.k === 'spinal' || (c.k === 'battery' && batteryRail)
export const beamMount = (c, batteryBeam) => c.k === 'prism' || (c.k === 'battery' && batteryBeam)
export function gridProfile(s, fit, parts, cells = decode(fit.grid)) {
  const { draw, supply, mass } = gridBus(cells, parts, fit.form)
  const dry = fit.form ? gridBus(cells, parts).mass : mass
  const tech = (k) => s.tech.includes(k)
  const count = (k) => cells.filter((c) => c.k === k || c.port?.k === k).length
  const by = (slot) => cells.filter((c) => slotsById[c.k] === slot)
  const guns = by('gun'),
    engines = by('engine'),
    bays = cells.map(flightPort).filter(Boolean)
  const rails = guns.filter((c) => railMount(c, tech('coil')))
  const beams = guns.filter((c) => beamMount(c, tech('beam')))
  let x = 0,
    y = 0,
    z = 0,
    hull = 0
  for (const c of cells) {
    const m = blockMass(c, parts)
    x += m * c.x
    y += m * c.y
    z += m * c.z
    hull += structure[c.k]?.hp ?? { gun: 88, engine: 85, bay: 118, power: 65, extra: 46 }[slotsById[c.k]]
  }
  const center = [x / dry, y / dry, z / dry]
  let moment = 0,
    thrustY = 0,
    thrustZ = 0,
    axial = 0,
    lateral = 0,
    eff = 0
  for (const c of cells)
    moment +=
      blockMass(c, parts) *
      ((c.x - center[0]) ** 2 + (c.z - center[2]) ** 2 + 0.45 * (c.y - center[1]) ** 2 + 0.17)
  for (const c of engines) {
    const force = thrust[c.k]
    if (c.d % 6 === 1) {
      axial += force
      thrustY += force * c.y
      thrustZ += force * c.z
      eff += force * transfer[c.k]
    } else lateral += force
  }
  // Attitude jets compensate for off-center thrust. Wider, heavier hulls
  // turn more slowly. A side-mounted drive can act as an attitude thruster.
  const offset = axial ? hypot(thrustY / axial - center[1], thrustZ / axial - center[2]) : 0
  const trim = min(0.42, (offset * 0.147) / (1 + 0.4 * lateral))
  const turn = min(
    1.55,
    max(
      0.27,
      sqrt(130 / (45 + moment)) *
        (1 + 0.14 * lateral + 0.075 * engines.length) *
        (fit.form === 'delta' ? 1.2 : fit.form === 'halo' ? 1.12 : 1),
    ),
  )
  const flight = axial ? (Math.pow(axial, 0.83) * (1 - trim) * 100) / mass : 0
  const transit = axial
    ? max(
        0.22,
        ((eff / axial) * sqrt(mass / (100 * Math.pow(axial, 0.7)))) / (1 + 0.12 * min(6, count('tank'))),
      )
    : 1
  const force = 132 * (tech('fold') ? 1.56 : tech('fusion') ? 1.29 : 1) * flight
  const fireControl = Math.pow(max(1, guns.length), -0.35)
  const damage = 18 * (guns.length + 0.5 * count('rotary')) * fireControl
  const firepower = ((10.4 * damage) / 18) * (tech('coil') ? 1.14 : 1)
  const mining = 4 * min(3, count('drill')) + min(4, count('cargo'))
  const fighters = min(
    16,
    bays.reduce((n, c) => n + bayCapacity(c.k), 0),
  )
  const reload =
    ((tech('fab') ? 0.75 : 1) * (count('hive') ? 0.76 : 1)) / Math.pow(max(1, bays.length), 0.16)
  const repair =
    (1 + 0.55 * count('hospital') + 0.4 * count('ring')) * (count('strike') && !count('mixed') ? 0.75 : 1)
  const shield =
    (fit.form === 'halo' ? 0.18 : 0) + (tech('screen') ? 0.22 : 0) + min(0.66, 0.26 * count('veil'))
  const heat = (guns.length * 2.03 + 1.22 * count('rotary')) * fireControl
  const cooling = 9.4 * (tech('sink') ? 2 : 1) * (1 + 0.5 * count('radiator'))
  const flak = count('bastion') > 0
  const railDamage = (count('spinal') ? 454 : 334) * sqrt(max(1, rails.length))
  const lanceDamage = (count('prism') ? 569 : 455) * sqrt(max(1, beams.length))
  const span = modelSpan(cells)
  return {
    draw,
    supply,
    mass,
    thrust: force,
    flight,
    transit,
    hull: Math.round(
      (hull + count('armor') * 340 + count('ring') * 150) *
        (fit.form === 'rampart' ? 1.22 : fit.form === 'delta' ? 0.9 : 1),
    ),
    shield,
    fighters,
    reload,
    repair,
    cooling,
    damage,
    firepower,
    flak,
    mining,
    rail: !!rails.length,
    twin: !!rails.length && tech('twin'),
    lance: !!beams.length,
    railDamage,
    lanceDamage,
    heat,
    lanceHeat: count('prism') ? 40 : 58,
    grid: {
      cells,
      center,
      span,
      guns,
      engines,
      bays,
      rails,
      beams,
      turn,
      trim,
      offset,
      moment,
      lateral,
      axial,
      rating: min(1.43, max(0.81, 0.76 + span.length * 0.053 + sqrt(cells.length) * 0.036)),
      assisted: count('hospital') > 0,
    },
  }
}
// A common rotation for Three, the tactical projectile origins and the
// individual engine flares. The model's axes are -X forward and +Y up.
export function attitude(a, t) {
  if (a.derelict) return [0.63 + t * 0.042, 0.62 + 0.08 * t, -0.5]
  // A translation jet does not bank the hull like an aircraft.
  if (a.inertial) return [0, Math.PI - a.angle, -(a.pitch || 0)]
  const roll = min(0.35, max(-0.35, (-a.ax * Math.sin(a.angle) + a.ay * Math.cos(a.angle)) * 0.0039))
  return [
    roll + 0.17 + Math.sin(a.x * 0.008 + t * 0.8) * 0.026,
    Math.PI - a.angle,
    -min(0.4, max(-0.4, (a.vz || 0) * 0.0028)),
  ]
}
export function rotateBody(v, angles) {
  const [r, h, t] = angles
  const y = v[1] * Math.cos(r) - v[2] * Math.sin(r)
  const z = v[1] * Math.sin(r) + v[2] * Math.cos(r)
  const x = v[0] * Math.cos(t) - y * Math.sin(t)
  return {
    x: x * Math.cos(h) + z * Math.sin(h),
    y: z * Math.cos(h) - x * Math.sin(h),
    z: v[0] * Math.sin(t) + y * Math.cos(t),
  }
}
export function mountOrigin(a, c, t, out = 0) {
  const meta = a.stats.grid
  const p = [c.x, c.y, c.z].map(
    (q, i) => ((q - meta.center[i] + out * axes[c.d % 6][i]) * a.d) / meta.span.length,
  )
  const v = rotateBody(p, attitude(a, t))
  return { ...a, x: a.x + v.x, y: a.y + v.y, z: a.z + v.z }
}
export function mountFor(a, group, target, t, index = 0) {
  if (!group?.length) return a
  // Stagger fire when identical weapons are present. Prefer the mount
  // with a clear sector towards the designated target for single shots.
  if (!target) return mountOrigin(a, group[index % group.length], t, 0.28)
  const angles = attitude(a, t)
  let selected,
    score = -Infinity
  for (const c of group) {
    const d = rotateBody(axes[c.d % 6], angles)
    const weight = (target.x - a.x) * d.x + (target.y - a.y) * d.y + (target.z - a.z) * d.z
    if (weight > score) {
      score = weight
      selected = c
    }
  }
  return mountOrigin(a, selected, t, 0.16)
}
