// The same pressure capsule and articulated recovery vehicle fly in combat
// and in the orbital search camera. Local coordinates, bow toward -X.
import { lightBatch } from './bodies.js'
const white = 0xe7ebee,
  silver = 0x9caec0,
  alloy = 0x5b7085,
  iron = 0x253346,
  dark = 0x0d1523,
  orange = 0xf56522,
  amber = 0xffac29,
  cyan = 0x61eaff,
  glass = 0x193854
const signs = [-1, 1]
const { PI, sin, cos } = Math

export function capsuleModel() {
  const { box, panel, tube, finish } = lightBatch()
  // Blunt nose, ablative rear plate, inset window and integral docking rim.
  tube(-0.88, 0, 0, 0.33, 0.79, 0.69, orange)
  tube(-1.22, 0, 0, 0.265, 0.37, 0.09, iron)
  tube(-1.275, 0, 0, 0.192, 0.192, 0.035, silver)
  tube(-1.301, 0, 0, 0.118, 0.118, 0.028, dark)
  tube(-0.54, 0, 0, 0.8, 0.82, 0.16, iron)
  tube(-0.49, 0, 0, 0.824, 0.824, 0.068, amber, true)
  tube(0.06, 0, 0, 0.805, 0.89, 1.08, white)
  tube(0.39, 0, 0, 0.875, 0.897, 0.39, orange)
  tube(0.58, 0, 0, 0.93, 0.93, 0.08, alloy)
  tube(0.7, 0, 0, 0.89, 0.86, 0.27, iron)
  tube(0.76, 0, 0, 0.9, 0.9, 0.075, silver)
  tube(0.91, 0, 0, 0.92, 0.99, 0.16, orange)
  tube(1.02, 0, 0, 1, 0.96, 0.12, iron)
  tube(1.098, 0, 0, 0.86, 0.86, 0.07, dark)
  tube(1.146, 0, 0, 0.6, 0.6, 0.058, silver)
  for (let j = 0; j < 10; j++) {
    const a = (j * PI) / 5
    const slab = (x, r, l, h, w, c, lit) => box(x, r * cos(a), r * sin(a), l, h, w, c, [a, 0, 0.07], lit)
    slab(-0.058, 0.806, 0.58, 0.046, 0.452, j === 5 ? silver : white)
    slab(0.19, 0.835, 0.055, 0.05, 0.444, iron)
    slab(0.337, 0.857, 0.093, 0.052, 0.25, j % 2 ? white : amber, !(j % 2))
    slab(-0.308, 0.819, 0.07, 0.07, 0.165, alloy)
    slab(-0.32, 0.865, 0.029, 0.035, 0.086, dark)
    slab(0.645, 0.858, 0.125, 0.089, 0.15, alloy)
    slab(0.885, 0.923, 0.057, 0.04, 0.16, white)
  }
  for (const s of signs) {
    panel(-0.27, 0.27, 0.68 * s, 0.72, 0.48, 0.235, 0.8, 0.94, iron, [0, -s * 0.205, 0.056])
    panel(-0.28, 0.27, 0.719 * s, 0.595, 0.363, 0.245, 0.84, 0.9, glass, [0, -s * 0.205, 0.056])
    box(-0.225, 0.4, 0.825 * s, 0.36, 0.025, 0.048, cyan, [0, -s * 0.185, 0.05], true)
    box(-0.156, -0.177, 0.862 * s, 0.096, 0.305, 0.04, orange)
    box(-0.156, -0.177, 0.865 * s, 0.286, 0.09, 0.04, orange)
    box(0.025, -0.738, s * 0.432, 0.85, 0.067, 0.088, silver)
    box(-0.046, -0.81, s * 0.43, 0.49, 0.107, 0.081, iron)
  }
  box(0.007, 0.84, 0, 0.47, 0.13, 0.42, iron)
  box(0.007, 0.945, 0, 0.27, 0.149, 0.27, amber, undefined, true)
  box(0.021, 1.03, 0, 0.163, 0.065, 0.185, white, undefined, true)
  box(0.625, 1.113, 0, 0.052, 0.545, 0.052, alloy, [0, 0, -0.157])
  box(0.67, 1.398, 0, 0.065, 0.077, 0.066, amber, undefined, true)
  const pod = finish()
  pod.name = 'Kite · survival capsule'
  return pod
}

