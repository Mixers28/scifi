// The same coordinates drive shot placement, the display, break-up and repair.
// Systems use stable indices so old Hull / Weapons / Engines / Radar controls work.
import { linked, loadPaths, slotsById, structure, installed, faces } from './grid.js'
import { attitude, rotateBody, gridProfile } from './balance.js'
import { gunSeats, anchors, extraSeats } from './fittings.js'
import { condition, points, partPercent, frameSlots as slots } from './integrity.js'
import { parts, partName, locked, fitFor, hardware, profile } from './yard.js'
const { min, max, round, sqrt, hypot, sin, cos } = Math
export const systems = ['Hull', 'Weapons', 'Engines', 'Radar', 'Drone bay', 'Spine']
export const tactics = [
  'Breach the hull. Near-side modules take blast damage.',
  'Stop guns, missiles and beam charges. Disable engines too for capture.',
  'Force the ship to coast. Disable weapons too for capture.',
  'Break missile locks and point defense. Cannons lose lead prediction.',
  'Prevent new drone launches. Flak clears drones already in flight.',
  'Shear off the drive and drone bay together. Undamaged parts can be recovered.',
]
// Hull, gun, drive, array, drone deck, stern coupling. The drive and the
// flight deck have no alternate attachment to the forward command section.
export const enemyPlan = [
  [[-0.105, 0, 0], 1, [1, 3, 5]],
  [[-0.372, 0.015, 0], 0.22, [0]],
  [[0.375, 0, -0.047], 0.22, [5]],
  [[-0.073, 0.086, -0.226], 0.145, [0]],
  [[0.155, 0.01, 0.24], 0.18, [5]],
  [[0.128, 0, 0], 0.29, [0, 2, 4]],
]
function section(i, k, label, local, hp, links, cell, loot) {
  const max = Math.round(hp)
  return { i, k, label, slot: slotsById[k], local, hp: max, max, links, cell, loot, lost: false }
}
function hostile(s, a) {
  // Recovered gear is converted to the best compatible yard pattern.
  const heavy = a.beam
  const advanced = a.kind === 'archon' || a.kind === 'cruiser'
  const choose = (...ids) => ids.find((k) => !locked(s, parts[k]))
  const kit = [
    'hull',
    advanced ? choose('prism', 'spinal', 'bastion') : heavy ? choose('spinal', 'bastion') : 'rotary',
    advanced ? choose('rift', 'vector', 'boost') : heavy ? choose('vector', 'boost') : 'boost',
    'slim',
    heavy ? choose('hive', 'strike') : a.kind === 'skiff' ? 'hospital' : 'strike',
    'truss',
  ]
  a.deck = 5.8 + a.id * 1.25
  return enemyPlan.map(([local, hp, links], i) =>
    section(i, kit[i], systems[i], local, hp * a.max, links, null, [1, 2, 4].includes(i) ? kit[i] : null),
  )
}
function frame(s, a) {
  const f = fitFor(s, a.fleetId)
  const xyz = [
    [0, 0, 0],
    gunSeats[a.index],
    anchors[a.index].engine,
    anchors[a.index].power,
    anchors[a.index].bay,
    [extraSeats[a.index], -6, 0],
  ]
  const amount = [1, 0.69, 0.33, 0.28, 0.4, 0.24]
  const result = []
  for (const [i, key] of slots.entries()) {
    const k = i ? f[key] : 'bridge'
    if (!k || k === 'bare') continue
    const label = parts[k] ? partName(s, parts[k]) : structure[k].name
    result.push(
      section(
        i,
        k,
        label,
        xyz[i].map((v) => v / (a.index === 2 ? 138 : 118)),
        amount[i] * a.max,
        i ? [0] : [],
      ),
    )
    if (i) result[0].links.push(i)
  }
  return result
}
function custom(s, a) {
  const { cells, center, span } = a.stats.grid
  const network = loadPaths(cells)
  const factor =
    (a.escort ? 0.75 : 1) * (a.fit.form === 'rampart' ? 1.22 : a.fit.form === 'delta' ? 0.9 : 1)
  return cells.map((c, i) => {
    const k = installed(c),
      p = parts[k] || structure[k],
      local = [c.x, c.y, c.z].map((v, j) => (v - center[j]) / span.length)
    const hp =
      ({ armor: 390, ring: 238 }[k] ||
        structure[c.k]?.hp ||
        { gun: 170, engine: 157, bay: 189, power: 126, extra: 96 }[slotsById[k]]) * factor
    const links = network[i].links
    const label = parts[k] ? partName(s, p) : p.name
    return section(i, k, c.port ? faces[c.port.d] + ' · ' + label : label, local, hp, links, c)
  })
}
export function commission(s, a) {
  a.revision = 0
  a.bus = 1
  a.disabled = systems.map(() => false)
  a.parts = systems.map(() => 0)
  a.sections = !a.human ? hostile(s, a) : a.stats.grid ? custom(s, a) : frame(s, a)
}
// One authoritative read of an owned hull for a sortie, fleet inspection or
// field job. Applying old damage never emits a fresh explosion or extra loot.
export function vessel(s, id = s.hull, escort = id === s.escort, pristine = false) {
  const f = fitFor(s, id),
    stats = profile(s, f)
  const hp = round(stats.hull * (escort ? 0.62 : 1))
  const shield = round(stats.shield * hp)
  const a = {
    human: true,
    index: f.frame,
    fleetId: id,
    escort,
    fit: s.yard?.ships[id] ? hardware(s, f) : null,
    stats,
    name: f.name,
    hp,
    max: hp,
    shield,
    maxShield: shield,
  }
  commission(s, a)
  const h = !pristine && condition(s, id)
  if (h) {
    a.hp = points(a, h[0])
    for (const q of a.sections) {
      q.hp = points(q, h[q.i + 1])
      q.lost = !q.hp
    }
    if (a.sections.some((q) => q.lost)) {
      a.revision++
      if (a.hp) recompute({ state: s }, a)
      else {
        a.disabled.fill(true)
        a.shield = a.maxShield = a.bus = 0
      }
    }
  }
  return a
}
export function location(a, section, t) {
  if (!section) return a
  const v = rotateBody(section.local, attitude(a, t))
  return { x: a.x + v.x * a.d, y: a.y + v.y * a.d, z: a.z + v.z * a.d, vx: a.vx, vy: a.vy, vz: a.vz }
}
export function aim(a, i, t) {
  const q = i && a.sections?.[i]
  return q && !q.lost ? location(a, q, t) : a
}
// Incoming fire is assigned to the nearest still exposed module. Projecting
// to the surface avoids repeatedly hitting the command section at the origin.
export function exposed(a, t, angle, at) {
  const dir = at ? [at.x - a.x, at.y - a.y, at.z - a.z] : [-cos(angle), -sin(angle), 0]
  const len = hypot(...dir) || 1
  const v = dir.map((x) => (x / len) * a.d * 0.4)
  const rotation = attitude(a, t)
  let score = Infinity,
    chosen
  for (const q of a.sections) {
    if (q.lost) continue
    const b = rotateBody(q.local, rotation)
    const d = (b.x * a.d - v[0]) ** 2 + (b.y * a.d - v[1]) ** 2 + (b.z * a.d - v[2]) ** 2
    if (d < score) {
      score = d
      chosen = q
    }
  }
  return chosen
}
export function casualties(a) {
  return a.sections.filter((q) => q.lost)
}
export function patches(a) {
  return a.sections.filter((q) => q.hp < q.max && !q.lost)
}
export function mend(a, n, priority) {
  const q =
    (priority?.ship === a && priority.q.hp < priority.q.max && !priority.q.lost ? priority.q : null) ||
    patches(a).sort((x, y) => x.hp / x.max - y.hp / y.max)[0]
  if (q) q.hp = min(q.max, q.hp + n)
  a.hp = min(a.max, a.hp + n)
}
function recompute(g, a) {
  const live = a.sections.filter((q) => !q.lost)
  const has = (slot) => live.some((q) => q.slot === slot)
  for (const i of [1, 2, 3, 4, 5]) a.disabled[i] = !has(slots[i])
  let stats
  const grid = a.stats.grid
  if (grid) {
    stats = gridProfile(
      g.state,
      a.fit,
      parts,
      live.map((q) => q.cell),
    )
    // Do not teleport the surviving sections when the centre of mass changes.
    Object.assign(stats.grid, { center: grid.center, span: grid.span, cells: grid.cells })
    if (!stats.grid.axial) a.disabled[2] = true
  } else {
    const f = fitFor(g.state, a.fleetId)
    const functioning = { ...f }
    for (const q of a.sections) if (q.lost) functioning[q.slot] = null
    stats = profile(g.state, functioning)
  }
  if (a.disabled[1]) {
    stats.rail = stats.lance = stats.flak = stats.twin = false
    stats.firepower = 0
  }
  if (a.disabled[2]) {
    stats.flight = 0.105
    stats.thrust = 14
  }
  if (a.disabled[4]) stats.fighters = stats.mining = 0
  a.bus = min(1, max(0.32, stats.supply / max(1, stats.draw)))
  stats.thrust *= sqrt(a.bus)
  stats.cooling *= sqrt(a.bus)
  a.maxShield = round(a.max * stats.shield * a.bus)
  a.shield = min(a.shield, a.maxShield)
  a.stats = stats
  if (a === g.ship) {
    if (!stats.rail) g.rail = null
    Object.assign(g.tech, { coil: stats.rail, beam: stats.lance, twin: stats.twin })
    g.resetCycles()
  }
}
export { linked }

