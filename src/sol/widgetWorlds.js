// The small Page has a 256 KiB byte cap. Keep the original Earth, Luna,
// Saturn, enemy hull and sky. Shade the remaining tiny disks and rocks
// from deterministic surface fields when the Page starts.
import { random } from './media.js'
const { atan2, sin, cos, hypot, sqrt, max } = Math
const c = document.createElement('canvas')
const size = 144
c.width = c.height = size
const ctx = c.getContext('2d'),
  rnd = random(384402)
const worlds = {
  sun: [255, 175, 32],
  mercury: [174, 166, 156],
  venus: [239, 183, 99],
  mars: [234, 110, 65],
  jupiter: [233, 192, 143],
  uranus: [134, 203, 227],
  neptune: [61, 110, 232],
  io: [232, 183, 83],
  europa: [219, 213, 188],
  titan: [227, 147, 59],
  triton: [204, 183, 173],
  miranda: [179, 175, 162],
  pluto: [207, 156, 135],
  ceres: [148, 158, 167],
  rock0: [152, 136, 121],
  rock1: [148, 148, 151],
  rock2: [193, 172, 156],
  rock3: [198, 155, 121],
  rock4: [174, 169, 153],
}
for (const [id, rgb] of Object.entries(worlds)) {
  const img = ctx.createImageData(size, size)
  const gas = ['jupiter', 'uranus', 'neptune', 'venus'].includes(id)
  const rock = id.startsWith('rock'),
    sun = id === 'sun',
    theta = rnd() * 6
  for (let i = 0; i < size * size; i++) {
    const x = ((i % size) - 72) / 71,
      y = (Math.floor(i / size) - 72) / 71
    const r = hypot(x, y),
      a = atan2(x, y)
    const R = sun ? 0.69 : rock ? 0.83 + 0.067 * sin(a * 6 + theta) + 0.076 * sin(3 * a - theta) : 1
    if (r > R && !sun) continue
    const z = sqrt(max(0, 1 - (r / R) ** 2))
    const t = y - 0.12 * x + 0.09 * z + 0.02 * sin(8 * x + 14 * y)
    const d = gas
      ? 0.16 * sin(27 * t) + 0.1 * cos(61 * t) + 0.065 * sin(130 * t) + 0.06 * rnd()
      : 0.074 * cos(17 * y + sin(11 * x)) + 0.055 * sin(43 * x + 7 * cos(9 * y)) + rnd() * 0.31 - 0.15
    const v = sun
      ? 1.08 + d + 0.22 * z
      : max(0.078, 0.75 * z - 0.63 * x - 0.27 * y) * (1 + d) + 0.11 * (1 - z) ** 4
    for (let k = 0; k < 3; k++) img.data[i * 4 + k] = rgb[k] * v + (gas && d > 0 ? 85 * d : 0)
    img.data[i * 4 + 3] = sun && r > R ? 135 * (1 - (r - R) / 0.33) ** 3 : 255
  }
  ctx.putImageData(img, 0, 0)
  assets['world_' + id] = c.toDataURL()
}
