// All fixtures use the carrier's existing batcher. This keeps the same
// mating surfaces in the exploded viewer, the GLB and both flight LODs.
// Coordinates are in hull space. The positive X end is the stern.
export const gunSeats = [
  [-32.5, 8.1, 0],
  [-36, 7.25, 0],
  [-49, 7.12, 0],
  [-27, 6.58, 0],
]
export const extraSeats = [36.8, -16, 1, -15]
export const anchors = [
  { engine: [52, 0, 0], bay: [20, 0, 5], power: [-10, 0, 22] },
  { engine: [52, 0, 0], bay: [18, 0, 5], power: [26, -10, 14] },
  { engine: [61, 0, 0], bay: [23, 0, 5], power: [-36, -12, 20] },
  { engine: [52, 0, 0], bay: [29, 0, 13], power: [10, -1, 30] },
]
const copper = 0xd19750,
  iron = 0x37404b,
  carbon = 0x17202a,
  silver = 0x9baabc,
  white = 0xe0e5e8,
  aqua = 0x5ceeff,
  lilac = 0xc893ff
const xAxis = [0, 0, -Math.PI / 2],
  zAxis = [Math.PI / 2, 0, 0]
const sides = [-1, 1]
export function fixtures(fit, ink, d) {
  const { box, cyl, beam, led, lamp, hull, local, array, engines, pod, ring, collar, rack, nozzle, lamps } =
    d
  const rot = (x, a, fn) => local(x, 0, 0, [a, 0, 0], fn)
  function motor(x, w = 12, h = 12) {
    const k = fit.engine
    if (!k) return
    if (k === 'main') return engines(x, w, h)
    const r = Math.min(w, h) * 0.5
    hull(x - 0.7, 0, 0, 5.2, h, w, r * 0.27, iron, 0.93, 1)
    collar(x + 1.6, h + 0.25, w + 0.28, 1.4, 1.26)
    for (const s of sides) {
      box(x - 0.8, r * 0.97 * s, 0, 4, 1.2, w * 0.61, white)
      box(x - 1.4, r * 1.07 * s, 0, 0.8, 0.18, w * 0.51, ink)
      box(x - 0.5, 0, s * w * 0.5, 4.3, h * 0.65, 0.72, white)
      box(x + 0.42, 0, s * (w * 0.5 + 0.43), 0.86, h * 0.65, 0.19, ink)
    }
    if (k === 'boost') {
      // A long center bell and six outboard steering bells.
      nozzle(x + 5.47, 0, 0, r * 0.73)
      for (let i = 0; i < 6; i++)
        rot(x, (i * Math.PI) / 3, () => {
          cyl(2.14, r * 0.83, 0, r * 0.255, 3, silver)
          nozzle(4, r * 0.83, 0, r * 0.27)
        })
      return
    }
    if (k === 'cruise') {
      for (let y = -1; y < 2; y++)
        for (let z = -1; z < 2; z++) {
          const yy = y * r * 0.64,
            zz = z * r * 0.64
          cyl(x + 3.7, yy, zz, r * 0.26, 3.1, carbon)
          for (let j = 0; j < 4; j++)
            cyl(x + 2.5 + j * 0.81, yy, zz, r * 0.285, 0.3, j === 3 ? copper : silver)
          cyl(x + 5.34, yy, zz, r * 0.237, 0.25, aqua, xAxis, 12, r * 0.237, lamps())
          lamp(x + 5.64, yy, zz, r * 1.44, aqua)
        }
      return
    }
    const inert = k === 'rift',
      glow = inert ? lilac : aqua
    cyl(x + 4.5, 0, 0, r * 0.65, 5.4, carbon, xAxis, 20, r * 0.62)
    for (let i = 0; i < 4; i++) {
      cyl(x + 2.8 + i * 1.17, 0, 0, r * (0.85 - i * 0.048), 0.56, i % 2 ? copper : iron, xAxis, 20)
      cyl(
        x + 3.2 + i * 1.17,
        0,
        0,
        r * (0.81 - i * 0.04),
        0.18,
        glow,
        xAxis,
        20,
        r * (0.81 - i * 0.04),
        lamps(),
      )
    }
    cyl(x + 7.18, 0, 0, r * 0.58, 0.25, glow, xAxis, 20, r * 0.58, lamps())
    lamp(x + 7.46, 0, 0, r * 4.02, glow)
    const arms = inert ? 6 : 4
    for (let j = 0; j < arms; j++)
      rot(x, ((j + 0.5) * Math.PI * 2) / arms, () => {
        const R = r * 1.25
        beam([0.3, r * 0.58, 0], [4.78, R, 0], r * 0.23, iron)
        box(5.6, R, 0, 8.55, r * 0.26, r * 0.54, carbon)
        box(5.2, R + 0.51, 0, 7.14, r * 0.29, r * 0.57, inert ? iron : white)
        box(4.2, R + 0.56, 0, 0.99, r * 0.31, r * 0.59, ink)
        led(7.96, R + 0.46, 0, 4.04, 0.51, r * 0.61, glow)
        lamp(9.65, R + 0.48, 0, r, glow)
        if (inert) box(7.08, R + 0.24, 0, 1.24, r * 0.39, R * 0.97, copper)
      })
  }
  function wings(x, z, w, len, n = 3, tilt = 0, rows = 4) {
    if (!fit.power) return
    if (fit.power === 'solar') return array(x, z, w, len, n, tilt, rows)
    if (fit.power === 'slim') return array(x, z, w * 0.72, len * 0.65, 2, tilt + 0.21, 3)
    if (fit.power === 'double') {
      // Both booms meet the same slip ring, separated around the truss.
      for (const s of sides) array(x, z, w * 0.88, len * 0.95, n, tilt * 0.3 + s * 0.48, rows)
      return
    }
    const r = Math.min(1, w / 14)
    for (const s of sides)
      rot(x, tilt + s * 0.14, () => {
        const off = s * (z + 6 * r)
        cyl(0, 0, off / 2, 0.71, Math.abs(off), iron, zAxis)
        for (const t of sides) beam([t * 3, 0, s * 2.8], [t * 4 * r, 0, off], 0.4, silver)
        local(0, 0, off, [0, 0, 0], () => {
          hull(0, 0, 0, 12 * r, 6 * r, 7 * r, r, carbon, 0.68, 0.81)
          cyl(0, 0, 0, r * 2.45, r * 13.5, lilac, xAxis, 16, r * 2.45, lamps())
          for (let i = -2; i < 3; i++) {
            cyl(i * 2.37 * r, 0, 0, 4.37 * r, 0.95 * r, i % 2 ? iron : copper, xAxis, 10)
            cyl((i * 2.37 + 0.75) * r, 0, 0, 4.02 * r, r * 0.24, lilac, xAxis, 10, 4.02 * r, lamps())
          }
          for (const k of sides) {
            box(0, k * 4.26 * r, 0, 11 * r, 0.99 * r, 2.72 * r, white)
            box(0, k * 4.35 * r, 0, 3.5 * r, 1.21 * r, 2.88 * r, ink)
            lamp(k * 6.79 * r, 0, 0, 7 * r, lilac)
          }
        })
      })
  }
  function hangar(x, l, h, w, role = 'bay') {
    if (role !== 'bay') return pod(x, l, h, w, role)
    if (!fit.bay) return
    if (fit.bay === 'mixed') return pod(x, l, h, w, role)
    const k = fit.bay,
      forge = k === 'hive',
      miner = k === 'drill',
      tender = k === 'hospital'
    const tag = forge ? lilac : miner ? 0xffaf44 : tender ? 0x63ffb5 : ink
    // Recessed doors with rails terminate at the original pressure flanges.
    hull(x, 0, 0, l - 0.1, h, w, h * 0.18, iron)
    for (const s of sides) {
      collar(x + s * (l - 0.78) * 0.5, h + 0.51, w + 0.64, h * 0.2, 0.74)
      local(x, 0, 0, s > 0 ? [0, 0, 0] : [Math.PI, 0, 0], () => {
        const z = w * 0.5
        box(0, h * 0.5 + 0.14, 0, l * 0.91, 0.57, w * 0.66, white)
        box(0, h * 0.5 + 0.52, 0, l * 0.3, 0.24, w * 0.64, tag)
        for (const a of sides) {
          box(a * l * 0.405, h * 0.5 + 0.52, 0, 0.45, 0.15, w * 0.62, carbon)
          box(0, a * h * 0.31, z, l * 0.93, h * 0.135, 1.38, white)
          box(-l * 0.33, a * h * 0.31, z, 1.42, h * 0.14, 1.56, ink)
          led(0, a * h * 0.232, z + 0.4, l * 0.8, 0.17, 0.16, tag)
        }
        box(0, 0, z, l * 0.9, h * 0.43, 0.56, carbon)
        if (miner) {
          for (let j = -1; j < 2; j++) {
            const u = l * j * 0.278
            box(u, 0, z + 1, l * 0.25, h * 0.49, 2.67, copper)
            box(u, 0, z + 2.16, l * 0.18, h * 0.44, 0.66, carbon)
            for (const m of sides) box(u + m * l * 0.055, 0, z + 2.7, l * 0.043, h * 0.4, 0.62, tag)
          }
        } else if (tender) {
          box(0, 0, z + 1.1, l * 0.81, h * 0.54, 2.66, white)
          led(0, 0, z + 2.6, h * 0.37, h * 0.116, 0.16, tag)
          led(0, 0, z + 2.6, h * 0.116, h * 0.37, 0.16, tag)
          for (const m of sides) rack(l * 0.257 * m, 0, z + 2.25, l * 0.23, h * 0.41, 0.79, 4)
        } else {
          const n = forge ? 6 : 4
          for (let i = 0; i < n; i++) {
            const u = ((i + 0.5 - n * 0.5) * l * 0.83) / n
            box(u, 0, z + 0.81, (l * 0.73) / n, h * 0.41, 1.43, forge ? iron : silver)
            box(u, 0, z + 1.52, (l * 0.55) / n, h * 0.33, 0.3, carbon)
            if (forge) {
              cyl(u, 0, z + 1.81, (l * 0.228) / n, 0.36, tag, zAxis, 6, (l * 0.228) / n, lamps())
              lamp(u, 0, z + 2, 1.78, tag)
            } else {
              box(u, 0, z + 1.98, (l * 0.39) / n, 0.58, 1.3, tag)
              for (const m of sides)
                box(u + (m * l * 0.197) / n, -h * 0.18, z + 1.42, 0.18, 0.27, 2.58, white)
            }
          }
        }
      })
    }
  }
  function accessory() {
    const x = extraSeats[fit.frame],
      r = [8.55, 6.6, 15.7, 16.7][fit.frame]
    if (fit.extra === 'bare') return
    if (fit.extra === 'ring') return ring(x, r + 6, 3.04)
    for (let i = 0; i < 8; i++)
      rot(x, (Math.PI * i) / 4, () => {
        const shield = fit.extra === 'veil'
        const dist = r * (fit.frame >= 2 && i % 4 === 0 ? 0.56 : 1)
        if (fit.extra === 'radiator') {
          if (i % 2 === 0) return
          const length = 18
          box(0, dist + 6, 0, 1.5, length, 1.02, iron)
          box(0, dist + 9, 0, 7.25, length, 0.6, carbon)
          for (let j = 0; j < 12; j++)
            box(0, dist + 0.8 + j * 1.47, 0, 7.16, 0.87, 0.7, j % 3 ? copper : ink)
          return
        }
        if (shield) {
          beam([0, 2, 0], [0, r + 5, 0], 0.6, silver)
          box(0, r + 4, 0, 3.11, 2.01, (r + 4) * 0.75, iron)
          for (const s of sides) led(s * 1.59, r + 4, 0, 0.2, 1.27, (r + 4) * 0.71, aqua)
          box(0, r + 5.32, 0, 3.31, 0.85, 2.25, white)
          lamp(0, r + 5.9, 0, 3.9, aqua)
        } else {
          beam([0, 2, 0], [0, dist, 0], 0.88, iron)
          box(0, dist, 0, 7.84, 1.91, dist * 0.8, iron)
          box(0, dist + 1, 0, 6.86, 0.97, dist * 0.74, white)
          box(0, dist + 1.56, 0, 1.17, 0.22, dist * 0.74, ink)
        }
      })
  }
  function plinth() {
    const [x, y, z] = gunSeats[fit.frame]
    cyl(x, y - 3.25, z, 2.81, 3.7, iron, [0, 0, 0], 16)
    cyl(x, y - 2.29, z, 3.21, 0.47, ink, [0, 0, 0], 16)
  }
  return { motor, wings, hangar, accessory, plinth }
}
