// A grid travels as four printable base-64 digits per module. The command
// unit is implicit. Keep the ID table append-only so saved ships retain
// their loadouts across versions. Hull-mounted ports use an optional tail of
// (section index, equipment × face) pairs. Ships without one keep the original
// encoding exactly. No geometry or calculated bonuses are saved.
import { copyWing } from './airframe.js'
export const pitch = 20
export const limit = 48
export const reach = 12
export const axes = [
  [-1, 0, 0],
  [1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
]
export const faces = ['Bow', 'Aft', 'Top', 'Bottom', 'Port', 'Starboard']
export const structure = {
  bridge: {
    name: 'Command core',
    text: 'Flight computer, sensors and docking hub. This part anchors the hull.',
    mass: 36,
    hp: 610,
  },
  truss: {
    name: 'Truss',
    text: 'Light lattice with six connection points. Extend a spine or branch sideways.',
    mass: 3,
    hp: 46,
  },
  drum: {
    name: 'Pressure drum',
    mass: 7,
    hp: 120,
    text: 'Cylindrical habitat. Point its axis down the spine or build a vertical stack.',
  },
  orb: {
    name: 'Sphere',
    mass: 9,
    hp: 138,
    text: 'Spherical pressure shell with an equatorial docking ring. Rotate the airlock to any face.',
  },
  hull: {
    name: 'Hull section',
    text: 'Sealed pressure vessel. Open Flight deck to fit a launch port on any clear face.',
    mass: 10,
    hp: 155,
  },
  tank: {
    name: 'Propellant tank',
    text: 'Cuts transfer times. Extra tanks give smaller savings.',
    mass: 7,
    hp: 55,
  },
  cargo: {
    name: 'Cargo hold',
    text: 'One more alloy per deposit, up to four. Adds 86 hull points.',
    mass: 8,
    hp: 86,
  },
  prow: {
    name: 'Tapered prow',
    mass: 7,
    hp: 126,
    need: 'fab',
    text: 'An armored wedge. Rotate the narrow end outwards to shape a prow or flight deck.',
  },
  fin: {
    name: 'Swept wing',
    mass: 4,
    hp: 78,
    need: 'fusion',
    text: 'A tapered wing with a swept leading edge. Mirror it at the sides of your hull.',
  },
}
export const forms = {
  orbital: {
    name: 'Orbital',
    text: 'Exposed joints, pressure vessels and trusses. Standard mass and protection.',
  },
  rampart: { name: 'Rampart', need: 'fab', text: 'Armored flight decks. +22% hull, +12% mass.' },
  delta: {
    name: 'Delta',
    need: 'fusion',
    text: 'Swept, lightweight panels. −16% mass, −10% hull, faster turns.',
  },
  halo: { name: 'Halo', need: 'fold', text: 'Curved field shells. +18% shield, +12% turn rate.' },
}
export const formOf = (f) => f.form || 'orbital'
export const validForm = (f) =>
  !Object.hasOwn(f, 'form') || (isGrid(f) && typeof f.form === 'string' && Object.hasOwn(forms, f.form))
export const systems = {
  gun: ['battery', 'rotary', 'bastion', 'spinal', 'prism'],
  engine: ['main', 'boost', 'vector', 'cruise', 'rift'],
  bay: ['mixed', 'strike', 'drill', 'hospital', 'hive'],
  power: ['solar', 'slim', 'double', 'core'],
  extra: ['armor', 'radiator', 'ring', 'veil'],
}
// Preserve the 28 original codes, including every v4 equipment identifier.
const codes = [
  'bridge',
  'truss',
  'hull',
  'tank',
  'cargo',
  ...Object.values(systems).flat(),
  'drum',
  'orb',
  'prow',
  'fin',
]
export const slotsById = Object.fromEntries([
  ...Object.keys(structure).map((k) => [k, 'structure']),
  ...Object.entries(systems).flatMap(([slot, list]) => list.map((k) => [k, slot])),
])
// A port shares an existing pressure compartment. A lattice, a tank or a
// command room cannot be opened up as a flight deck.
export const isFighterDeck = (k) => k === 'strike' || k === 'hive'
export const bayCapacity = (k) => (isFighterDeck(k) ? 5 : k === 'drill' ? 2 : 3)
export const portHost = (k) => ['hull', 'drum', 'orb', 'cargo'].includes(k)
export const installed = (c) => c.port?.k ?? c.k
export const flightPort = (c) =>
  c.port ? { x: c.x, y: c.y, z: c.z, ...c.port, inset: true } : slotsById[c.k] === 'bay' ? c : null
const validPort = (c) =>
  portHost(c.k) &&
  systems.bay.includes(c.port?.k) &&
  Number.isInteger(c.port.d) &&
  c.port.d >= 0 &&
  c.port.d < 6
const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_'
export const isGrid = (f) => f != null && Object.hasOwn(f, 'grid')
export const cell = (k = 'bridge', x = 0, y = 0, z = 0, d = 0) => ({ k, x, y, z, d })
export const positionId = (p) => (p.x + 15) * 1024 + (p.y + 15) * 32 + (p.z + 15)
export const coreId = positionId(cell())
export const neighbor = (p, d, offset = 1) => {
  const [x, y, z] = axes[d % 6]
  return cell(p.k, p.x + x * offset, p.y + y * offset, p.z + z * offset, d)
}
export const rollOf = (d) => Math.floor(d / 6)
export const mirrorCell = (p) => ({
  ...p,
  z: -p.z || 0,
  ...(p.port ? { port: { k: p.port.k, d: p.port.d >= 4 ? p.port.d ^ 1 : p.port.d } } : {}),
  d: (p.d % 6 >= 4 ? p.d % 6 ^ 1 : p.d % 6) + 6 * ((4 - rollOf(p.d)) % 4),
})
export const inBounds = (p) => Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) <= reach
export const atCell = (cells, id) => cells.find((c) => positionId(c) === id)
export const cellMap = (cells) => new Map(cells.map((c) => [positionId(c), c]))
export const adjacent = (m, p) => axes.map((_, d) => m.get(positionId(neighbor(p, d))))
export const available = (cells, from = null) => {
  const seen = cellMap(cells),
    ports = []
  for (const p of from ? [from] : cells) {
    for (let d = 0; d < 6; d++) {
      const c = neighbor(p, d),
        key = positionId(c)
      if (inBounds(c) && !seen.has(key)) {
        seen.set(key, c)
        ports.push({ ...c, source: positionId(p) })
      }
    }
  }
  return ports
}
// Structural fasteners carry load across face contacts only. The designer
// and the combat model use the same graph, even after successive breaches.
export function loadPaths(cells) {
  const ids = new Map(cells.map((c, i) => [positionId(c), i]))
  return cells.map((cell, i) => ({ i, cell, links: adjacent(ids, cell).filter((n) => n !== undefined) }))
}
export function linked(sections, cut = -1) {
  const kept = new Set(),
    queue = [0]
  while (queue.length) {
    const i = queue.pop(),
      q = sections[i]
    if (i === cut || kept.has(i) || !q || q.lost || q.hp <= 0) continue
    kept.add(i)
    queue.push(...q.links)
  }
  return kept
}
export function released(sections, cut) {
  if (!cut || sections[cut]?.lost) return []
  const live = linked(sections, cut)
  return sections.filter((q) => !q.lost && q.i !== cut && !live.has(q.i))
}
export function supports(cells) {
  const nodes = loadPaths(cells),
    risks = new Map()
  for (const q of nodes) {
    if (!q.i || q.links.length <= 1) continue
    const branch = released(nodes, q.i)
    if (branch.length)
      risks.set(
        positionId(q.cell),
        branch.map((p) => p.cell),
      )
  }
  return risks
}

