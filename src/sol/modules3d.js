// Independent module meshes in metres. Local +X is the active face (the
// muzzle, exhaust or bay entrance). Mating rings on each side meet at 10 m.
// The same geometry supplies placement, inspection, flight and glTF.
import * as T from 'three'
import { Batch, pressure, transform } from '../model.js'
import { installHatch } from './hatch.js'
import { plated, plating } from './plating.js'
import { plateSkin } from '../surface.js'
import {
  axes,
  adjacent,
  cellMap,
  decode,
  modelSpan,
  pitch,
  positionId,
  slotsById,
  structure,
} from './grid.js'
import { railMount } from './balance.js'
import { paint, parts } from './yard.js'

const v = (...p) => new T.Vector3(...p),
  q = (...rot) => new T.Quaternion().setFromEuler(new T.Euler(...rot))
const { PI, cos, sin, min } = Math,
  h = PI / 2,
  signs = [-1, 1]
const ceramic = 0xe5e6df,
  ice = 0xf8f9f5,
  alloy = 0xb0bac4,
  steel = 0x657180,
  iron = 0x35404f,
  seal = 0x1a202d,
  dark = 0x0d121d,
  copper = 0xc78649,
  amber = 0xff9534,
  blue = 0x72e5ff,
  violet = 0xd485ff
const cube = new T.BoxGeometry()
const forms = new Map()
function geo(key, make) {
  if (!forms.has(key)) forms.set(key, make())
  return forms.get(key)
}
export function orientation(d) {
  const r = [q(0, PI, 0), q(0, 0, 0), q(0, 0, h), q(0, 0, -h), q(0, -h, 0), q(0, h, 0)][d % 6]
  return d < 6 ? r : r.multiply(q(h * Math.floor(d / 6), 0, 0))
}
export const gunScale = (k, rail) =>
  rail ? 0.465 : k === 'rotary' ? 0.62 : k === 'prism' ? 0.49 : k === 'bastion' ? 0.94 : 0.81
export const mountTint = (k) =>
  ({ boost: 0xff932c, vector: 0x30ffe2, rift: 0xc26dff, cruise: 0x5bdaff })[k] || 0x389cff
export const cellXYZ = (c, center = [0, 0, 0], step = pitch) =>
  v(c.x - center[0], c.y - center[1], c.z - center[2]).multiplyScalar(step)

