// A common pressure envelope for neighboring sections. Every plate ends
// at a real structural seam so a hit can still break the ship apart.
// Geometry uses metres, +Y up and +X aft. Both renderers use the same lofts.
import { slotsById } from './grid.js'

export const plated = (k, form) =>
  ['bridge', 'hull', 'armor', 'cargo'].includes(k) ||
  slotsById[k] === 'bay' ||
  (['truss', 'tank', 'core'].includes(k) && ['rampart', 'delta'].includes(form))
const signs = [-1, 1]
const dark = 0x172230,
  shadow = 0x0a101d,
  steel = 0x475669,
  silver = 0x9cabb7,
  pale = 0xd3d9dc,
  ice = 0xf1f3ef
const warm = 0xffb15d,
  blue = 0x8ae5ff

// Sweep clipped octagons along the keel. Each station specifies x, centre
// height, centre offset, half-height and half-beam independently.
function section([x, y, z, h, w], cutY, cutZ) {
  const a = h * (1 - cutY),
    b = w * (1 - cutZ)
  return [
    [-a, -w],
    [a, -w],
    [h, -b],
    [h, b],
    [a, w],
    [-a, w],
    [-h, b],
    [-h, -b],
  ].map(([u, v]) => [x, y + u, z + v])
}
export function plating(c, form, neighbors, ink, detail, face, compact = false) {
  const armored = form === 'rampart',
    lean = form === 'delta',
    core = c.k === 'bridge'
  const broad = armored || lean
  const color = armored ? 0x8895a4 : lean ? ice : pale
  const heavy = c.k === 'armor',
    raised = c.y !== 0,
    outboard = c.z !== 0
  const width = armored ? 9.03 : lean ? 8.94 : 7.9
  const height = armored ? (outboard ? 5.77 : 7.18) : lean ? (outboard ? 4.62 : 5.72) : 6.12
  const port = !!c.port || slotsById[c.k] === 'bay'
  const body = (d) => neighbors[d] && plated(neighbors[d].k, form)
  const endScale = (d) =>
    body(d)
      ? 1
      : neighbors[d]?.k === 'prow'
        ? 0.99
        : neighbors[d]
          ? 0.78
          : port
            ? 0.68
            : d === 1
              ? 0.55
              : 0.29
  const bow = endScale(0),
    aft = endScale(1)
  const weight = (x) => (x < 0 ? 1 - (1 - bow) * (-x / 10) ** 1.65 : 1 - (1 - aft) * (x / 10) ** 1.65)
  const swale = (x) => 1 - (x / 10) ** 2
  const beam = (x) => width * weight(x) * (1 - (raised ? 0.17 : lean ? 0.048 : 0.016) * swale(x))
  const rise = (x) =>
    height * (0.15 + 0.85 * weight(x)) * (1 + (heavy ? 0.056 : outboard ? -0.075 : 0) * swale(x))
  const top = !neighbors[2]
  const profile = (rows, col, cy = 0.48, cz = 0.36, lit = false) => {
    const ring = rows.map((row) => section(row, cy, cz))
    face([...ring[0]].reverse(), col, lit)
    for (let j = 1; j < ring.length; j++)
      for (let i = 0; i < 8; i++) {
        const n = (i + 1) % 8
        face([ring[j - 1][i], ring[j - 1][n], ring[j][n], ring[j][i]], col, lit)
      }
    face(ring.at(-1), col, lit)
  }
  const loft = (xs, fn, col, cy, cz, lit) =>
    profile(
      xs.map((x) => [x, ...fn(x)]),
      col,
      cy,
      cz,
      lit,
    )
  const run = compact ? [-10, 0, 10] : [-10, -4.1, 0, 4.8, 10]
  if (compact) {
    loft(run, (x) => [0, 0, rise(x), beam(x)], color, 0.6, 0.42)
    loft(run, (x) => [-0.09, 0, rise(x) * 0.33, beam(x) + 0.13], dark, 0.41, 0.3)
    for (const s of signs) {
      if (body(s > 0 ? 4 : 5)) loft(run, (x) => [0, s * 6.42, rise(x) * 0.81, 3.58], silver)
      if (body(s > 0 ? 2 : 3)) loft(run, (x) => [s * 6.63, 0, 3.36, beam(x) * 0.7], steel)
      if (detail) loft([-7, 0, 7], (x) => [0, s * (beam(x) + 0.19), 0.18, 0.13], heavy ? ink : blue)
      loft(run, (x) => [rise(x) * 0.94, s * beam(x) * 0.48, 0.45, beam(x) * 0.27], heavy ? steel : pale)
    }
    loft(run, (x) => [rise(x) + 0.2, 0, 0.57, beam(x) * 0.28], heavy || c.k === 'cargo' ? ink : steel)
    if (core && top) {
      profile(
        [
          [-6.1, 5.9, 0, 0.54, 3.2],
          [-1, 7.19, 0, 1.32, 5.79],
          [5.28, 7.2, 0, 0.75, 3.98],
        ],
        ice,
      )
      profile(
        [
          [-5, 6.67, 0, 0.37, 3.42],
          [-1, 7.11, 0, 0.49, 6.01],
          [3.43, 7.1, 0, 0.31, 5.06],
        ],
        dark,
      )
    }
    return
  }
  loft(run, (x) => [0, 0, rise(x), beam(x)], armored ? steel : 0x647284, 0.57, lean ? 0.59 : 0.41)
  // A recessed, continuous dark band ties the two halves of the hull together.
  loft(run, (x) => [-0.09, 0, rise(x) * 0.34, beam(x) + 0.19], dark, 0.31, 0.24)
  for (const s of signs) {
    if (body(s > 0 ? 2 : 3) || neighbors[s > 0 ? 2 : 3]?.k === 'prow') {
      loft(run, (x) => [s * 6.69, 0, 3.303, beam(x) * 0.76], steel, 0.37, 0.31)
      for (const t of signs) {
        loft([-9.92, -3, 3, 9.92], (x) => [s * 6.87, t * beam(x) * 0.657, 3.1, 1.48], color, 0.44, 0.57)
        loft([-9.92, -3, 3, 9.92], (x) => [s * 9.42, t * beam(x) * 0.71, 0.26, 0.73], dark, 0.31, 0.46)
      }
    }
    const flank = s > 0 ? 4 : 5
    if (body(flank) || neighbors[flank]?.k === 'prow') {
      // Skin the shoulder up to a neighboring lateral spar. Keep a shadow
      // line where the panels meet, instead of drawing two internal walls.
      loft(run, (x) => [0, s * 6.4, rise(x) * 0.73, 3.59], steel, 0.36, 0.26)
      for (const t of signs)
        loft([-9.88, 0, 9.88], (x) => [t * rise(x) * 0.68, s * 6.24, 0.57, 3.71], color, 0.42, 0.16)
    } else {
      loft(
        [-9.81, -4, 0, 4.7, 9.81],
        (x) => [0, s * (beam(x) + 0.15), rise(x) * 0.173, 0.16],
        shadow,
        0.32,
        0.3,
      )
      for (const t of signs) {
        // Slender cheek plates carry a changing beam into the next section.
        loft(
          [-9.91, -4, 0, 4.81, 9.91],
          (x) => [t * rise(x) * 0.4, s * (beam(x) - 0.44), rise(x) * 0.201, 0.83],
          t === 1 ? color : silver,
          0.51,
          0.48,
        )
        loft(
          [-9.8, -4, 0, 4.8, 9.8],
          (x) => [t * rise(x) * 0.29, s * (beam(x) + 0.33), 0.12, 0.103],
          t === -1 ? steel : ink,
          0.26,
          0.25,
        )
      }
      if (heavy || c.k === 'tank' || c.k === 'cargo' || c.k === 'core') {
        for (const x of [-6.1, 0, 6.1]) {
          loft(
            [x - 2.67, x + 0.51, x + 2.63],
            (u) => [0, s * (beam(u) + 0.41), rise(u) * (0.62 - (u - x) * 0.05), 0.475],
            x === 0 ? color : silver,
            0.48,
            0.35,
          )
          loft(
            [x - 2.17, x + 1.77],
            (u) => [0, s * (beam(u) + 0.92), rise(u) * 0.365, 0.047],
            x === 0 ? ink : dark,
            0.22,
            0.21,
          )
          if (detail && x)
            for (let j = -2; j <= 2; j++)
              loft(
                [x + j * 0.71 - 0.1, x + j * 0.71 + 0.1],
                (u) => [-0.05, s * (beam(u) + 0.98), 1, 0.015],
                c.k === 'core' ? 0xb692ff : steel,
                0.4,
                0.25,
                c.k === 'core',
              )
        }
      } else {
        for (const x of detail ? [-4.8, -3.13, -1.51, 1, 2.61, 4.23] : [-1.5, 1.5])
          loft(
            [x - 0.51, x + 0.51],
            (u) => [0, s * (beam(u) + 0.355), 0.17, 0.067],
            x > 4 ? warm : blue,
            0.22,
            0.24,
            true,
          )
      }
      if (detail)
        for (const x of [-7.7, 5.9]) {
          loft([x, x + 0.57], (u) => [-0.03, s * (beam(u) + 0.41), rise(u) * 0.54, 0.13], steel, 0.22, 0.29)
          loft(
            [x + 0.1, x + 0.46],
            (u) => [0.2, s * (beam(u) + 0.55), rise(u) * 0.4, 0.058],
            ink,
            0.22,
            0.23,
          )
        }
    }
    if (neighbors[s > 0 ? 2 : 3]) continue
    // Compound upper and lower armor. Long plates run almost to the seam,
    // while the bridge glazing, heat sinks and reinforcement vary by role.
    const deck = (x) => s * rise(x)
    const xs = [-9.95, -3.9, 0, 4.8, 9.95]
    loft(xs, (x) => [deck(x) * 0.844, 0, 0.248 * rise(x), beam(x) * 0.855], color, 0.65, lean ? 0.56 : 0.36)
    loft(xs, (x) => [deck(x) * 1.068, 0, 0.38, beam(x) * 0.41], armored ? steel : silver, 0.57, 0.34)
    for (const t of signs) {
      const thick = c.k === 'armor' || armored
      loft(
        xs,
        (x) => [deck(x) * 0.89, t * beam(x) * 0.623, 0.209 * rise(x), beam(x) * 0.245],
        thick ? 0xb3bdc6 : pale,
        0.63,
        0.6,
      )
      loft(xs, (x) => [deck(x) * 1.099, t * beam(x) * 0.621, 0.086, 0.22], broad ? ink : steel, 0.26, 0.32)
      if (detail) loft(xs, (x) => [deck(x) * 1.095, t * beam(x) * 0.507, 0.047, 0.081], dark, 0.2, 0.19)
    }
    if (s === 1 && core) continue
    if (heavy) {
      for (const t of signs) {
        loft(
          [-9.2, -3.52, 3.22, 9.46],
          (x) => [deck(x) * 1.04, t * beam(x) * 0.354, 0.63 + 0.78 * swale(x), beam(x) * 0.343],
          pale,
          0.62,
          0.47,
        )
        loft(
          [-5.62, -1.15, 2.06, 5.88],
          (x) => [deck(x) * 1.04 + s * 1.31, t * beam(x) * 0.354, 0.24, beam(x) * 0.244],
          steel,
          0.63,
          0.39,
        )
        if (detail)
          for (let j = 0; j < 5; j++)
            loft(
              [j * 1.55 - 3.69, j * 1.55 - 2.83],
              (x) => [deck(x) * 1.04 + s * 1.57, t * beam(x) * 0.354, 0.118, beam(x) * 0.156],
              j === 0 ? ink : dark,
            )
      }
      continue
    }
    const keel = c.k === 'cargo' ? ink : c.k === 'core' ? dark : armored ? 0x617082 : lean ? pale : steel
    loft(
      [-9.83, -4, 0, 4.82, 9.83],
      (x) => [deck(x) * 1.08 + s * 0.39, 0, 0.32, beam(x) * 0.298],
      keel,
      0.36,
      0.42,
    )
    if (lean || armored)
      loft(
        xs,
        (x) => [deck(x) * 1.08 + s * 0.7, 0, 0.11, 0.268],
        c.k === 'core' ? 0xbdabff : lean ? ink : dark,
        0.5,
        0.38,
        c.k === 'core',
      )
    if (!detail) continue
    for (const x of [-6.9, -2.65, 2.63, 7.4]) {
      loft(
        [x - 0.083, x + 0.083],
        (u) => [deck(u) * 1.085 + s * 0.25, 0, 0.27, beam(u) * 0.368],
        dark,
        0.36,
        0.15,
      )
      if (armored || c.k === 'cargo')
        for (const t of signs)
          loft(
            [x - 0.13, x + 0.13],
            (u) => [deck(u) * 1.051, t * beam(u) * 0.638, 0.36, beam(u) * 0.189],
            steel,
            0.38,
            0.17,
          )
    }
    const tag = c.k === 'armor' ? ink : ice
    loft([-2, 1.99], (x) => [deck(x) * 1.08 + s * 0.727, -1.27, 0.068, 0.53], tag, 0.32, 0.45)
  }
  if (core && top) {
    // Raised, raked observation blister with a wraparound armored brow.
    profile(
      [
        [-8.5, 4.17, 0, 0.58, 1.89],
        [-3.62, 6.05, 0, 1.72, 5.92],
        [4.63, 6.65, 0, 1.46, 5.27],
        [8.75, 5.92, 0, 0.6, 2.88],
      ],
      silver,
      0.29,
      0.38,
    )
    profile(
      [
        [-5.51, 6.66, 0, 0.76, 3.28],
        [-2.42, 7.48, 0, 0.82, 5.81],
        [4.19, 7.57, 0, 0.68, 5.17],
      ],
      shadow,
      0.33,
      0.14,
    )
    profile(
      [
        [-5.73, 7.28, 0, 0.25, 3.3],
        [-1.84, 8.41, 0, 0.59, 5.87],
        [3.97, 8.5, 0, 0.51, 5.33],
        [6.15, 7.4, 0, 0.23, 3.7],
      ],
      ice,
      0.64,
      0.39,
    )
    for (const s of signs) {
      loft(
        [-4.66, -2.48],
        (x) => [7.56 + (x + 2.42) * 0.26, s * (5.84 + (x + 2.42) * 0.83), 0.224, 0.18],
        blue,
        0.25,
        0.25,
        true,
      )
      for (let j = 0; j < 5; j++) {
        const x = -2.15 + j * 1.3
        loft(
          [x, x + 0.91],
          (u) => [7.56, s * (5.81 - (u + 2.42) * 0.096), 0.228, 0.103],
          j > 3 ? warm : blue,
          0.2,
          0.25,
          true,
        )
      }
      loft([-0.69, 4.16], (x) => [8.99, s * 2.18, 0.134, 0.4], ink)
    }
    profile(
      [
        [-1.7, 8.93, 0, 0.18, 0.53],
        [2.6, 9.22, 0, 0.53, 1.25],
        [4.28, 9.02, 0, 0.22, 0.8],
      ],
      steel,
    )
  }
}