export function checkCells(cells) {
  if (!cells || !cells.length || cells.length > limit) return 'A hull holds up to ' + limit + ' modules'
  const m = cellMap(cells)
  if (m.size !== cells.length) return 'That port is occupied'
  if (m.get(coreId)?.k !== 'bridge') return 'Keep the command core at the origin'
  for (const c of cells) {
    if (![c.x, c.y, c.z, c.d].every(Number.isInteger) || !inBounds(c))
      return 'Build within ' + reach + ' steps of the core'
    if (
      c.d < 0 ||
      c.d > 23 ||
      !codes.includes(c.k) ||
      (c.k === 'bridge' && (positionId(c) !== coreId || c.d !== 0))
    )
      return 'Invalid module'
    if (Object.hasOwn(c, 'port') && !validPort(c)) return 'Invalid hull port'
  }
  const queue = [m.get(coreId)]
  m.delete(coreId)
  for (const part of queue) {
    for (const n of adjacent(m, part))
      if (n) {
        queue.push(n)
        m.delete(positionId(n))
      }
  }
  return m.size ? 'Connect every module to the core' : ''
}
export function encode(cells) {
  let grid = '',
    ports = '',
    index = 0
  for (const c of [...cells].sort((a, b) => positionId(a) - positionId(b))) {
    if (c.k === 'bridge') continue
    index++
    if (c.port) ports += alphabet[index] + alphabet[systems.bay.indexOf(c.port.k) * 6 + c.port.d]
    // 25^3 locations × 32 type IDs × 32 orientation codes fit in 24 bits.
    const loc = (c.x + 12) * 625 + (c.y + 12) * 25 + c.z + 12
    const value = (loc << 10) | (codes.indexOf(c.k) << 5) | c.d
    for (let i = 18; i >= 0; i -= 6) grid += alphabet[(value >> i) & 63]
  }
  return ports ? grid + '.' + ports : grid
}
export function decode(value) {
  if (typeof value !== 'string' || value.length > 6 * (limit - 1) + 1) return null
  const [raw, ports = null, extra] = value.split('.')
  if (extra !== undefined || raw.length % 4 || raw.length > 4 * (limit - 1)) return null
  const cells = [cell()]
  let prev = -1
  for (let i = 0; i < raw.length; i += 4) {
    let n = 0
    for (let j = 0; j < 4; j++) {
      const k = alphabet.indexOf(raw[i + j])
      if (k < 0) return null
      n = (n << 6) | k
    }
    const key = n >> 10,
      code = (n >> 5) & 31,
      d = n & 31
    if (key <= prev || d >= 24 || code < 1 || code >= codes.length) return null
    prev = key
    const v = cell(
      codes[code],
      Math.floor(key / 625) - 12,
      (Math.floor(key / 25) % 25) - 12,
      (key % 25) - 12,
      d,
    )
    if (positionId(v) === coreId) return null
    if (!inBounds(v)) return null
    cells.push(v)
  }
  if (ports !== null) {
    if (!ports || ports.length % 2 || ports.length > raw.length / 2) return null
    let last = 0
    for (let i = 0; i < ports.length; i += 2) {
      const index = alphabet.indexOf(ports[i]),
        packed = alphabet.indexOf(ports[i + 1])
      if (index <= last || index >= cells.length || packed < 0) return null
      last = index
      const c = cells[index]
      c.port = { k: systems.bay[Math.floor(packed / 6)], d: packed % 6 }
      if (!validPort(c)) return null
    }
  }
  return cells
}
export function primary(cells) {
  const bySlot = { gun: null, engine: null, bay: null, power: null, extra: 'bare' }
  for (const [slot, order] of Object.entries(systems)) {
    for (const k of order) if (cells.some((v) => installed(v) === k)) bySlot[slot] = k
  }
  return bySlot
}
export function gridFit(base, cells) {
  if (checkCells(cells)) return null
  return {
    name: base.name,
    paint: base.paint,
    frame: 0,
    ...(base.form ? { form: base.form } : {}),
    ...(base.wing?.length ? { wing: copyWing(base.wing) } : {}),
    ...primary(cells),
    grid: encode(cells),
  }
}
export function validGrid(f) {
  if (!isGrid(f) || f.frame !== 0 || !validForm(f)) return false
  const cells = decode(f.grid)
  if (!cells || checkCells(cells)) return false
  return Object.entries(primary(cells)).every(([s, k]) => f[s] === k)
}
export const platformCost = (cells) => 10 + (cells.length - 1) * 2
export const modelSpan = (cells) => {
  const dims = ['x', 'y', 'z'].map((k) => {
    const a = cells.map((c) => c[k])
    const lo = Math.min(...a),
      hi = Math.max(...a)
    return { center: (hi + lo) / 2, size: hi - lo + 1 }
  })
  return {
    center: dims.map((q) => q.center),
    size: dims.map((q) => q.size),
    length: Math.max(...dims.map((q) => q.size)),
  }
}
export function occupied(cells, part, d = part.d) {
  const slot = slotsById[part.k]
  if (!['gun', 'bay', 'engine'].includes(slot)) return false
  const axis = axes[d % 6]
  return cells.some((c) => {
    const a = [c.x - part.x, c.y - part.y, c.z - part.z]
    const dot = a[0] * axis[0] + a[1] * axis[1] + a[2] * axis[2]
    return (
      dot > 0 && (part.inset || slot === 'engine' || dot === 1) && a.every((v, i) => v === axis[i] * dot)
    )
  })
}
export function hazards(cells) {
  const issues = []
  for (const c of cells) {
    if (c.port && occupied(cells, flightPort(c)))
      issues.push({ at: positionId(c), reason: 'Launch lane blocked' })
    if (!occupied(cells, c)) continue
    const reason = { gun: 'Gun obstructed', bay: 'Bay door blocked', engine: 'Exhaust blocked' }[
      slotsById[c.k]
    ]
    issues.push({ at: positionId(c), reason })
  }
  const engines = cells.filter((c) => slotsById[c.k] === 'engine')
  if (engines.length && !engines.some((c) => c.d % 6 === 1))
    issues.push({ at: positionId(engines[0]), reason: 'Face one engine aft' })
  return issues
}
const directions = (k, dir) => [
  ...new Set(
    { engine: [1, dir, 4, 5, 2, 3, 0], gun: [0, dir, 2, 4, 5, 3, 1], bay: [dir, 4, 5, 2, 3, 0, 1] }[
      slotsById[k]
    ] || [dir],
  ),
]
export function suggest(cells, c, dir) {
  return directions(c.k, dir).find((d) => !occupied(cells, c, d)) ?? dir
}
export function clearLanes(cells) {
  const result = cells.map((c) => {
    if (c.port) return { ...c, port: { k: c.port.k, d: suggest(cells, flightPort(c), c.port.d) } }
    return occupied(cells, c) ? { ...c, d: suggest(cells, c, c.d % 6) + 6 * rollOf(c.d) } : c
  })
  const engines = result.filter((c) => slotsById[c.k] === 'engine')
  if (!engines.some((c) => c.d % 6 === 1)) {
    const c = engines.find((c) => !occupied(result, c, 1))
    if (c) {
      const mirror = mirrorCell(c)
      const pair = engines.find(
        (p) => p !== c && p.k === c.k && positionId(p) === positionId(mirror) && p.d === mirror.d,
      )
      for (const part of [c, pair])
        if (part && !occupied(result, part, 1))
          result[result.indexOf(part)] = { ...part, d: 1 + rollOf(part.d) * 6 }
    }
  }
  return result
}

