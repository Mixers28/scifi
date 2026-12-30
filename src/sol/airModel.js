// Parametric small ships. -X is forward. The detailed version keeps a
// separate editable assembly for each hardpoint. In combat these collapse
// to one alloy draw and one luminous draw, shared across a flight.
import * as T from 'three'
import { plateSkin } from '../surface.js'
import { Batch, pressure, transform } from '../model.js'
import { performanceOf, airframes, drives, weapons, wingShapes, fittings } from './airframe.js'
const { PI } = Math
const zero = [0, 0, 0],
  axial = [0, 0, -PI / 2],
  cube = new T.BoxGeometry()
const white = 0xe2e6e7,
  pearl = 0xb9c4ce,
  alloy = 0x8494a7,
  steel = 0x566579,
  iron = 0x364050
const charcoal = 0x1a2330,
  gasket = 0x0a101a,
  gold = 0xe0a15d,
  ice = 0x76eaff
const skins = [0xc5d3df, 0xe3e5e1, 0x8394a8]
const signs = [-1, 1]

// Tapered, beveled spars and swept lifting surfaces with a different
// leading and trailing edge at each station. Caps wind out on both sides.
function panel(batch, vertices, col) {
  const a = new T.Vector3(...vertices[0]),
    b = new T.Vector3(...vertices[1]),
    c = new T.Vector3(...vertices[2])
  const n = b.sub(a).cross(c.sub(a)).normalize(),
    rgb = new T.Color(col)
  const start = batch.pos.length / 3
  for (const v of vertices) {
    batch.pos.push(...v)
    batch.norm.push(n.x, n.y, n.z)
    batch.col.push(rgb.r, rgb.g, rgb.b)
  }
  for (let i = 1; i < vertices.length - 1; i++) batch.indices.push(start, start + i, start + i + 1)
}
function beam(batch, near, far, col) {
  panel(batch, [...near].reverse(), col)
  panel(batch, far, col)
  for (let i = 0; i < near.length; i++) {
    const j = (i + 1) % near.length
    panel(batch, [near[i], near[j], far[j], far[i]], col)
  }
}
export function airModel(kit, detail = true) {
  const spec = performanceOf(kit)
  const { frame, wing, gun, drive, aux, color } = spec
  const skin = skins[frame],
    heavy = frame === 2,
    slim = frame === 0
  const root = new T.Group(),
    nozzles = []
  const lengthScale = heavy ? 1.15 : slim ? 0.81 : 1
  const hullWidth = heavy ? 2.64 : slim ? 1.42 : 1.84
  let hull = new Batch(),
    lit = new Batch(),
    glass = new Batch(),
    label,
    slide,
    pivot
  const mat = () => new T.MeshPhongMaterial({ vertexColors: true, specular: 0x728195, shininess: 38 })
  function group(name, side, origin = zero) {
    if (label && (detail || !name)) {
      const part = new T.Group()
      part.name = label
      if (detail) part.userData.pivot = pivot
      if (detail && slide) part.userData.slide = slide
      if (hull.pos.length) part.add(hull.mesh(detail ? plateSkin(mat()) : mat()))
      if (glass.pos.length) {
        const canopy = glass.mesh(
          new T.MeshPhongMaterial({ vertexColors: true, shininess: 110, specular: 0xbbeaff }),
        )
        canopy.material.name = 'Glass'
        part.add(canopy)
      }
      if (lit.pos.length) part.add(lit.mesh(new T.MeshBasicMaterial({ vertexColors: true })))
      root.add(part)
      hull = new Batch()
      lit = new Batch()
      glass = new Batch()
    }
    label = name
    slide = side
    pivot = origin
  }
  const box = (x, y, z, l, h, w, col, rot = zero, b = hull) =>
    b.add(cube, transform(x, y, z, rot, [l, h, w]), col)
  function pod(x, y, z, l, h, w, col, r0 = 1, r1 = 1, rot = zero, b = hull) {
    b.add(pressure(l, h, w, Math.min(w, h) * 0.27, r0, r1), transform(x, y, z, rot), col)
  }
  function cyl(x, y, z, len, r, col, r2 = r, b = hull) {
    b.add(new T.CylinderGeometry(r2, r, len, detail ? 14 : 7), transform(x, y, z, axial), col)
  }
  // A section [x, centre height, radius Y, radius Z] of the pressure hull.
  function shell(A, B, col, b = hull, offset = 0) {
    const section = ([x, y, h, w]) =>
      [
        [1, -0.48],
        [1, 0.48],
        [0.54, 1],
        [-0.55, 1],
        [-1, 0.52],
        [-1, -0.52],
        [-0.55, -1],
        [0.5, -1],
      ].map(([v, u]) => [x, y + v * h, offset + u * w])
    beam(b, section(A), section(B), col)
  }
  const core = lengthScale
  group(airframes[frame].name + ' · Fuselage')
  const prow = [-11.7, -0.42, 0.25, heavy ? 1.2 : 0.24]
  const nose = [heavy ? -9.45 : -8.15, -0.24, 0.72 * core, 0.67 * hullWidth]
  const cheek = [-4.9, -0.13, core * 1.06, hullWidth]
  const hip = [0.5, 0.06, core * 1.54, hullWidth * 1.15]
  const waist = [5.86, 0, 1.37 * core, hullWidth * 1.04]
  const stern = [9.6, 0.1, core, hullWidth * 0.76]
  shell(prow, nose, heavy ? iron : skin)
  shell(nose, cheek, skin)
  shell(cheek, hip, pearl)
  shell(hip, waist, iron)
  shell(waist, stern, steel)
  pod(-11.71, -0.42, 0, 0.53, 0.46, heavy ? 2.13 : 0.42, charcoal, 0.54, 1)
  box(-11.96, -0.405, 0, 0.06, 0.14, heavy ? 1.17 : 0.15, ice, zero, lit)
  pod(2.7, 1.21 * core, 0, 7.3, 0.98, 1.67 * core, pearl, 1, 0.7)
  pod(5.3, 1.4 * core, 0, 3.58, 0.62, 1.32 * core, heavy ? iron : steel, 1, 0.72)
  pod(2.7, -1.26 * core, 0, 9.08, 0.71, 1.55 * core, iron, 1, 0.57)
  for (const sign of signs) {
    const z = hullWidth * sign
    pod(-3.03, -0.14, z * 0.96, 6.8, 1.25 * core, 0.72 * core, skin, 0.42, 1, [0, -sign * 0.067, 0])
    pod(-3.8, 0.13, z * 0.97, 4.54, 0.27, 0.82 * core, color, 0.61, 1, [0, -sign * 0.064, 0])
    pod(2.64, 0.21, z, 6.1, 2.33 * core, 1.86 * core, skin, 1, 0.76)
    pod(2.35, 0.27, z * 1.13, 5.55, 1.12 * core, 1.63 * core, steel, 1, 0.74)
    pod(-5.43, -0.8, z * 0.65, 4.6, 0.31, 0.56, iron, 0.6, 1)
    if (detail) {
      for (let i = 0; i < 6; i++)
        box(1.22 + i * 0.43, 1.45 * core, z, 0.17, 0.09, 0.89 * core, iron, [0, 0, -0.075])
      for (let j = 0; j < 4; j++) box(1.41 + j * 0.64, -0.2, z * 1.57, 0.38, 0.52, 0.072, iron)
      cyl(-7.62, -0.65, z * 0.43, 3, 0.085, gold)
      box(-1.66, -0.02, z * 1.225, 0.37, 0.36, 0.08, ice, zero, lit)
      box(-0.96, -0.02, z * 1.23, 0.61, 0.36, 0.08, iron)
      pod(4.8, -0.69, z * 1.07, 5.9, 0.35, 0.37, gold, 1, 0.87)
      for (let i = 0; i < 5; i++) box(3 + i * 0.61, 1.79 * core, 0, 0.33, 0.09, 0.88 * core, charcoal)
    }
  }
  if (heavy) {
    pod(-7.1, -0.4, 0, 5.34, 1.83, 4.13, iron, 0.65, 1)
    for (const s of signs) {
      pod(-7.1, -0.52, s * 1.91, 6.5, 1.93, 1.19, pearl, 0.56, 1)
      pod(-7.52, -0.32, s * 1.99, 2.61, 2, 0.99, color, 0.83, 0.95)
      cyl(-9.62, -0.79, s * 1.95, 2.66, 0.26, gasket)
    }
  }
  if (heavy || drive === 1) {
    nozzles.push([11.32, 0, 0, core])
    cyl(9.62, 0, 0, 2.61, 0.91 * core, iron, 1.28 * core)
    cyl(10.95, 0, 0, 0.31, 1.29 * core, alloy)
    cyl(11.17, 0, 0, 0.19, 1.08 * core, gasket)
    cyl(11.28, 0, 0, 0.08, 0.88 * core, ice, 0.91 * core, lit)
  }
  group('Flight cabin', 0, [-3.26, 0.87 * core, 0])
  const h = heavy ? 1.33 : slim ? 0.86 : 1,
    wide = heavy ? 1.48 : slim ? 0.84 : 1
  const canopy = [
    [-7.5, 0.26, 0.26, 0.52],
    [-5.25, 0.87, 0.89, 1.08],
    [-3.26, 1.02, 1.18, 1.25],
    [-1.06, 1.11, 1.06, 1.25],
    [0.42, 1.12, 0.81, 1.1],
  ]
  const scaleCabin = ([x, y, a, b]) => [x, y * h, a * h, b * wide]
  for (let i = 0; i < 4; i++) {
    const one = scaleCabin(canopy[i]),
      two = scaleCabin(canopy[i + 1])
    shell(one, two, [0x246589, 0x133854, 0x0b253d, iron][i], detail ? glass : hull)
    if (detail || i === 2)
      pod(
        two[0],
        two[1],
        0,
        i === 2 ? 0.23 : 0.124,
        two[2] * 2 + 0.12,
        two[3] * 2 + 0.11,
        i === 3 ? color : charcoal,
      )
  }
  pod(-1.13, 1.89 * h, 0, 2.72, 0.31, 0.24, pearl)
  if (heavy) pod(-3.32, 2.09 * h, 0, 5.18, 0.21, 0.32, pearl)
  for (const s of signs) {
    pod(-3.25, 0.94 * h, s * 1.17 * wide, 4.9, 0.26, 0.23, pearl, 0.87, 1, [0, 0, 0.084])
    if (detail) {
      pod(-4.61, 1.22 * h, s * 1.16 * wide, 1.27, 0.086, 0.102, ice, 0.93, 1, [0, 0.072 * s, 0.091], lit)
      for (let j = 0; j < 3; j++) box(-0.55 + j * 0.23, 1.12 * h, s * 1.24 * wide, 0.09, 0.26, 0.043, gold)
    }
  }
  const spacing = heavy ? 3.95 : slim ? 2.49 : 3.13
  // Wing sections advance along Z. Laminate armor, stripe inserts and
  // leading-edge radiators exactly follow each profile.
  for (const s of signs) {
    const side = s === 1 ? 'Port' : 'Starboard'
    const span = [9.05, 8.63, 10.82][wing] * (slim ? 0.9 : heavy ? 0.93 : 1)
    const near = [-4.3, 7.12],
      tip = [
        [4.68, 7.46],
        [5.13, 8.51],
        [0.71, 3.94],
      ][wing]
    function foil(from, to, left, right, col, y = 0, thick = 1) {
      const cross = (t) => {
        const edge = near.map((v, i) => v + (tip[i] - v) * t)
        const z = (1 + t * (span - 1)) * s,
          r = (0.44 - 0.29 * t) * thick
        const b = -0.45 + (0.45 + Math.max(0, t - 0.68) * (wing === 2 ? -3.66 : 1.47)) * t + y
        const at = (u) => edge[0] + (edge[1] - edge[0]) * (left + (right - left) * u)
        const shape = [
          [0, 0],
          [0.04, -1],
          [0.95, -1],
          [1, 0],
          [0.95, 1],
          [0.04, 1],
        ].map(([u, v]) => [at(u), b + v * r, z])
        return s > 0 ? shape : shape.reverse()
      }
      beam(hull, cross(from), cross(to), col)
    }
    group(side + ' · ' + wingShapes[wing], s, [(near[0] + near[1]) * 0.5, -0.45, s])
    const stops = detail ? [0, 0.35, 0.54, 0.595, 0.65, 0.68, 0.79, 0.82, 0.95, 1] : [0, 0.63, 0.8, 1]
    const coats = detail
      ? [steel, skin, color, skin, iron, color, charcoal, pearl, color]
      : [skin, color, alloy]
    for (let i = 0; i < stops.length - 1; i++) foil(stops[i], stops[i + 1], 0, 1, coats[i])
    foil(0.19, 0.985, 0, 0.085, iron, 0, 1.07)
    if (detail) {
      foil(0.4, 0.92, 0.75, 0.78, charcoal, 0, 1.05)
      foil(0.44, 0.899, 0.806, 0.95, alloy, 0, 1.03)
      for (const t of [0.447, 0.51, 0.88]) foil(t, t + 0.012, 0.12, 0.91, steel, 0, 1.06)
      for (let i = 0; i < 7; i++) foil(0.424, 0.5, 0.3 + i * 0.055, 0.328 + i * 0.055, iron, 0, 1.09)
    }
    const [lx, rx] = tip
    const tz = s * span,
      ty = wing === 2 ? -1.19 : 0.47
    pod((lx + rx) * 0.5, ty, tz, 5.38, 0.61, 0.59, charcoal, 0.57, 0.82)
    pod(lx - 0.1, ty, tz, 1.49, 0.56, 0.63, skin, 0.5, 0.88)
    cyl(lx - 1.32, ty, tz, 1.64, 0.079, iron)
    box(rx + 0.47, ty, tz, 0.34, 0.24, 0.42, s < 0 ? 0xf44d46 : 0x57ffab, zero, lit)
    if (wing === 2) {
      pod(6.33, -0.22, 6.12 * s, 5.24, 0.37, 1.56, pearl, 0.77, 0.5, [0, -s * 0.21, 0])
      pod(7.41, -0.19, 6.44 * s, 1.07, 0.42, 1.14, color, 0.92, 0.84, [0, -s * 0.21, 0])
    }
    // Backward-swept stabilizers at the roots of the nacelles.
    const fin = (a, b, col) => {
      const section = (t) => {
        const z = (spacing + 0.39 + t * (wing === 0 ? 1.97 : 1.21)) * s
        const x = 4.2 + t * 4.18,
          l = 4.17 - t * 2.81,
          y = 0.43 + t * (wing === 1 ? 1.8 : 3.27)
        return [
          [x, y, z + 0.14],
          [x + l, y, z + 0.14],
          [x + l, y, z - 0.14],
          [x, y, z - 0.14],
        ]
      }
      beam(hull, section(a), section(b), col)
    }
    fin(0, 0.64, wing === 1 ? iron : skin)
    fin(0.64, 0.76, charcoal)
    fin(0.76, 0.93, color)
    fin(0.93, 1, pearl)
    group(side + ' · ' + drives[drive] + ' drive', 0, [2.52, -0.05, s * spacing])
    const z = s * spacing,
      radius = (heavy ? 1.19 : slim ? 0.81 : 0.99) * [0.92, 0.99, 1.18][drive]
    const nacelle = (x, len, r, col, v = 1, w = 1) =>
      pod(x, -0.05, z, len, r * 2 * radius, r * 2 * radius, col, v, w)
    nacelle(3.83, 9.8, 1.2, iron, 0.74, 0.86)
    nacelle(0.56, 3.62, 1.18, skin, 0.63, 1)
    nacelle(2.52, 0.48, 1.25, color)
    nacelle(4.41, 3.2, 1.23, skin, 1, 0.96)
    nacelle(6.67, 1.15, 1.19, alloy, 1, 0.91)
    nacelle(7.56, 0.43, 1.16, color)
    cyl(8.48, -0.05, z, 1.47, 0.99 * radius, charcoal)
    if (drive === 2) {
      for (const sign of signs) pod(5.63, 0.12, z + sign * radius, 6.35, radius * 1.5, 0.69, pearl, 0.87, 1)
    }
    const bell = (y, r, offset) => {
      nozzles.push([11.42, y, z + offset, r])
      cyl(9.43, y, z + offset, 1.15, 0.92 * r, steel, 0.74 * r)
      cyl(10.33, y, z + offset, 1.73, 0.74 * r, iron, 1.14 * r)
      cyl(11.21, y, z + offset, 0.19, 1.15 * r, alloy)
      cyl(11.32, y, z + offset, 0.08, 0.94 * r, gasket)
      cyl(11.38, y, z + offset, 0.07, 0.72 * r, drive === 1 ? 0x52c4ff : ice, 0.74 * r, lit)
      if (detail)
        for (let i = 0; i < 3; i++) cyl(9.28 + i * 0.38, y, z + offset, 0.085, (0.83 + i * 0.04) * r, gold)
    }
    if (drive === 0) for (const offset of signs) bell(-0.05, 0.58 * radius, offset * 0.56 * radius)
    else bell(-0.05, radius, 0)
    if (detail) {
      for (let i = 0; i < 5; i++) box(3.21 + i * 0.47, 1.16 * radius, z, 0.22, 0.089, radius * 1.02, iron)
      for (let i = 0; i < 4; i++) cyl(7.93 + i * 0.3, -0.05, z, 0.117, radius * 1.09, alloy)
      box(5.11, 0.12, z + s * 1.19 * radius, 2.6, 0.48, 0.1, iron)
      for (let j = 0; j < 3; j++)
        box(4.23 + j * 0.52, 0.15, z + s * 1.25 * radius, 0.24, 0.29, 0.1, j === 0 ? ice : gold, zero, lit)
    }
    const hard = (spacing + 0.53) * s
    group(side + ' · ' + weapons[gun].name, 0, [-0.75, -0.47, hard])
    const y = -0.46 - radius * 0.41
    pod(-0.75, -0.47, hard, 4.21, 0.86, 0.71, iron, 0.7, 1)
    if (gun === 0) {
      pod(-2.61, y, hard, 4.21, 0.92, 1.12, pearl, 0.8, 1)
      for (const dz of signs) {
        const bore = hard + dz * 0.24
        cyl(-5.21, y, bore, 3.55, 0.154, iron)
        cyl(-5.32, y, bore, 0.26, 0.197, alloy)
        cyl(-6.94, y, bore, 0.63, 0.189, gasket)
        if (detail) cyl(-6.77, y, bore, 0.094, 0.195, gold)
      }
      pod(-2.55, y, hard, 0.64, 1.01, 1.22, color)
    } else if (gun === 1) {
      pod(-3.35, y, hard, 5, 0.87, 1.11, iron, 0.87, 1)
      for (const sign of signs) pod(-6.7, y + 0.23 * sign, hard, 6.65, 0.22, 0.54, steel, 0.68, 1)
      box(-6.21, y, hard, 6.24, 0.092, 0.33, ice, zero, lit)
      for (let i = 0; i < 6; i++) box(-2.36 - i * 0.47, y, hard, 0.23, 0.92, 1.16, i < 2 ? color : alloy)
      pod(-8.31, y, hard, 0.45, 0.87, 0.69, gasket)
    } else {
      for (const sign of signs) {
        const rail = hard + sign * 0.49
        pod(-1.63, y, rail, 4.36, 0.45, 0.67, iron)
        cyl(-3.6, y - 0.26, rail, 4.73, 0.36, pearl)
        cyl(-5.94, y - 0.26, rail, 0.44, 0.36, color)
        cyl(-6.63, y - 0.26, rail, 1, 0.062, iron, 0.36)
        cyl(-1.1, y - 0.26, rail, 0.37, 0.42, steel)
        if (detail) box(-1.86, y - 0.26, rail, 0.86, 1.13, 0.102, alloy)
      }
    }
  }
  group('Spine · ' + fittings[aux], 0, [3.33, 1.48 * core, 0])
  if (aux === 0) {
    pod(3.33, 1.87 * core, 0, 2.21, 0.73, 1.04, steel, 0.67, 1)
    for (const s of signs) cyl(4.07, 2.06 * core, s * 0.41, 2.26, 0.15, ice, 0.15, lit)
    box(3.35, 2.3 * core, 0, 0.24, 0.085, 0.89, white)
    box(3.35, 2.3 * core, 0, 0.89, 0.085, 0.24, white)
  } else if (aux === 1) {
    for (let i = 0; i < 4; i++)
      pod(1.28 + i * 1.37, 1.66 * core, 0, 1.23, 0.99, 3.06 * core, i === 2 ? color : pearl, 1, 0.85)
  } else
    for (const s of signs) {
      cyl(3.51, 1.48 * core, s * 0.99, 4.85, 0.45, iron)
      for (let i = 0; i < 5; i++)
        cyl(2.1 + i * 0.72, 1.48 * core, s * 0.99, 0.52, 0.49, i === 3 ? color : pearl)
    }

  group()
  root.name = airframes[frame].name
  root.userData = { kit, bow: '-X', up: '+Y', lengthMeters: spec.size }
  // Normalize length to the original fighter mesh's 24-unit contract.
  const bounds = new T.Box3().setFromObject(root, true)
  const scale = 24 / (bounds.max.x - bounds.min.x)
  const xOffset = (bounds.min.x + bounds.max.x) * 0.5
  root.userData.nozzles = nozzles.map(([x, y, z, r]) => [
    (x - xOffset) * scale,
    y * scale,
    z * scale,
    r * scale,
  ])
  for (const piece of root.children) {
    piece.scale.setScalar(scale)
    piece.position.x = -xOffset * scale
  }
  return root
}
