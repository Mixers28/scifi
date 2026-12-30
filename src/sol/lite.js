import { orbitCamera } from './navigationView.js'
import { pilotView } from './inertialView.js'
import { railShift } from './departure.js'
import { tracked } from './watch.js'
// Small, dependency-free 3D renderer for the embedded campaign and devices
// without WebGL. It shares the flight solution and overlay with the large
// renderer. The geometry is drawn in camera-space depth order.
import { clamp } from './flight.js'
import { random } from './media.js'
import { paint, stock } from './yard.js'
import { isGrid, decode, modelSpan, slotsById, positionId, adjacent, cellMap } from './grid.js'
import { plating, plated } from './plating.js'
import { attitude, mountOrigin } from './balance.js'

const { sin, cos, hypot, min, max, abs, PI, atan2 } = Math
const TAU = 2 * PI
const shapes = new Map()
const metal = 0x9ca9b9,
  white = 0xe7ebee,
  dark = 0x364559,
  iron = 0x687a8f,
  orange = 0xf88b32,
  red = 0xfe492f,
  blue = 0x7ae2ff
function mesh(key, detail) {
  const kit = typeof key === 'object' ? key : null
  const cache = kit
    ? [
        kit.frame,
        kit.paint,
        kit.gun,
        kit.engine,
        kit.bay,
        kit.power,
        kit.extra,
        kit.rail,
        kit.twin,
        kit.lance,
        kit.grid,
        kit.form,
        kit.batteryRail,
        isGrid(kit) && detail,
      ].join('/')
    : key
  if (shapes.has(cache)) return shapes.get(cache)
  if (kit) key = kit.frame
  const faces = []
  let id
  const face = (points, col) => faces.push({ points, col, id })
  // Extrude an arbitrary closed polygon between two bulkheads.
  const prism = (a, b, col) => {
    face(a, col)
    face([...b].reverse(), col)
    a.forEach((v, i) => {
      const j = (i + 1) % a.length
      face([v, b[i], b[j], a[j]], col)
    })
  }
  function box(x, y, z, l, w, h, col, bank = 0, sweep = 0) {
    const end = (s) =>
      [
        [-1, -1],
        [-1, 1],
        [1, 1],
        [1, -1],
      ].map(([i, j]) => {
        const u = (l * s) / 2,
          v = ((w * i) / 2) * cos(bank) - ((h * j) / 2) * sin(bank)
        return [
          x + u * cos(sweep) - v * sin(sweep),
          y + u * sin(sweep) + v * cos(sweep),
          z + ((w * i) / 2) * sin(bank) + ((h * j) / 2) * cos(bank),
        ]
      })
    prism(end(-1), end(1), col)
  }
  function tube(x, y, z, length, r, col, taper = 1, n = 8) {
    const end = (s) =>
      Array.from({ length: n }, (_, i) => {
        const u = PI / n - (i * TAU) / n,
          d = r * (s > 0 ? taper : 1)
        return [x + (length * s) / 2, y + d * cos(u), z + d * sin(u)]
      })
    prism(end(-1), end(1), col)
  }
  if (isGrid(kit)) {
    const cells = decode(kit.grid),
      span = modelSpan(cells),
      lookup = cellMap(cells)
    const factor = 5 / span.length,
      ink = parseInt(paint[kit.paint].slice(1), 16)
    for (const c of cells) {
      const begin = faces.length,
        k = c.k,
        slot = slotsById[k],
        violet = 0xc18bff
      const skin = plated(k, kit.form)
      const d =
        skin && (c.d % 6 < 2 || slot === 'bay' || kit.form === 'rampart' || kit.form === 'delta')
          ? 1
          : c.d % 6
      if (skin) {
        const projected = new Map()
        plating(
          c,
          kit.form,
          adjacent(lookup, c),
          ink,
          detail,
          (poly, color) => {
            face(
              poly.reverse().map((p) => {
                if (!projected.has(p)) projected.set(p, [p[0], p[2], p[1]])
                return projected.get(p)
              }),
              color,
            )
          },
          true,
        )
      } else if (k === 'truss') {
        box(0, 0, 0, 6, 6, 6, white)
        box(0, 0, 3, 3, 5, 1, ink)
        if (detail)
          for (const sign of [-1, 1]) {
            box(0, 3.14 * sign, 0, 12, 0.83, 0.79, metal)
            box(0, 0, 3.14 * sign, 0.97, 12, 0.76, iron)
          }
      } else if (k === 'orb' || k === 'drum') {
        if (k === 'orb') {
          for (let j = -4; j < 4; j++) {
            const x = (j * Math.PI) / 8,
              u = x + Math.PI / 8,
              start = 8.7 * sin(x),
              end = 8.7 * sin(u)
            const r = Math.max(0.05, 8.65 * cos(x))
            tube((start + end) / 2, 0, 0, end - start, r, white, (8.65 * cos(u)) / r, 12)
          }
        } else tube(0, 0, 0, 15, 7.35, white, 1, 14)
        for (const s of [-1, 1]) {
          tube(s * 8, 0, 0, 2.35, 3.82, dark)
          tube(s * 9.2, 0, 0, 0.8, 2.89, ink)
          tube(s * 5.21, 0, 0, 0.8, 7.46, metal, 1, 12)
        }
        tube(0, 0, 0, 1.84, k === 'orb' ? 8.95 : 7.61, ink, 1, 12)
      } else if (k === 'prow' || k === 'fin') {
        const wing = k === 'fin',
          h = wing ? 2.55 : 6.89,
          offset = wing ? (d === 4 ? -6.4 : 6.4) : 0
        for (const [w, t, col] of [
          [9.4, h, white],
          [9.92, h * 0.37, dark],
          [2.1, h * 1.06, ink],
        ]) {
          const end = (x, j, o) =>
            [
              [-1, -1],
              [-1, 1],
              [1, 1],
              [1, -1],
            ].map(([u, v]) => [x, o + u * w * j, v * t * j])
          prism(end(-9.87, 1, 0), end(9.87, 0.29, offset), col)
        }
      } else if (slot === 'engine') {
        tube(-3, 0, 0, 12, 6.8, white)
        tube(-4, 0, 0, 2, 7.1, ink)
        if (detail) {
          tube(0.85, 0, 0, 1.4, 7.1, iron)
          for (let i = 0; i < 8; i++)
            box(
              -3.15,
              6.5 * cos((i * PI) / 4),
              6.5 * sin((i * PI) / 4),
              9.6,
              1.38,
              1.36,
              i % 2 === 0 ? metal : dark,
              (i * PI) / 4,
            )
        }
        const pair = k === 'boost' || k === 'vector'
        for (const side of pair ? [-4, 4] : [0]) {
          tube(5, side, 0, 8, pair ? 1.95 : 3.47, dark, 1.63)
          tube(9, side, 0, 0.8, pair ? 2.7 : 4.71, k === 'rift' ? violet : blue)
        }
      } else if (slot === 'gun') {
        tube(-4, 0, 0, 10, 5.36, metal)
        box(-4, 0, 4.91, 3, 6, 1.2, ink)
        for (const sign of [-1, 1]) {
          box(0.3, sign * 3.7, 0, 7.1, 4.57, 4.97, white)
          tube(5, sign * 2.4, 0, 9, k === 'bastion' ? 1.99 : 1.31, dark)
          box(
            6,
            sign * 2.4,
            1.39,
            6,
            1.08,
            0.72,
            k === 'prism' ? violet : k === 'spinal' || kit.batteryRail ? blue : ink,
          )
        }
      } else if (k === 'core' || k === 'ring' || k === 'veil') {
        tube(0, 0, 0, 17, 3.66, metal)
        for (let i = 0; i < 10; i++) {
          const alpha = (TAU * i) / 10
          box(
            0,
            7.01 * cos(alpha),
            7.01 * sin(alpha),
            6.5,
            3.89,
            4.69,
            i % 2 ? (k === 'veil' ? blue : k === 'core' ? violet : ink) : white,
            alpha,
          )
        }
      } else if (slot === 'power' || k === 'radiator') {
        tube(0, 0, 0, 18, 1.91, metal)
        for (const y of [-5, 5])
          for (let j = -1; j <= 1; j++)
            box(j * 5.87, y, 0, 5.64, 7.26, 1.45, k === 'radiator' ? red : j ? 0x345690 : 0x243775)
      } else {
        tube(0, 0, 0, 16.58, 7.7, white)
        tube(-4, 0, 0, 1.94, 8, ink)
        for (const s of [-1, 1]) tube(0, s * 3.7, 4.61, 16.87, 3.67, metal)
      }
      const end = faces.length
      if (kit.form === 'halo' && ['bridge', 'tank', 'cargo', 'hull', 'truss', 'armor'].includes(k)) {
        for (const s of [-1, 1]) {
          if (kit.form === 'halo') {
            const start = faces.length
            tube(0, 0, 0, 11.75, 9.7, dark, 1, 14)
            tube(6 * s, 0, 0, 1.06, 9.54, ink, 1, 14)
            tube(7 * s, 0, 0, 1.2, 7.4, metal, 1, 14)
            const verts = new Set(faces.slice(start).flatMap((f) => f.points))
            for (const v of verts) [v[0], v[2]] = [-v[2], v[0]]
          }
        }
      }
      const exit = c.port || (slot === 'bay' ? c : null)
      const startDoor = faces.length
      if (exit) {
        const stripe = { strike: red, hospital: 0x64ecb8, hive: violet, drill: orange }[exit.k] || ink
        box(9.26, 0, 0, 0.49, 11.37, 6.56, iron)
        box(9.56, 0, 0, 0.17, 10.72, 5.85, 0x071123)
        for (const s of [-1, 1]) {
          box(9.73, 5.1 * s, 0, 0.14, 0.52, 4.35, stripe)
          box(9.72, 0, 2.46 * s, 0.18, 8.6, 0.36, s > 0 ? blue : orange)
        }
      }
      const endDoor = faces.length
      for (const [i, n] of adjacent(lookup, c).entries()) {
        if (!n || (skin && plated(n.k, kit.form))) continue
        const x = n.x - c.x,
          y = n.y - c.y,
          z = n.z - c.z
        box(6 * x, 6 * z, 6 * y, 4 + 5 * Math.abs(x), 4 + 5 * Math.abs(z), 4 + 5 * Math.abs(y), iron)
        box(9 * x, 9 * z, 9 * y, 5 - 4 * Math.abs(x), 5 - 4 * Math.abs(z), 5 - 4 * Math.abs(y), ink)
      }
      const id = positionId(c),
        world = new Map()
      for (let i = begin; i < faces.length; i++) {
        const f = faces[i]
        f.id = id
        f.points = f.points.map((point) => {
          if (world.has(point)) return world.get(point)
          let [u, w, h] = point
          const door = i >= startDoor && i < endDoor
          if (i < end || door) {
            const bearing = door ? exit.d : c.d
            for (let j = 6; j <= bearing; j += 6) [w, h] = [h, -w]
            ;[u, w, h] = [
              [-u, -w, h],
              [u, w, h],
              [-h, w, u],
              [h, w, -u],
              [-w, u, h],
              [w, -u, h],
            ][door ? exit.d % 6 : d]
          }
          const xyz = [
            -(u + 20 * (c.x - span.center[0])) * factor,
            -(w + 20 * (c.z - span.center[2])) * factor,
            (h + 20 * (c.y - span.center[1])) * factor,
          ]
          world.set(point, xyz)
          return xyz
        })
      }
    }
  } else if (typeof key === 'number') {
    const { gun, engine, bay, power, extra } = kit || stock
    const accent = kit ? parseInt(paint[kit.paint].slice(1), 16) : orange
    const violet = 0xbe85ff
    const barge = key === 3,
      long = key === 2,
      ring = key === 1
    id = 0
    const span = barge ? 6.9 : long ? 5.3 : 6.4
    for (let j = 0; j < 6; j++) tube(j * 17.4 - 43.5, 0, 0, 2, span - 0.25, dark)
    for (let j = 0; j < 5; j++) {
      id = j === 0 && engine ? 2 : j === 1 && bay ? 4 : 0
      const x = j * 17.4 - 34.8
      if ((j === 1 && !bay) || (j === 0 && !engine)) {
        for (const y of [-3, 3]) for (const z of [-3, 3]) box(x, y, z, 18, 1.3, 1.3, iron)
        continue
      }
      tube(x - 7, 0, 0, 2.1, span + 0.26, j === 1 || j === 4 ? accent : iron)
      tube(x - 2, 0, 0, 7.9, span, j % 2 ? metal : white)
      tube(x + 5, 0, 0, 6.1, span, j % 2 ? metal : white)
      box(x - 1, 0, span + 0.78, 1.8, 6, 0.45, iron)
      box(x, 0, span, 10, 6, 0.86, white)
      box(x + 1.6, 0, span + 0.61, 3, 4, 0.52, iron)
      for (const side of [-1, 1]) box(x, side * span, 0, 9, 0.65, 3.8, j === 4 ? blue : dark)
    }
    id = 0
    tube(45, 0, 0, 8, span, iron, 0.65)
    tube(49, 0, 0, 1.5, span * 0.7, white)
    if (engine) {
      id = 2
      tube(-44, 0, 0, 6, span * 0.95, dark, 1.1)
      const ports = engine === 'main' ? 4 : engine === 'boost' ? 6 : engine === 'cruise' ? 3 : 1
      const tint = engine === 'rift' ? violet : engine === 'boost' ? orange : blue
      for (let i = 0; i < ports; i++) {
        const t = ((i + 0.5) * TAU) / ports
        const y = ports > 1 ? 4 * cos(t) : 0,
          z = ports > 1 ? 4 * sin(t) : 0,
          r = ports > 1 ? 2.15 : 4.8
        tube(-47, y, z, 5, r, iron, 0.8)
        tube(-50, y, z, 1, r * 0.82, tint)
      }
      if (ports === 1)
        for (let i = 0; i < (engine === 'rift' ? 6 : 4); i++) {
          const a = (i * TAU) / (engine === 'rift' ? 6 : 4)
          box(-44, cos(a) * 6.8, sin(a) * 6.8, 15, 1.9, 3, iron, a)
          box(-45, cos(a) * 7.88, sin(a) * 7.88, 10, 0.5, 2, tint, a)
        }
    }
    for (const side of [-1, 1]) {
      id = 0
      if (barge)
        for (let i = -2; i < 3; i++) tube(i * 17.5, side * 9.5, -1, 17, 4.2, i ? white : metal, 0.87)
      if (ring) {
        tube(-1, side * 19, 0, 16, 4.5, white)
        box(0, side * 9, 0, 4, 19, 3, iron)
      }
      id = 4
      if (bay && bay !== 'mixed') {
        const y = side * (barge ? 14 : span + 1.6)
        box(-17, y, 0, 16, 5.5, 9, bay === 'hive' ? iron : white)
        for (let i = -1; i <= 1; i++) {
          box(-17 + i * 4.7, y + side * 2.8, 0, 3.8, 0.9, 7, dark)
          box(
            -17 + i * 4.7,
            y + side * 3.35,
            1,
            3,
            0.48,
            bay === 'drill' ? 4 : 1.2,
            bay === 'hive' ? violet : bay === 'hospital' ? 0x64ffbf : bay === 'strike' ? red : orange,
          )
        }
        if (bay === 'strike') box(-17, y, 5, 21, 8, 1.4, accent)
        if (bay === 'drill') tube(-12, y, 5, 13, 2, iron, 0.15)
      }
      id = 5
      if (extra === 'radiator')
        for (let i = 0; i < 3; i++) box(11 - i * 3, side * 4, -7, 1.9, 2, 14, 0xbf6442, side * 0.45)
      if (extra === 'armor')
        for (let i = 0; i < 4; i++) box(-7 + 6.6 * i, side * (span + 0.5), 0, 6, 2.7, 10, metal)
      id = 3
      if (power === 'core') {
        tube(7, side * 6, -4, 14, 3.7, dark)
        for (let i = 0; i < 3; i++) tube(2 + i * 5, side * 6, -4, 1.4, 4, violet)
      }
      if (!power || power === 'core') continue
      const banks =
        long || ring
          ? power === 'slim'
            ? [26]
            : [-27, 27]
          : power === 'double'
            ? [-30, 10]
            : [barge ? -7 : 4]
      for (const x of banks) {
        const height =
          (long ? 26 : ring ? 16 : 21) * (power === 'slim' ? 0.64 : power === 'double' ? 1.23 : 1)
        const width = (barge ? 26 : long ? 16 : ring ? 13 : 22) * (power === 'slim' ? 0.8 : 1)
        const start = barge ? 16 : 9
        box(x, (side * start) / 2, 0, 2, start + 1, 2.4, iron)
        const bank = side * 0.19
        for (let j = 0; j < 3; j++) {
          const xx = x + (width * (j - 1)) / 3
          for (let k = 0; k < 4; k++) {
            const t = (height * (k + 0.5)) / 4
            box(
              xx,
              side * (start + t * cos(bank)),
              t * sin(0.19),
              width / 3 - 0.17,
              height / 4 - 0.18,
              0.33,
              (j + k) % 2 ? 0x284d89 : 0x203568,
              bank,
            )
          }
        }
      }
    }
    if (gun) {
      id = 1
      const rail = gun === 'spinal' || kit?.rail
      const flak = gun === 'bastion'
      box(25, 0, span + 1, 12, 8, 3, metal)
      box(28, 0, span + 3, 7, 8, 2.5, dark)
      box(27, 0, span + 4.7, 6, 6, 1, gun === 'prism' ? violet : accent)
      const barrels = flak ? 4 : rail && !kit?.twin ? 1 : gun === 'rotary' ? 3 : 2
      for (let i = 0; i < barrels; i++) {
        const y = (i - (barrels - 1) * 0.5) * 2
        const l = rail ? 22 : gun === 'rotary' ? 14 : flak ? 6 : 9
        box(30 + l * 0.5, y, span + 3.65, l, barrels === 1 ? 3 : 1.45, 1.67, iron)
        box(30 + l, y, span + 3.65, 2, barrels === 1 ? 4 : 1.55, 2, rail || kit?.lance ? blue : dark)
      }
    }
    id = 5
    if (extra === 'ring' || extra === 'veil') {
      const r = extra === 'ring' ? 15 : 10
      const x = ring ? 12 : 0
      box(x, 0, 0, 4, 3, r * 2, iron)
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * TAU
        box(
          x,
          r * cos(a),
          r * sin(a),
          5,
          r * 0.31,
          3,
          i % 4 === 0 ? accent : extra === 'ring' ? white : violet,
          a + PI / 2,
        )
      }
    }
    id = 0
    if (ring)
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU
        box(0, 19 * cos(a), 19 * sin(a), 6, 5, 3, i % 4 ? white : iron, a + PI / 2)
      }
  } else if (key.startsWith('rock')) {
    const rnd = random(784 + Number(key.at(-1)))
    const points = []
    for (let j = 0; j <= 8; j++) {
      const row = [],
        lat = (PI * j) / 8
      for (let i = 0; i < 13; i++) {
        const u = (i / 13) * TAU,
          r = j === 0 || j === 8 ? 1 : 0.82 + rnd() * 0.29
        row.push([r * cos(u) * sin(lat), r * sin(u) * sin(lat), r * cos(lat) * 0.92])
      }
      points.push(row)
    }
    for (let j = 0; j < 8; j++)
      for (let i = 0; i < 13; i++) {
        const u = (i + 1) % 13,
          a = points[j],
          b = points[j + 1]
        face([a[i], b[i], b[u]], rnd() > 0.47 ? iron : metal)
        face([a[i], b[u], a[u]], rnd() > 0.36 ? 0x77777d : 0x9c948e)
      }
  } else if (key === 'rescue' || key === 'patchDrone') {
    // Compact silhouettes for the drydock viewer on systems without WebGL.
    const tug = key === 'rescue',
      trim = tug ? orange : blue,
      span = tug ? 32 : 20
    tube(4, 0, 0, 54, 12, white, 0.78)
    box(14, 0, 7, 26, 21, 11, trim)
    box(27, 0, 7, 3, 17, 5, dark)
    box(-5, 0, 0, 14, span * 2, 8, iron)
    for (const side of [-1, 1]) {
      const y = side * span
      tube(1, y, 0, 51, 11, trim, 0.55)
      box(0, y, 1, 12, 19, 19, iron)
      box(7, y, 9, 4, 11, 2, white)
      tube(-25, y, 0, 9, 9, dark, 0.85)
      tube(-30, y, 0, 2, 7, blue)
      tube(-19, y * 0.56, 0, 18, 4, white)
      tube(-29, y * 0.56, 0, 3, 3, trim)
      box(16, y, 6, 3, 8, 2, dark)
      if (!tug) tube(30, y, 0, 19, 2, blue)
    }
  } else if (key === 'rocket' || key === 'hostile') {
    tube(0, 0, 0, 97, 9, key === 'rocket' ? white : red, 0.38, 5)
    box(-35, 0, 0, 16, 35, 3, iron)
  } else if (['dart', 'skiff', 'frigate', 'cruiser', 'archon'].includes(key)) {
    const large = key === 'cruiser' || key === 'archon'
    id = 0
    tube(10, 0, 0, 32, 13, iron, 0.55)
    box(10, 0, 8, 26, 13, 4, metal)
    box(8, 0, 11, 14, 6, 3, red)
    id = 1
    tube(34, 0, 0, 21, 4.7, red, 0.64)
    for (const s of [-1, 1]) {
      const y = (large ? 11 : 7) * s
      box(36, y, 1, 27, 8, 7, dark, 0, 0.12 * s)
      box(36, y, 5, 25, 6, 2, red, 0, 0.12 * s)
      tube(45, y, 1, 10, 2.4, metal)
    }
    id = 2
    box(-31, 0, 0, 15, 25, 15, iron)
    for (const s of [-1, 1]) {
      tube(-38, 9 * s, 0, 21, 7.6, metal, 0.83)
      tube(-49, 9 * s, 0, 2, 6, red)
      box(-35, 9 * s, 6, 17, 8, 4, red)
      if (large) box(-37, 19 * s, 0, 22, 12, 7, iron, 0, -0.32 * s)
    }
    id = 3
    box(9, 16, 4, 16, 22, 7, dark, 0.31)
    tube(8, 22, 7, 15, 6.75, metal, 0.76)
    tube(16, 22, 7, 2, 5, red)
    for (let i = 0; i < 4; i++) box(6, 19 + i * 3, 11, 18, 2, 3, i % 2 ? metal : iron)
    id = 4
    box(-14, -14, 0, 11, 16, 7, iron)
    const L = large ? 39 : key === 'dart' ? 21 : 32
    box(-15, -24, 0, L, 14, 13, dark)
    box(-15, -24, 4, L + 2, 14.8, 4.54, red)
    for (let j = -2; j < 3; j++) box(-15 + (j * L) / 6, -24, 7, L / 7.7, 9, 3, metal)
    id = 5
    tube(-13, 0, 0, 25, 7, dark)
    for (let j = -2; j < 3; j++) tube(-13 + j * 4.51, 0, 0, 3, 8.67, j % 2 ? red : metal)
    box(-13, 0, 8.6, 22, 2, 1.33, orange)
  } else {
    const friendly = key === 'drone' || key === 'fighter'
    const delta = key === 'dart' || key === 'drone'
    const tint = friendly ? orange : red
    tube(-2, 0, 0, 86, 14, friendly ? white : iron, 0.16)
    box(-8, 0, 9, 38, 12, 6, tint)
    for (const s of [-1, 1]) {
      box(0, s * 18, 1, delta ? 11 : 53, 27, 6, metal, 0.18, -s * 0.55)
      box(-4, s * 22, 4, 66, 8, 7, tint, 0.08, -s * (delta ? 0.47 : 0.09))
      tube(-22, s * 24, 0, 32, 8, iron, 0.6)
      tube(-37, s * 24, 0, 5, 6, friendly ? blue : red)
      if (!delta) tube(14, s * 17, -2, 72, 5, dark, 0.31)
    }
  }
  if (shapes.size >= 48) shapes.delete(shapes.keys().next().value)
  shapes.set(cache, faces)
  return faces
}
export function litePivot(rig, a, q) {
  const span = a.stats?.grid?.span
  const [x, z, y] = q.cell
    ? [q.cell.x, q.cell.y, q.cell.z].map((v, i) => (v - span.center[i]) / span.length)
    : q.local
  return rig.project({ x: x * 100, y: y * 100, z: z * 100 })
}
export function liveKit(a) {
  if (!a.human) return a.kind
  if (!a.revision || a.stats.grid) return a.fit || a.index
  const f = { frame: a.index, paint: 0, ...stock, ...a.fit }
  for (const q of a.sections) if (q.lost) f[q.slot] = null
  return f
}
// Keep each fragment's original geometry. Bake only the local pivot, so
// spin and parallax are still projected through the active flight camera.
const debrisCache = new WeakMap()
function debrisMesh(key, body) {
  if (debrisCache.has(body)) return debrisCache.get(body)
  const q = body.section
  const id = q.cell ? positionId(q.cell) : q.i
  const group = mesh(key, false).filter((f) => f.id === id)
  const points = [...new Set(group.flatMap((f) => f.points))]
  const center = [0, 1, 2].map((axis) => {
    let lo = Infinity,
      hi = -Infinity
    for (const v of points) {
      lo = min(lo, v[axis])
      hi = max(hi, v[axis])
    }
    return (lo + hi) * 0.5
  })
  const shift = new Map(points.map((v) => [v, v.map((n, i) => n - center[i])]))
  const faces = group.map((f) => ({ ...f, points: f.points.map((v) => shift.get(v)) }))
  debrisCache.set(body, faces)
  return faces
}
export function drawFragment(ctx, rig, p) {
  const a = p.owner
  const key = a.human ? a.fit || a.index : a.kind
  const t = p.age * (1.08 + 0.38 * cos(p.phase))
  return drawObject(ctx, rig, key, p, a.d / 100, PI - p.angles[1] + t, p.angles[0] + 1.24 * t)
}
export function drawObject(ctx, rig, key, body, scale, heading, roll = 0, craft = body) {
  const p = rig.project(body)
  if (p.behind) return
  const c = cos(heading),
    s = sin(heading),
    b = cos(roll),
    d = sin(roll)
  const points = new Map()
  const pitch = body.craft || body.rescue ? body.launchPitch : body.pitch || 0
  const slide = body.craft ? railShift(body) * 100 : 0
  const co = cos(pitch),
    si = sin(pitch)
  function transform(v) {
    if (points.has(v)) return points.get(v)
    const [u, w, h] = v,
      y = w * b - h * d
    const up = h * b + w * d
    const along = (u + slide) * co - up * si
    const X = along * c - y * s,
      Y = along * s + y * c,
      Z = up * co + (u + slide) * si
    const r = rig.project({ x: body.x + X * scale, y: body.y + Y * scale, z: body.z + Z * scale })
    r.X = X
    r.Y = Y
    r.Z = Z
    points.set(v, r)
    return r
  }
  const polys = []
  const missing = craft.revision
    ? new Set(craft.sections.filter((q) => q.lost).map((q) => (q.cell ? positionId(q.cell) : q.i)))
    : null
  const faces =
    (body.craft || body.rescue) && p.k * scale > 0.18 && rig.airMesh
      ? rig.airMesh(body)
      : body.section
        ? debrisMesh(key, body)
        : mesh(key, isGrid(key) && p.k * scale > 1.1)
  for (const f of faces) {
    if (missing?.has(f.id)) continue
    const list = f.points.map(transform)
    const [a, b, c] = list
    const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
    if (cross <= 0 || list.some((p) => p.behind)) continue
    polys.push({ list, id: f.id, depth: list.reduce((n, q) => n + q.depth, 0) / list.length, color: f.col })
  }
  polys.sort((a, b) => b.depth - a.depth)
  for (const { list, color } of polys) {
    const [a, b, d] = list
    const x = b.X - a.X,
      y = b.Y - a.Y,
      z = b.Z - a.Z
    const u = d.X - a.X,
      v = d.Y - a.Y,
      w = d.Z - a.Z
    const nx = y * w - z * v,
      ny = z * u - x * w,
      nz = x * v - y * u
    const shine = (0.49 * nx - 0.43 * ny + 0.77 * nz) / (hypot(nx, ny, nz) || 1)
    const l = color === blue ? 1 : clamp(0.48 + 0.69 * shine, 0.36, 1.16)
    ctx.fillStyle =
      'rgb(' + [(color >> 16) * l, ((color >> 8) & 255) * l, (color & 255) * l + 5].map(Math.round) + ')'
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    for (let i = 1; i < list.length; i++) ctx.lineTo(list[i].x, list[i].y)
    ctx.closePath()
    ctx.fill()
    if (typeof key !== 'string' && p.k * scale > 1.3) {
      ctx.strokeStyle = '#09101a99'
      ctx.lineWidth = 0.55
      ctx.stroke()
    }
  }
  return polys
}