// The exit bearing is independent of the host's structural axis. Swapping
// gear or mirroring never changes graph indices, moves a neighbor, or leaves
// the first side installed when the second side cannot be opened.
function fitPort(cells, old, paired, op) {
  const { kind, d, mirror } = op
  if (!portHost(old.k) && slotsById[old.k] !== 'bay')
    return { error: 'Choose a hull section, drum, sphere or cargo hold' }
  if (mirror && old.z && !paired) return { error: 'Mirror needs a matching section on both sides' }
  const host = { ...old, k: portHost(old.k) ? old.k : 'hull' }
  if (kind === null) delete host.port
  else {
    host.port = { k: kind, d }
    if (!validPort(host)) return { error: 'Choose a bay and an exit face' }
  }
  // A fit mirrors only the exit. Keep the opposite pressure shell's rotation.
  const other = paired && { ...mirrorCell(host), d: paired.d }
  if (host.port && [host, other].some((c) => c && occupied(cells, flightPort(c))))
    return { error: 'Launch lane blocked' }
  return {
    cells: cells.map((c) => (c === old ? host : c === paired ? other : c)),
    active: positionId(old),
  }
}

// Edit on a copy. A move may reconnect the graph through its new destination.
// Removing a support is refused if it leaves part of the craft adrift.
export function editGrid(cells, op) {
  const { action, at, kind, target, mirror } = op
  const old = atCell(cells, at)
  if (action !== 'add' && (!old || old.k === 'bridge')) return { error: 'The command core stays in place' }
  const source = old && mirror && old.z !== 0 ? atCell(cells, positionId(mirrorCell(old))) : null
  const paired = source && source.k === old.k ? source : null
  if (action === 'port') return fitPort(cells, old, paired, op)
  let next = action === 'add' ? cells.slice() : cells.filter((c) => c !== old && c !== paired)
  let piece,
    active = coreId
  if (action === 'add' || action === 'move') {
    if (!target) return { error: 'Choose a free port' }
    const { x, y, z } = target
    piece = cell(action === 'move' ? old.k : kind, x, y, z, 0)
    if (action === 'move' && old.port) piece.port = { ...old.port }
    const dir = target.d ?? 0
    piece.d = op.d ?? (action === 'move' ? old.d : suggest(next, piece, dir))
  } else if (action === 'replace' || action === 'rotate') {
    piece = { ...old, k: kind ?? old.k }
    if ((piece.port || paired?.port) && !portHost(piece.k))
      return { error: 'Remove the hull port before swapping this section' }
    piece.d = op.d ?? (slotsById[old.k] === slotsById[piece.k] ? old.d : suggest(next, piece, old.d % 6))
  } else if (action !== 'remove') return { error: 'Unknown edit' }
  if (piece) {
    active = positionId(piece)
    next.push(piece)
    if (mirror && piece.z !== 0) {
      const mate = mirrorCell(piece)
      // Mirrored structural edits leave independent flight groups in place.
      // A wholly new opposite section still copies and mirrors the port.
      if (paired && action !== 'add') {
        if (paired.port) mate.port = { ...paired.port }
        else delete mate.port
      }
      next.push(mate)
    }
  }
  const error = checkCells(next)
  return error ? { error } : { cells: next, active }
}