function fork(side) {
  const { panel, box, tube, finish } = lightBatch()
  panel(-0.82, 0, 0, 1.99, 0.27, 0.41, 0.69, 0.97, iron)
  box(-0.78, side * 0.12, 0, 1.615, 0.127, 0.352, orange)
  for (const z of signs) tube(-0.81, side * 0.04, z * 0.19, 0.053, 0.053, 1.55, silver)
  box(-0.33, side * 0.21, 0, 0.84, 0.08, 0.23, white)
  panel(-1.85, -0.055 * side, 0, 0.49, 0.38, 0.53, 0.74, 0.96, white)
  box(-1.895, -0.29 * side, 0, 0.36, 0.138, 0.37, dark)
  box(-1.94, 0.09 * side, 0, 0.139, 0.11, 0.496, amber, undefined, true)
  const part = finish()
  part.position.set(-0.315, 1.255 * side, 0)
  part.name = side === 1 ? 'Dorsal capture arm' : 'Ventral capture arm'
  return part
}
export function tenderModel() {
  const { box, panel, tube, finish } = lightBatch()
  panel(0.32, 0, 0, 1.78, 1.38, 1.8, 0.72, 0.84, white)
  panel(0.69, 0, 0, 0.55, 1.43, 1.83, 0.98, 0.89, orange)
  tube(1.23, 0, 0, 0.65, 0.64, 0.41, iron)
  tube(1.45, 0, 0, 0.67, 0.67, 0.129, alloy)
  tube(1.55, 0, 0, 0.56, 0.58, 0.12, dark)
  tube(1.62, 0, 0, 0.493, 0.493, 0.034, cyan, true)
  tube(1.65, 0, 0, 0.32, 0.32, 0.038, white, true)
  tube(-0.65, 0, 0, 0.53, 0.53, 0.31, iron)
  tube(-0.855, 0, 0, 0.579, 0.587, 0.135, silver)
  tube(-0.973, 0, 0, 0.54, 0.56, 0.117, dark)
  panel(-0.12, 0.73, 0, 0.91, 0.554, 0.974, 0.67, 0.7, orange)
  box(-0.536, 0.736, 0, 0.143, 0.321, 0.642, dark)
  for (const s of signs) {
    box(-0.621, 0.769, s * 0.18, 0.052, 0.104, 0.158, cyan, undefined, true)
    panel(-0.068, s * 0.929, 0, 0.551, 0.843, 0.632, 0.73, 0.85, alloy, [0, 0, s * 0.394])
    box(-0.312, s * 1.238, 0, 0.439, 0.323, 0.551, orange)
    box(0.31, 0.023, s * 1.13, 0.77, 0.482, 0.843, iron)
    tube(0.08, 0, s * 1.56, 0.381, 0.46, 1.45, white)
    tube(0.436, 0, s * 1.56, 0.45, 0.46, 0.463, orange)
    tube(0.667, 0, s * 1.56, 0.475, 0.475, 0.086, silver)
    tube(-0.66, 0, s * 1.56, 0.311, 0.382, 0.246, iron)
    tube(-0.805, 0, s * 1.56, 0.249, 0.257, 0.066, cyan, true)
    tube(0.929, 0, s * 1.56, 0.422, 0.386, 0.385, iron)
    tube(1.138, 0, s * 1.56, 0.35, 0.35, 0.094, alloy)
    tube(1.207, 0, s * 1.56, 0.295, 0.295, 0.071, cyan, true)
    box(0.031, 0, s * 1.96, 0.331, 0.077, 0.035, orange)
    box(0.031, 0, s * 1.96, 0.077, 0.332, 0.035, orange)
    for (let i = 0; i < 4; i++) box(0.1 + i * 0.141, 0.662, s * 0.408, 0.085, 0.098, 0.273, iron)
    box(-0.19, 0.385, s * 1.56, 0.57, 0.113, 0.309, silver)
    box(-0.24, 0.459, s * 1.56, 0.183, 0.059, 0.203, s < 0 ? 0xff4031 : 0x50ffc6, undefined, true)
  }
  const body = finish()
  body.name = 'Ibis · recovery drone'
  body.add(fork(1), fork(-1))
  grip(body, 0)
  return body
}

export function grip(body, closed) {
  const spread = 0.299 * (1 - closed)
  body.children[2].rotation.z = -spread
  body.children[3].rotation.z = spread
}