export class LiteCamera {
  constructor(overlay) {
    this.overlay = overlay
    this.light = true
    this.mode = 0
    this.reset()
  }
  setMode(index) {
    this.mode = index
    this.overlay.volume = index === 2 ? null : this
    this.reset()
  }
  resize() {}
  dispose() {}
  reset() {
    this.zoom = 1
    this.twist = 0
    this.tilt = 0
  }
  drag(x, y) {
    if (this.rolled) [x, y] = [y, -x]
    this.twist -= x * 0.007
    this.tilt = clamp(this.tilt + y * 0.005, -0.4, 0.78)
  }
  dolly(f) {
    this.zoom = clamp(this.zoom * f, 0.59, this.watch ? 1.77 : 2.1)
  }
  relative(x, y) {
    return this.rolled ? this.axis(y, -x) : this.axis(x, y)
  }
  axis(x, y) {
    return { x: x * this.c + y * this.s, y: -x * this.s + y * this.c }
  }
  camera(yaw, pitch, d, f, center, cx, cy, rolled = false) {
    this.rolled = rolled
    this.c = cos(yaw)
    this.s = sin(yaw)
    this.cp = cos(pitch)
    this.sp = sin(pitch)
    this.range = d
    this.f = f
    this.center = center
    this.cx = cx
    this.cy = cy
  }
  project(b) {
    const o = this.center,
      x = b.x - o.x,
      y = b.y - o.y,
      z = (b.z || 0) - o.z
    const u = x * this.c - y * this.s,
      v = y * this.c + x * this.s
    const depth = this.range - v * this.cp - z * this.sp,
      k = this.f / max(10, abs(depth))
    const dy = v * this.sp - z * this.cp
    return {
      x: this.cx + (this.rolled ? -dy : u) * k,
      y: this.cy + (this.rolled ? u : dy) * k,
      k,
      depth,
      behind: depth < 6,
    }
  }
  ground(x, y, z) {
    let a = (x - this.cx) / this.f,
      b = (y - this.cy) / this.f
    if (this.rolled) [a, b] = [b, -a]
    const h = z - this.center.z
    const d = (this.sp * this.range - h) / (this.sp + b * this.cp)
    if (d < 1) return null
    const axis = this.axis(d * a, (b * d + h * this.cp) / this.sp)
    return { x: this.center.x + axis.x, y: this.center.y + axis.y }
  }
  updateCamera() {
    const p = this.overlay,
      g = p.g,
      a = g.ship
    const frame = tracked(this),
      follow = !frame && this.mode === 1,
      near = this.zoom > 1.3
    const focus = frame ? frame.ship : follow || near ? a : { x: 0, y: 0, z: 0 }
    const tilt = frame ? frame.tilt : clamp(this.tilt + (follow ? 0.43 : 0.84), 0.14, 1.51)
    const range = follow ? max(476, (388 * p.h) / p.w) : 1660
    const f = follow || frame ? p.h * 1.2 : range * p.factor * 1.037
    const view = !frame && !follow && g.direct && pilotView(p, this, p.h * 1.56)
    if (view) this.camera(view.yaw, view.tilt, view.range, p.h * 1.56, view.center, p.cx, p.cy)
    else if (g.orbit && !frame && !follow) {
      const focal = p.h / (2 * Math.tan((16 * PI) / 180))
      const t = orbitCamera(p, this, focal)
      this.camera(t.heading, t.elevation, t.range, focal, t.center, p.cx, p.cy, t.rolled)
    } else
      this.camera(
        frame ? frame.heading : (p.rotate ? -PI / 2 : follow ? -0.92 : -0.24) + this.twist,
        tilt,
        frame ? (f * frame.ship.d) / frame.diameter : ((follow ? 1 : g.framing) * range) / this.zoom,
        f,
        focus,
        p.cx,
        p.cy - (frame?.rise || 0),
      )
    if (follow && (g.target || g.job)) {
      const q = this.project(g.target || g.job)
      this.cx -= clamp((q.x - p.cx) * 0.4, -p.w * 0.23, p.w * 0.23)
      this.cy -= clamp((q.y - p.cy) * 0.44, -p.h * 0.14, p.h * 0.14)
    }
  }
  draw() {
    const p = this.overlay,
      g = p.g,
      a = g.ship
    this.updateCamera()
    const c = p.c
    c.drawImage(p.background, 0, 0, p.w, p.h)
    const all = [...g.rocks, ...g.craft, ...g.drones, ...g.swarm, ...g.missiles, ...(g.wreck ? g.jobs : [])]
    for (const p of g.air?.pods || [])
      if (p.phase !== 'aboard') {
        all.push(p)
        if (p.drone) all.push(p.drone)
      }
    all.sort((a, b) => this.project(b).depth - this.project(a).depth)
    for (const b of all) {
      if (b.hp <= 0 || b.wait > 0) continue
      const h = this.project(b)
      if (h.behind) continue
      if (b.design != null && !b.derelict) {
        drawObject(c, this, 'rock' + b.design, b, b.r, g.elapsed * 0.047 + b.id, g.elapsed * 0.019)
        continue
      }
      if (b.rescue) {
        if (h.k * b.d > 18) drawObject(c, this, 'drone', b, b.d / 100, b.angle)
        continue
      }
      const drone = b.age != null
      const key = b.from
        ? b.human
          ? 'rocket'
          : 'hostile'
        : drone
          ? b.kind === 5
            ? 'strikeDrone'
            : b.fighter
              ? 'fighter'
              : 'drone'
          : liveKit(b) || (b.human ? 0 : 'wreck')
      const size = b.d || (drone ? 31 : b.from ? 20 : 136)
      const grid = b.stats?.grid
      if (grid) {
        const center = grid.center.map((v, i) => v - grid.span.center[i]),
          k = size / grid.span.length
        const dx = center[0] * k,
          dy = center[2] * k
        drawObject(
          c,
          this,
          key,
          {
            x: b.x + dx * cos(b.angle) - dy * sin(b.angle),
            y: b.y + dx * sin(b.angle) + dy * cos(b.angle),
            z: b.z - center[1] * k,
            pitch: b.pitch,
          },
          size / 100,
          b.angle,
          b.inertial ? 0 : -0.17,
          b,
        )
        c.fillStyle = '#88eeff'
        for (const engine of grid.engines) {
          if (b === a && !(b.main > 1)) continue
          const at = this.project(mountOrigin(b, engine, g.elapsed, 0.5))
          c.beginPath()
          c.arc(at.x, at.y, max(1.6, k * at.k * 0.15), 0, TAU)
          c.fill()
        }
        continue
      }
      if (b.derelict) {
        const [roll, yaw, tilt] = attitude(b, g.elapsed)
        drawObject(c, this, key, { ...b, pitch: -tilt }, 1.47, PI - yaw, roll)
        continue
      }
      drawObject(c, this, key, b, size / 100, b.angle || 0, b.inertial ? 0 : 0.14)
      if (b.craft && (b.phase === 'dock' || b.phase === 'launch')) continue
      if ((b.human || b.from || drone) && !b.disabled?.[2] && (b !== a || b.main > 1)) {
        const d = size * h.k * 0.49
        const u = p.viewAngle(b.angle, b)
        const x = h.x - d * cos(u),
          y = h.y - d * sin(u)
        const w = max(2.5, d * 0.13)
        c.fillStyle = b.human || b.craft ? '#8aeaff' : '#ff964a'
        c.beginPath()
        c.arc(x, y, w * 0.55, 0, TAU)
        c.fill()
      }
    }
  }
  inspect(c, id, w, h) {
    const origin = { x: 0, y: 0, z: 0 }
    const size = isGrid(id) ? min(w * 0.73, h * 0.83) : min(w * 0.79, h * 1.49)
    this.camera(
      -0.59 + this.twist,
      clamp(0.53 + this.tilt, 0.05, 1.49),
      215,
      215 * size * 0.01 * this.zoom,
      origin,
      w * 0.5,
      h * 0.5,
    )
    drawObject(c, this, id, origin, 1, PI, 0.08)
  }
}
export function cameraGestures(canvas, view, tap) {
  const fingers = new Map()
  function span() {
    const [a, b] = fingers.values()
    return hypot(a.x - b.x, a.y - b.y)
  }
  canvas.onpointerdown = (e) => {
    if (!view() && !tap()) return
    const a = canvas.getBoundingClientRect()
    if (!a.width) return
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, moved: false })
    if (fingers.size > 1) for (const p of fingers.values()) p.moved = true
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove = (e) => {
    const p = fingers.get(e.pointerId),
      v = view()
    if (!p || !v) return
    const x = e.clientX - p.x,
      y = e.clientY - p.y
    if (!p.moved && hypot(x, y) < 5) return
    const paired = fingers.size === 2
    const d = paired ? span() : 0
    p.moved = true
    p.x = e.clientX
    p.y = e.clientY
    if (paired && d > 3) v.dolly(span() / d)
    else v.drag(x, y)
    v.refresh?.()
  }
  canvas.onpointerup = (e) => {
    const p = fingers.get(e.pointerId)
    const a = canvas.getBoundingClientRect()
    if (p && !p.moved) tap()?.pick(e.clientX - a.left, e.clientY - a.top)
    fingers.delete(e.pointerId)
  }
  canvas.onpointercancel = canvas.onlostpointercapture = (e) => fingers.delete(e.pointerId)
  canvas.addEventListener(
    'wheel',
    (e) => {
      const v = view()
      if (!v) return
      e.preventDefault()
      v.dolly(Math.exp(-0.002 * clamp(e.deltaY, -150, 150)))
      v.refresh?.()
    },
    { passive: false },
  )
}
