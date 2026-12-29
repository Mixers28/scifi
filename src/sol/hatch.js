// Subtract the open flight lane from the host's actual surface, including
// round shells, trim and running lights. All pieces stay in the host's two
// indexed batches. The transform maps local +X to the direction of departure.
import * as T from 'three'

const cube = new T.BoxGeometry()
const sides = [-1, 1]
const bounds = [
  [0.4, 12],
  [-2.52, 2.52],
  [-5.14, 5.14],
]
function cut(batch, inverse) {
  const { pos, norm, col, indices } = batch
  if (!indices.length) return
  const xyz = [],
    out = [],
    v = new T.Vector3()
  for (let i = 0; i < pos.length; i += 3) v.fromArray(pos, i).applyMatrix4(inverse).toArray(xyz, i)
  function interpolate(a, b, t) {
    const n = pos.length / 3
    for (const data of [xyz, pos, norm, col])
      for (let i = 0; i < 3; i++) data.push(data[3 * a + i] + t * (data[3 * b + i] - data[3 * a + i]))
    v.fromArray(norm, n * 3)
      .normalize()
      .toArray(norm, n * 3)
    return n
  }
  // Keep each part of a triangle that lies outside a clipping plane.
  // A face surviving all six planes lies entirely inside the tunnel.
  main: for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i],
      b = indices[i + 1],
      c = indices[i + 2]
    for (let j = 0; j < 3; j++) {
      const x = xyz[a * 3 + j],
        y = xyz[b * 3 + j],
        z = xyz[c * 3 + j]
      if (Math.max(x, y, z) <= bounds[j][0] || Math.min(x, y, z) >= bounds[j][1]) {
        out.push(a, b, c)
        continue main
      }
    }
    let polygon = [a, b, c]
    for (let j = 0; j < 3; j++)
      for (const sign of sides) {
        const edge = bounds[j][sign === 1 ? 1 : 0],
          inside = [],
          outside = []
        let prev = polygon.at(-1),
          u = (xyz[prev * 3 + j] - edge) * sign
        for (const curr of polygon) {
          const w = (xyz[curr * 3 + j] - edge) * sign
          if ((w < 0 && u > 0) || (w > 0 && u < 0)) {
            const split = interpolate(prev, curr, u / (u - w))
            inside.push(split)
            outside.push(split)
          }
          if (w <= 0) inside.push(curr)
          if (w >= 0) outside.push(curr)
          prev = curr
          u = w
        }
        for (let n = 2; n < outside.length; n++) out.push(outside[0], outside[n - 1], outside[n])
        if (inside.length < 3) continue main
        polygon = inside
      }
  }
  batch.indices = out
}

export function installHatch(solid, lights, matrix, kind, paint, detail = true) {
  const inverse = matrix.clone().invert()
  cut(solid, inverse)
  cut(lights, inverse)
  const alloy = 0x8c9aa3,
    bone = 0xe4e7e7,
    black = 0x080e19,
    steel = 0x334255
  const amber = 0xffb542,
    cold = 0x8fefff
  const stripe = { strike: 0xf56436, drill: 0xffb934, hospital: 0x4ae699, hive: 0xc785ff }[kind] || paint
  function block(x, y, z, w, h, d, tint, glow = false, angle = 0) {
    const local = new T.Matrix4()
      .makeRotationX(angle)
      .scale(new T.Vector3(w, h, d))
      .setPosition(x, y, z)
    ;(glow ? lights : solid).add(cube, local.premultiply(matrix), tint)
  }
  // Blast shutter is deliberately several metres *behind* the flying lip.
  block(0.56, 0, 0, 0.46, 5.3, 10.8, black)
  block(0.84, 0, 0, 0.2, 4.2, 8.78, steel)
  block(0.98, 0, 0, 0.12, 3.84, 8.48, black)
  block(1.06, 0, 0, 0.2, 3.7, 0.23, alloy)
  for (const s of sides) {
    block(4.69, 2.59 * s, 0, 8.78, 0.68, 10.98, black)
    block(4.69, 0, 5.25 * s, 8.8, 5.02, 0.89, black)
    // Chamfered lip. Inboard beams carry the door frame into the pressure shell.
    block(7.64, 2.89 * s, 0, 2.97, 0.84, 10.13, steel)
    block(7.46, 3.27 * s, 0, 3.18, 0.31, 9.47, bone)
    block(8.86, 0, s * 5.21, 0.72, 4.26, 1.09, alloy)
    block(9.26, 0, s * 5.24, 0.19, 3.39, 0.92, black)
    block(9.38, 0, s * 5.24, 0.13, 2.96, 0.33, stripe, true)
    block(9.21, 2.55 * s, 0, 0.24, 0.2, 7.8, s === 1 ? cold : amber, true)
    block(9.26, 3.08 * s, 0, 0.18, 0.28, 4.44, stripe)
    for (const t of sides) {
      block(8.62, 2.28 * s, 4.73 * t, 1.32, 0.86, 1.94, alloy, false, (-s * t * Math.PI) / 4)
      block(9.32, 2.28 * s, 4.73 * t, 0.16, 0.41, 1.89, stripe, false, (-s * t * Math.PI) / 4)
    }
    block(5.08, -2.16, 1.97 * s, 8.86, 0.2, 0.21, alloy)
    block(5.17, -2.08, 3.56 * s, 8.81, 0.13, 0.12, cold, true)
    if (!detail) continue
    for (let j = 0; j < 5; j++) {
      const x = 1.85 + j * 1.5
      block(x, 0, 4.78 * s, 0.25, 4.5, 0.29, steel)
      block(x, 1.42, s * 4.6, 0.92, 0.19, 0.24, cold, true)
      block(x, -1.26, s * 4.6, 0.49, 0.13, 0.24, amber, true)
      block(x, 2.17, 0, 0.24, 0.22, 8.27, steel)
      block(x, -2.21, 0, 0.81, 0.17, 1.72, steel)
      block(x, -2.08, 0.0, 0.59, 0.12, 0.18, amber, true)
      block(1.08, 1.67 - j * 0.76, 2.27 * s, 0.1, 0.065, 4.08, steel)
    }
    for (let j = 0; j < 3; j++)
      block(9.34, 2.98 * s, (j + 2.1) * s, 0.2, 0.44, 0.36, j === 0 ? black : bone)
    block(1.2, 1.58, s * 2.48, 0.19, 0.19, 1.78, stripe, true)
  }
  // Shallow sill, visible from above. Keep the launch axis unobstructed.
  block(9.16, -2.29, 0, 1.52, 0.32, 7.67, steel)
  block(9.79, -2.08, 0, 0.2, 0.11, 6.72, amber, true)
}