// Generate three vertex-color batches per part at most. Mesh vertices share
// the module's bearing, independent of the direction in which it was built.
export function moduleMesh(c, fit, map, deckMount, { detail = true, flight = false, fast = false } = {}) {
  const k = c.k,
    slot = slotsById[k],
    core = k === 'bridge',
    ink = Number.parseInt(paint[fit.paint].slice(1), 16)
  const node = new T.Group(),
    hull = new Batch(),
    lights = new Batch(),
    photovoltaic = new Batch()
  const sides = detail ? 18 : fast ? 6 : 10,
    zero = [0, 0, 0],
    xRot = [0, 0, -h]
  const pose = new T.Matrix4()
  function add(form, xf, tint, b = hull) {
    b.add(form, xf.premultiply(pose), tint)
  }
  function box(x, y, z, a, b, d, color, rot = zero, batch = hull) {
    add(cube, transform(x, y, z, rot, [a, b, d]), color, batch)
  }
  function lamp(x, y, z, a, b, d, color = blue, rot = zero) {
    box(x, y, z, a, b, d, color, rot, lights)
  }
  function pod(x, y, z, a, b, d, color, left = 1, right = 1, rot = zero) {
    const form = geo(['shell', a, b, d, left, right].join(), () =>
      pressure(a, b, d, min(b, d) * 0.234, left, right),
    )
    add(form, transform(x, y, z, rot), color)
  }
  function tube(x, y, z, len, r, color, r2 = r, b = hull, s = sides) {
    const form = geo(['cyl', r, r2, s].join(), () => new T.CylinderGeometry(r2, r, 1, s))
    add(form, transform(x, y, z, xRot, [1, len, 1]), color, b)
  }
  function ring(x, y, z, r, width, color) {
    const form = geo(
      ['ring', r, width, sides].join(),
      () => new T.TorusGeometry(r, width, detail ? 8 : 4, sides * 2),
    )
    add(form, transform(x, y, z, [0, h, 0]), color)
  }
  function pipe(a, b, r, color, s = detail ? 7 : 4) {
    const start = v(...a),
      dir = v(...b).sub(start)
    const n = dir.length()
    const rot = new T.Quaternion().setFromUnitVectors(v(0, 1, 0), dir.normalize())
    const form = geo('pipe' + s, () => new T.CylinderGeometry(1, 1, 1, s))
    add(form, transform(...start.addScaledVector(dir, n / 2).toArray(), rot, [r, n, r]), color)
  }
  function vent(x, y, z, w, s, count, color = steel) {
    box(x, y, z, w, 1.32, 0.22, seal)
    if (detail)
      for (let i = 0; i < count; i++)
        box(x + ((i + 0.5) / count - 0.5) * w, y, z + s * 0.12, (w * 0.42) / count, 1.23, 0.14, color)
  }
  function panel(x, y, z, a, b, s) {
    box(x, y, z, a, b, 0.38, ceramic)
    box(x - a * 0.41, y, z + s * 0.21, 0.22, b * 0.92, 0.07, steel)
    if (!detail) return
    box(x + a * 0.15, y - b * 0.23, z + s * 0.205, a * 0.39, b * 0.34, 0.07, alloy)
    box(x + a * 0.13, y - b * 0.26, z + s * 0.245, a * 0.18, 0.17, 0.04, iron)
    box(x - a * 0.2, y + b * 0.26, z + s * 0.21, a * 0.18, 0.27, 0.06, ink)
    for (const e of signs) box(x + e * a * 0.4, y - b * 0.33, z + s * 0.24, 0.13, 0.13, 0.08, seal)
  }
  // Sloped decks are made from a chamfered pressure section. Shearing the
  // narrow end lets a mirrored port/starboard pair sweep backwards together.
  function wedge(x, y, z, L, H, W, taper, shear, color, batch = hull) {
    const shape = geo(['w', L, H, W, taper, shear].join(), () => {
      const g = pressure(L, H, W, min(H, W) * 0.235, 1, taper),
        p = g.attributes.position
      for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + shear * (p.getX(i) / L + 0.5))
      g.computeVertexNormals()
      return g
    })
    add(shape, transform(x, y, z), color, batch)
  }
  function globe(x, y, z, rx, ry, rz, color) {
    const n = detail ? 36 : fast ? 10 : 18
    const shape = geo('sphere' + n, () => new T.SphereGeometry(1, n, n / 2))
    add(shape, transform(x, y, z, [0, 0, -h], [ry, rx, rz]), color)
  }
  const neighbors = adjacent(map, c)
  const armored = fit.form === 'rampart',
    sleek = fit.form === 'delta',
    halo = fit.form === 'halo'
  const skin = plated(k, fit.form)
  pose.makeRotationFromQuaternion(core ? orientation(1) : orientation(c.d))
  if (skin) {
    // The plating follows the common keel. On early vessels the shell can
    // also be set on end, e.g. to build a column of pressure compartments.
    const cross = !core && !armored && !sleek && slot !== 'bay' && c.d % 6 >= 2
    const turn = cross ? orientation(c.d) : q(!core && slot !== 'bay' ? Math.floor(c.d / 6) * h : 0, 0, 0)
    const vertex = v()
    plating(c, fit.form, neighbors, ink, detail, (points, color, lit) => {
      const batch = lit ? lights : hull
      const base = batch.pos.length / 3,
        col = new T.Color(color)
      const normal = v(...points[1])
        .sub(v(...points[0]))
        .cross(v(...points[2]).sub(v(...points[0])))
        .normalize()
        .applyQuaternion(turn)
      for (const p of points) {
        vertex.set(...p).applyQuaternion(turn)
        batch.pos.push(vertex.x, vertex.y, vertex.z)
        batch.norm.push(normal.x, normal.y, normal.z)
        batch.col.push(col.r, col.g, col.b)
      }
      for (let i = 2; i < points.length; i++) batch.indices.push(base, base + i - 1, base + i)
    })
  } else if (k === 'drum' || k === 'orb') {
    const round = k === 'orb'
    if (round) {
      globe(0, 0, 0, 8.62, 8.61, 8.61, ceramic)
      for (const dir of signs) {
        tube(6.86 * dir, 0, 0, 1.42, 4.76, iron, 4.76, hull, detail ? 36 : sides)
        tube(7.63 * dir, 0, 0, 0.86, 3.93, alloy)
        ring(dir * 4.34, 0, 0, 7.41, 0.24, steel)
        if (detail) ring(dir * 4.05, 0, 0, 7.67, 0.09, copper)
      }
    } else {
      tube(0, 0, 0, 14.17, 7.19, ceramic, 7.19, hull, detail ? 36 : sides)
      for (const dir of signs) {
        tube(dir * 7.6, 0, 0, 1.88, dir > 0 ? 6.98 : 3.82, steel, dir > 0 ? 3.82 : 6.98)
        tube(dir * 6.56, 0, 0, 1.01, 7.53, iron)
        tube(dir * 6.36, 0, 0, 0.36, 7.61, ink)
        if (detail) for (const x of [2.56, 5.14]) ring(dir * x, 0, 0, 7.24, 0.12, steel)
      }
    }
    const r = round ? 8.81 : 7.41
    tube(0, 0, 0, 1.56, r, seal, r, hull, detail ? 36 : sides)
    for (const s of signs) {
      ring(0.76 * s, 0, 0, r, 0.17, ink)
      tube(8.35 * s, 0, 0, 1.39, 3.66, steel)
      tube(9.11 * s, 0, 0, 0.51, 3.18, copper)
      tube(9.44 * s, 0, 0, 0.29, 2.81, dark)
      tube(9.61 * s, 0, 0, 0.16, 2.14, iron)
      if (detail) ring(9.65 * s, 0, 0, 1.91, 0.11, alloy)
    }
    for (let i = 0; i < 16; i++) {
      const a = (i * PI) / 8,
        cy = cos(a),
        sz = sin(a),
        rot = [a, 0, 0]
      lamp(0, r * cy, r * sz, 1.02, 0.38, i % 4 === 0 ? 1.65 : 0.95, i % 5 === 1 ? amber : blue, rot)
      if (!detail) continue
      if (!round) {
        for (const s of signs) {
          box(3.57 * s, 7.19 * cy, 7.19 * sz, 5.02, 0.18, 2.35, i % 4 === 1 ? alloy : ice, rot)
          box(4.79 * s, 7.32 * cy, 7.32 * sz, 0.84, 0.18, 1.61, i % 4 === 1 ? ink : alloy, rot)
          if (i % 4 === 0)
            for (const b of [-0.47, 0.47])
              pipe(
                [s * 1.07, 7.54 * cy - b * sz, 7.54 * sz + b * cy],
                [s * 6.45, 7.54 * cy - b * sz, 7.54 * sz + b * cy],
                0.16,
                b > 0 ? iron : copper,
              )
        }
      } else if (i % 2 === 0) {
        for (const s of signs) {
          const point = (b) => [8.7 * s * sin(b), 8.68 * cos(b) * cy, 8.68 * cos(b) * sz]
          for (let j = 1; j < 9; j++)
            pipe(point(0.109 * j), point(0.109 * (j + 1)), 0.099, i % 4 ? alloy : copper)
          box(2.48 * s, 8.21 * cy, 8.21 * sz, 1.45, 0.61, 1.54, iron, rot)
          lamp(2.26 * s, 8.56 * cy, 8.56 * sz, 0.33, 0.13, 0.85, amber, rot)
        }
      }
    }
  } else if (k === 'prow' || k === 'fin') {
    const wing = k === 'fin',
      shear = wing ? (c.d % 6 === 4 ? -6.31 : 6.31) : 0,
      H = wing ? 5.16 : 13.61,
      T = wing ? 0.31 : 0.26
    const shell = fit.form === 'rampart' ? steel : fit.form === 'halo' ? iron : ceramic
    wedge(0, 0, 0, 19.55, H, 19.31, T, shear, shell)
    wedge(0.01, 0, 0, 19.81, H * 0.37, 19.83, T, shear, seal)
    for (const side of signs) {
      const tail = side * 9.25
      const tip = shear + tail * T
      const p = (u) => [-9.73 + 19.46 * u, 0, tail + (tip - tail) * u]
      pipe(p(0.06), p(0.94), 0.28, ink)
      pipe(p(0.66), p(0.93), 0.18, amber)
      // Chine lights and narrow composite strips highlight the swept edge.
      const point = (u, m) => [
        -9.54 + u * 19.03,
        side * (H * 0.5 * (1 - u * (1 - T)) + 0.075),
        m * (1 - u * (1 - T)) + shear * u,
      ]
      for (const m of [0, 4.94, -4.94]) {
        pipe(point(0.027, m), point(0.937, m), m === 0 ? 0.29 : 0.15, m === 0 ? ink : steel)
        if (detail) pipe(point(0.03, m + 0.52), point(0.883, m + 0.52), 0.08, copper)
      }
      if (detail)
        for (const u of [0.12, 0.24, 0.58, 0.79]) {
          for (const m of [-1, 1]) pipe(point(u, m * 1.06), point(u, m * 5.38), 0.071, iron)
        }
      lamp(9.83, side * 0.18, shear, 0.11, 0.18, 2.97, blue)
    }
  } else if (k === 'truss') {
    pod(0, 0, 0, 5.83, 5.23, 5.23, iron)
    tube(0, 0, 0, 6.01, 2.17, steel)
    for (const s of signs) {
      box(0, 2.64 * s, 0, 4.6, 0.32, 3.75, ink)
      box(0, 0, 2.64 * s, 4.5, 3.31, 0.32, alloy)
      lamp(0.7, 0.55, 2.87 * s, 1.96, 0.31, 0.17, amber)
    }
  } else if (k === 'tank') {
    pod(0, 0, 0, 16, 7, 7, iron)
    for (const s of signs)
      for (const r of signs) {
        const y = s * 3.39,
          z = r * 3.64
        tube(0, y, z, 12.7, 3.26, ceramic)
        for (const sign of signs) {
          tube(sign * 7.2, y, z, 1.7, sign < 0 ? 2.11 : 3.26, alloy, sign < 0 ? 3.26 : 2.11)
          tube(sign * 8.42, y, z, 0.84, 1.01, iron)
          tube(sign * 5.15, y, z, 0.8, 3.34, ink)
          if (detail) tube(sign * 2.95, y, z, 0.26, 3.31, steel)
        }
        pipe([-8.9, y + s * 1.65, z + r * 2.98], [8.9, y + s * 1.65, z + r * 2.98], 0.18, copper)
      }
    for (const side of signs)
      for (const face of signs)
        pipe([-9, 6.25 * side, 6.73 * face], [9, 6.25 * side, 6.73 * face], 0.31, steel)
  } else if (slot === 'engine') {
    const color = mountTint(k)
    pod(-3.7, 0, 0, 10.77, 12.6, 13.45, steel, 0.65, 1)
    tube(-4.8, 0, 0, 3.72, 6.41, ceramic)
    tube(-7.96, 0, 0, 0.57, 5.27, ink)
    tube(0.3, 0, 0, 1.38, 7.21, iron)
    for (const s of signs) {
      for (const sign of signs) {
        tube(-3, sign * 4.95, s * 4.42, 7.5, 1.16, alloy)
        tube(-4.9, sign * 4.95, s * 4.42, 0.89, 1.26, ink)
        pipe([-6.4, sign * 4.29, s * 5.7], [1.5, sign * 4.6, s * 5.9], 0.3, copper)
      }
      panel(-2, 0, s * 6.73, 5.8, 4, s)
      if (detail) vent(-1.9, 0, s * 6.94, 3.46, s, 7)
      lamp(0.54, 0, s * 7.04, 0.41, 2.18, 0.42, color)
    }
    if (k === 'rift') {
      tube(4, 0, 0, 6.46, 4.15, seal)
      for (let i = 0; i < 3; i++) {
        const x = 2 + i * 2.91
        ring(x, 0, 0, 6.72 - i * 0.41, 0.93, steel)
        tube(x + 0.91, 0, 0, 0.29, 6.83 - i * 0.41, color, 6.83 - i * 0.41, lights)
      }
      tube(8.91, 0, 0, 0.25, 4.11, dark)
      tube(9.12, 0, 0, 0.34, 2.7, 0xe3c3ff, 2.7, lights)
    } else if (k === 'cruise') {
      for (let y = -1; y <= 1; y++)
        for (let z = -1; z <= 1; z++) {
          tube(3.9, y * 4.6, z * 4.6, 6.43, 1.8, ceramic, 2.29)
          tube(7.46, y * 4.6, z * 4.6, 0.92, 2.26, seal)
          tube(8.21, y * 4.6, z * 4.6, 0.64, 1.75, color, 1.69, lights)
          if (detail) ring(6.54, y * 4.6, z * 4.6, 2.15, 0.15, copper)
        }
    } else {
      const centers =
        k === 'main'
          ? [[0, 0, 5.69]]
          : k === 'vector'
            ? [
                [0, -3.63, 3.51],
                [0, 3.63, 3.51],
              ]
            : signs.flatMap((s) => signs.map((t) => [s * 3.59, t * 3.59, 3.37]))
      for (const [y, z, r] of centers) {
        tube(2.36, y, z, 4.16, r * 0.82, alloy, r * 0.5)
        tube(5.89, y, z, 5.74, r * 0.47, iron, r)
        tube(7.69, y, z, 1.24, r * 0.98, steel, r * 1.03)
        tube(8.7, y, z, 1.03, r * 1.07, seal)
        tube(9.28, y, z, 0.18, r * 0.91, 0x152644)
        tube(9.43, y, z, 0.26, r * 0.6, color, r * 0.56, lights)
        tube(9.63, y, z, 0.18, r * 0.34, 0xcaf7ff, r * 0.34, lights)
        if (detail)
          for (let j = 0; j < 6; j++)
            ring(
              3.05 + 0.79 * j,
              y,
              z,
              r * (0.503 + 0.077 * j),
              0.17,
              j === 0 ? ink : j % 2 ? copper : steel,
            )
      }
      if (k === 'vector')
        for (const s of signs)
          for (const t of signs) {
            pod(4.3, s * 4.64, t * 3.87, 9, 1.74, 4.92, ceramic, 1, 0.38)
            lamp(4.84, s * 5.33, t * 3.87, 6, 0.31, 1.6, color)
          }
    }
  } else if (slot === 'gun') {
    pod(-4.89, 0, 0, 8.63, 9.41, 10.74, steel, 0.79, 1)
    tube(-3.25, 0, 0, 5.87, 5.68, iron, 4.98)
    tube(-3.5, 0, 0, 0.81, 5.77, ink)
    for (const s of signs) {
      pod(-5.29, 0, 5.22 * s, 7.21, 6.92, 3.14, ceramic, 0.72, 1)
      box(-5.71, 0, 6.76 * s, 1.61, 5.6, 0.41, ink)
      box(-1.71, -3.32, s * 4.05, 6.72, 1.26, 2.51, alloy)
      lamp(-1.75, -3.27, s * 5.37, 3.21, 0.27, 0.15, k === 'prism' ? violet : amber)
      if (detail) vent(-3.62, 0.5, 6.85 * s, 1.9, s, 4)
    }
    if (!flight) {
      const rail = railMount(c, fit.batteryRail),
        scale = gunScale(k, rail)
      const gun = deckMount(rail, rail && fit.twin, k)
      const matrix = pose.clone().scale(v(scale, scale, scale))
      for (const m of gun.children) {
        m.geometry.applyMatrix4(matrix)
        m.material.dispose()
      }
      // Merge precolored deck meshes into the same per-module batches.
      for (const m of gun.children) {
        const b = m.material.isMeshBasicMaterial ? lights : hull
        const n = b.pos.length / 3,
          g = m.geometry
        for (const pair of [
          ['position', b.pos],
          ['normal', b.norm],
          ['color', b.col],
        ])
          for (const value of g.attributes[pair[0]].array) pair[1].push(value)
        for (const i of g.index.array) b.indices.push(n + i)
        g.dispose()
      }
    }
  } else if (['solar', 'double', 'slim', 'radiator'].includes(k)) {
    // Hinged solar pallets in two rows with individual photovoltaic strips.
    tube(0, 0, 0, 18.61, 1.25, steel)
    tube(-6.82, 0, 0, 4.12, 2.58, alloy)
    tube(-7.91, 0, 0, 0.92, 2.7, ink)
    tube(-2.17, 0, 0, 0.69, 1.51, copper)
    const radiator = k === 'radiator',
      twin = k === 'double',
      w = k === 'slim' ? 4.71 : 7.55
    for (const s of signs) {
      for (const level of twin ? [-2.42, 2.42] : [0]) {
        box(0.83, level, s * (1.32 + w * 0.5), 16.49, 0.52, w, steel)
        const nx = detail ? 8 : 3,
          nz = detail ? 4 : 1
        for (let i = 0; i < nx; i++)
          for (let j = 0; j < nz; j++) {
            const a = 15.96 / nx,
              d = (w - 0.42) / nz
            const z = s * (1.55 + (j + 0.5) * d)
            box(
              0.77 + (i - (nx - 1) / 2) * a,
              level,
              z,
              a - 0.078,
              0.59,
              d - 0.058,
              radiator
                ? i % 3
                  ? 0x7c3932
                  : 0xa84c30
                : [0x16264f, 0x1b3572, 0x1c3162, 0x243f7e][(i + j) % 4],
              zero,
              photovoltaic,
            )
          }
        for (const x of [-7.3, 0.77, 8.85]) {
          pipe([x, level, s * 0.94], [x, level, s * (1.39 + w)], 0.16, alloy)
          if (detail) box(x, level, s * (w + 1.43), 0.96, 0.83, 0.23, ink)
        }
        lamp(8.76, level, s * (w + 1.44), 0.73, 0.47, 0.28, radiator ? amber : blue)
        if (twin) for (const x of [-6, 5.88]) pipe([x, 0, 0], [x, level, s * 2.01], 0.31, iron)
      }
      if (radiator)
        for (let j = 0; j < 5; j++) lamp(1.01, 0.36, s * (j * 1.36 + 2.24), 14.98, 0.11, 0.27, 0xff7145)
    }
  } else if (k === 'ring' || k === 'veil' || k === 'core') {
    const habitat = k === 'ring',
      coil = k === 'veil'
    const tint = coil ? blue : violet
    tube(0, 0, 0, 17.6, 3.51, iron)
    for (const s of signs) {
      tube(6.11 * s, 0, 0, 3.56, 4.21, alloy)
      tube(6.29 * s, 0, 0, 0.78, 4.3, ink)
      tube(8.56 * s, 0, 0, 0.41, 3.74, seal)
    }
    if (habitat) {
      ring(0, 0, 0, 7.47, 1.82, steel)
      for (let j = 0; j < 16; j++) {
        const a = (j * PI) / 8,
          y = cos(a),
          z = sin(a),
          rot = [a, 0, 0]
        if (!(j % 4)) pipe([0, y * 2, z * 2], [0, y * 7.21, z * 7.21], 0.88, alloy)
        pod(0, 7.78 * y, 7.78 * z, 5.61, 3.45, 3.08, j % 4 ? ceramic : ink, 0.87, 0.87, rot)
        box(0, y * 9.54, z * 9.54, 2.31, 0.19, 2.63, seal, rot)
        lamp(0, y * 9.68, z * 9.68, 1.05, 0.12, 1.83, j % 4 ? blue : amber, rot)
      }
    } else {
      for (const x of coil ? [-3.84, 0, 3.84] : [-2.87, 2.87]) {
        ring(x, 0, 0, 7.87, 1.11, iron)
        ring(x + 0.61, 0, 0, 7.45, 0.32, copper)
        tube(x, 0, 0, 0.37, 8.12, tint, 8.12, lights)
        for (let j = 0; j < 8; j++) {
          const a = (j * PI) / 4,
            y = cos(a),
            z = sin(a)
          pod(x, y * 7.55, z * 7.55, 2.99, 3.38, 2.83, j % 2 ? steel : ceramic, 0.79, 1, [a, 0, 0])
          lamp(x, y * 9.19, z * 9.19, 1.99, 0.29, 1.45, tint, [a, 0, 0])
        }
      }
      if (!coil) {
        tube(0, 0, 0, 4.38, 5.77, 0x462b76)
        for (let j = 0; j < 12; j++) {
          const a = (j * PI) / 6
          lamp(0, cos(a) * 5.81, sin(a) * 5.81, 4.29, 0.51, 0.64, violet, [a, 0, 0])
        }
      }
    }
  }
  // Model the occupied connections, including cross-bracing on long booms.
  // Compute occupancy in ship coordinates even if this socket was rolled.
  const tapered = k === 'fin' || k === 'prow'
  if (halo && !tapered) {
    const body = skin || k === 'truss' || k === 'tank'
    pose.identity()
    // Field lenses are canted parallel to the common keel regardless of
    // the local part orientation. Segments bridge adjacent pressure shells.
    pose.makeRotationZ(h)
    if (body) globe(0, 0, 0, 6.83, 9.79, 9.79, 0x33364e)
    if (body || k === 'orb' || k === 'drum') {
      ring(0, 0, 0, 9.43, 0.49, copper)
      ring(0.58, 0, 0, 9.39, 0.21, ink)
      for (const side of signs) {
        ring(side * 3.11, 0, 0, 8.92, 0.49, 0xbaa581)
        if (!neighbors[side > 0 ? 2 : 3] && !core && body) {
          tube(6.89 * side, 0, 0, 1.34, 7.98, iron, 7.98, hull, detail ? 36 : sides)
          ring(side * 7.63, 0, 0, 7.54, 0.36, copper)
          tube(7.69 * side, 0, 0, 0.46, 6.46, ink)
          globe(side * 7.7, 0, 0, 1.91, 5.75, 5.75, 0xe4ecf9)
          ring(side * 9.4, 0, 0, 2.4, 0.29, copper)
        }
        if (detail)
          for (let j = 0; j < 18; j++) {
            const a = (j * PI) / 9
            lamp(1.4 * side, 9.6 * cos(a), 9.6 * sin(a), 0.72, 0.42, 2.24, j % 6 ? violet : blue, [a, 0, 0])
          }
      }
    }
  }
  for (let d = 0; d < 6; d++) {
    if (!neighbors[d]) continue
    const adjacentSkin = plated(neighbors[d].k, fit.form)
    if ((skin && (adjacentSkin || neighbors[d].k === 'prow')) || (k === 'prow' && adjacentSkin)) continue
    pose.makeRotationFromQuaternion(orientation(d))
    if ((armored || sleek || halo) && !tapered) {
      const wide = slot === 'structure' || slot === 'extra'
      if (halo) {
        tube(7.04, 0, 0, 5.92, wide ? 6.19 : 4.07, 0x282e42)
        tube(9.31, 0, 0, 0.63, wide ? 6.51 : 4.37, copper)
      } else {
        const outer = armored ? 16.3 : 14.78
        pod(
          7,
          0,
          0,
          5.99,
          wide ? (armored ? 11.67 : 8.86) : 7.78,
          wide ? outer : 11.58,
          armored ? steel : alloy,
          0.67,
          1,
        )
        if (detail)
          pod(9.59, 0, 0, 0.48, wide ? (armored ? 11.76 : 9) : 7.97, wide ? outer + 0.15 : 11.81, iron)
      }
    }
    if (fast) {
      if (k === 'truss') {
        for (const y of signs) for (const z of signs) box(5.67, y * 2.27, z * 2.27, 7.8, 0.62, 0.62, alloy)
        for (const y of signs) pipe([1.83, y * 2.23, -2.24], [9.22, y * 2.23, 2.24], 0.24, ceramic, 3)
      } else tube(5.1, 0, 0, 8.5, 2.44, iron)
      box(9.19, 0, 0, 1.62, 5.89, 5.89, steel)
      continue
    }
    if (k === 'truss') {
      for (const s of signs) {
        for (const t of signs) pipe([1.53, s * 2.27, t * 2.27], [9.41, s * 2.27, t * 2.27], 0.28, alloy)
        for (let j = 0; j < 2; j++) {
          const a = 2.56 + j * 3.4,
            b = a + 3.4,
            p = j ? 2.27 : -2.27
          pipe([a, s * 2.27, p], [b, s * 2.27, -p], 0.19, steel)
          pipe([a, p, s * 2.27], [b, -p, s * 2.27], 0.19, ceramic)
        }
      }
      box(8.76, 0, 0, 0.59, 5.65, 5.65, iron)
      tube(5.75, 0, 0, 6.64, 0.73, seal)
      pipe([2, 1.2, 0], [9, 1.2, 0], 0.21, ink)
    } else {
      tube(5.21, 0, 0, 8.38, 2.36, iron)
      tube(7.54, 0, 0, 1.84, 2.87, alloy)
      if (detail) for (const s of signs) pipe([2.84, 2.57, s * 1.62], [9.18, 2.57, s * 1.62], 0.17, copper)
    }
    tube(9.11, 0, 0, 0.94, 3.39, steel)
    tube(9.68, 0, 0, 0.64, 3.03, seal)
    tube(9.21, 0, 0, 0.28, 3.43, ink)
    if (detail)
      for (const s of signs) for (const t of signs) box(9.27, 2.32 * s, 2.32 * t, 0.82, 0.74, 0.74, alloy)
  }
  const hatch = c.port || (slot === 'bay' ? { k, d: c.d } : null)
  if (hatch)
    installHatch(hull, lights, pose.makeRotationFromQuaternion(orientation(hatch.d)), hatch.k, ink, detail)
  const mat = new T.MeshPhongMaterial({ vertexColors: true, specular: 0x68737e, shininess: 36 })
  node.add(hull.mesh(detail ? plateSkin(mat) : mat))
  if (lights.pos.length) node.add(lights.mesh(new T.MeshBasicMaterial({ vertexColors: true })))
  if (photovoltaic.pos.length)
    node.add(
      photovoltaic.mesh(new T.MeshPhongMaterial({ vertexColors: true, specular: 0x617bae, shininess: 24 })),
    )
  node.name = (structure[k] || parts[k]).name
  node.userData = {
    cellId: positionId(c),
    item: k,
    cell: [c.x, c.y, c.z],
    d: c.d,
    face: axes[c.d % 6],
    socket: c.port ? 'bay' : slot === 'structure' ? null : slot,
    ...(hatch
      ? {
          launchPort: {
            equipment: hatch.k,
            bearing: hatch.d % 6,
            direction: axes[hatch.d % 6],
            inset: !!c.port,
          },
        }
      : {}),
  }
  return node
}

export function gridHull(fit, deckMount, a = null, detail = true) {
  const ship = new T.Group()
  const cells = decode(fit.grid),
    map = cellMap(cells),
    span = modelSpan(cells)
  const step = (a?.d || 92) / span.length,
    center = a?.stats.grid.center || span.center
  const count = {}
  for (const c of cells) {
    const node = moduleMesh(c, fit, map, deckMount, {
      detail,
      flight: !!a,
      fast: !!a && !detail && cells.length >= 12,
    })
    const pivot = cellXYZ(c, center, step)
    const matrix = new T.Matrix4().makeScale(step / pitch, step / pitch, step / pitch).setPosition(pivot)
    for (const mesh of node.children) mesh.geometry.applyMatrix4(matrix)
    node.userData.pivot = pivot.toArray()
    node.userData.step = step
    node.name += ' ' + (count[c.k] = (count[c.k] || 0) + 1)
    ship.add(node)
  }
  return ship
}