function detach(g, a, q) {
  const at = location(a, q, g.elapsed),
    phase = 2.4 * q.i + g.elapsed
  q.lost = true
  if (!a.human) a.disabled[q.i] = true
  const dir = [at.x - a.x, at.y - a.y, at.z - a.z]
  const k = 26 / (hypot(...dir) || 1)
  const size = a.d / (a.stats?.grid?.span.length || 5)
  g.debris.push({
    ...at,
    vx: a.vx + dir[0] * k + cos(phase) * 9,
    vy: a.vy + dir[1] * k + sin(phase) * 9,
    vz: a.vz + dir[2] * k + cos(phase) * 12,
    age: 0,
    phase,
    angles: attitude(a, g.elapsed),
    owner: a,
    section: q,
    size,
  })
}
export function breach(g, a, q, dmg) {
  if (!q || q.lost || dmg <= 0) return
  q.hitAt ??= g.elapsed
  q.hp = max(0, q.hp - dmg)
  if (!a.human) a.parts[q.i] = q.max - q.hp
  if (q.hp || q.i === 0) return
  const still = linked(a.sections)
  const gone = a.sections.filter((p) => !p.lost && !still.has(p.i))
  for (const p of gone) {
    p.brokenAt = g.elapsed
    p.cut = q.i
    detach(g, a, p)
  }
  a.revision++
  if (a.human) recompute(g, a)
  else if (a.disabled[1]) a.charge = 0
  const at = location(a, q, g.elapsed)
  g.event('disabled', {
    at,
    name: q.label,
    human: !!a.human,
    owner: a.name,
    n: gone.length,
    clean: gone.filter((p) => p.loot && p.hp === p.max).length,
  })
}
export function salvage(g, b) {
  for (const q of b.sections) {
    if (q.loot && q.hp === q.max) g.prizes[q.loot] = (g.prizes[q.loot] || 0) + 1
    if (!b.captured && q.i && !q.lost) detach(g, b, q)
  }
}

// A final hull breakup scatters all remaining pieces. The report separates
// those from specific hits and cuts that occurred while the ship was alive.
export function incidentLog(g) {
  const rows = []
  for (const [side, a] of g.humans.entries()) {
    for (const q of a.sections) {
      const t = q.brokenAt ?? q.hitAt
      if (t == null) continue
      const cause = a.sections[q.cut]
      const state =
        cause && cause !== q
          ? 'Detached with ' + cause.label
          : !q.hp
            ? 'Destroyed'
            : q.hp === q.max
              ? 'Repaired'
              : partPercent(q) + '% remaining'
      rows.push({ side, a, q, t, cause, state })
    }
  }
  return rows.sort((a, b) => a.t - b.t || Number(a.cause !== a.q) - Number(b.cause !== b.q))
}