// Add only missing functions. Prefer a clear face, never rewrite an existing
// part or its location. Useful on a bare core and for an incomplete hull.
export function completeGrid(input, needsPower) {
  const cells = input.slice()
  const plan = [
    ['gun', 'battery', 0],
    ['engine', 'main', 1],
    ['bay', 'mixed', 4],
    ['power', 'solar', 5],
  ]
  function place(k, d) {
    if (cells.length >= limit) return false
    const dirs = axes[d]
    const score = (p) =>
      dirs[0] * p.x + dirs[1] * p.y + dirs[2] * p.z - 0.19 * (p.x * p.x + p.y * p.y + p.z * p.z)
    for (const p of available(cells).sort((a, b) => score(b) - score(a))) {
      const candidate = cell(k, p.x, p.y, p.z, d)
      if (
        !occupied(cells, candidate) &&
        !cells.some((c) => {
          const q = c.port ? flightPort(c) : c
          return !occupied(cells, q) && occupied([candidate], q)
        })
      ) {
        cells.push(candidate)
        return true
      }
    }
    return false
  }
  for (const [slot, k, d] of plan) {
    if (cells.some((c) => slotsById[installed(c)] === slot)) continue
    // Reuse existing pressure volume before extending a hull for a hangar.
    if (slot === 'bay') {
      let fitted = false
      for (const [i, c] of cells.entries()) {
        if (!portHost(c.k)) continue
        const side = [c.z < 0 ? 5 : 4, 4, 5, 2, 3, 0, 1].find(
          (exit) => !occupied(cells, { ...c, k, inset: true }, exit),
        )
        if (side == null) continue
        cells[i] = { ...c, port: { k, d: side } }
        fitted = true
        break
      }
      if (fitted) continue
    }
    place(k, d)
  }
  for (let d = 4; needsPower?.(cells); d = d === 4 ? 5 : 4) if (!place('solar', d)) break
  return cells
}
