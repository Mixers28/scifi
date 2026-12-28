// Local ship coordinates: X is the spine, -X is the bow. A single indexed batch
// per surface type keeps the small handrails, windows and panel seams affordable.
import * as T from 'three'
import { plateSkin } from './surface.js'
import { fixtures } from './sol/fittings.js'
import { paint } from './sol/yard.js'

const TAU = Math.PI * 2,
  PI = Math.PI
const white = 0xe1e3e2,
  ceramic = 0xcfceca,
  pearl = 0xf2f2eb,
  alloy = 0x949ca5,
  steel = 0x56606a,
  charcoal = 0x303643,
  black = 0x151921,
  carbon = 0x20232b,
  orange = 0xf87923,
  ochre = 0xd9943a,
  solar = 0x162653,
  light = 0xabebff,
  red = 0xff3020,
  amber = 0xffad41,
  blue = 0x59baff
const axisX = [0, 0, -PI / 2],
  axisZ = [PI / 2, 0, 0],
  origin = [0, 0, 0]
const vec = (...p) => new T.Vector3(...p)
const boxGeo = new T.BoxGeometry()
const geometryCache = new Map()
function geo(key, make) {
  if (!geometryCache.has(key)) geometryCache.set(key, make())
  return geometryCache.get(key)
}
export class Batch {
  pos = []
  norm = []
  col = []
  indices = []
  add(shape, xf, tint) {
    const vertex = shape.attributes.position,
      norm = shape.attributes.normal
    const n = this.pos.length / 3,
      idx = shape.index?.array
    const v = new T.Vector3(),
      normalMatrix = new T.Matrix3().getNormalMatrix(xf)
    const rgb = new T.Color(tint)
    for (let i = 0; i < vertex.count; i++) {
      v.fromBufferAttribute(vertex, i).applyMatrix4(xf)
      this.pos.push(v.x, v.y, v.z)
      v.fromBufferAttribute(norm, i).applyNormalMatrix(normalMatrix)
      this.norm.push(v.x, v.y, v.z)
      this.col.push(rgb.r, rgb.g, rgb.b)
    }
    if (idx) for (const i of idx) this.indices.push(n + i)
    else for (let i = 0; i < vertex.count; i++) this.indices.push(n + i)
  }
  mesh(material) {
    const geometry = new T.BufferGeometry()
    for (const [id, data] of [
      ['position', this.pos],
      ['normal', this.norm],
      ['color', this.col],
    ])
      geometry.setAttribute(id, new T.Float32BufferAttribute(data, 3))
    geometry.setIndex(this.indices)
    const mesh = new T.Mesh(geometry, material)
    mesh.castShadow = mesh.receiveShadow = !material.isMeshBasicMaterial
    return mesh
  }
}
// Octagonal pressure vessels with flat armor faces and tapered ends.
export function pressure(length, h, w, cut, r0, r1) {
  const yz = [
    [-h / 2 + cut, -w / 2],
    [h / 2 - cut, -w / 2],
    [h / 2, -w / 2 + cut],
    [h / 2, w / 2 - cut],
    [h / 2 - cut, w / 2],
    [-h / 2 + cut, w / 2],
    [-h / 2, w / 2 - cut],
    [-h / 2, -w / 2 + cut],
  ]
  const vertex = (i, d) => [(d - 0.5) * length, ...yz[i % 8].map((v) => v * (d ? r1 : r0))]
  const points = []
  for (let i = 0; i < 8; i++) {
    const a = vertex(i, 0),
      b = vertex(i + 1, 0),
      c = vertex(i + 1, 1),
      d = vertex(i, 1)
    points.push(...a, ...b, ...c, ...a, ...c, ...d)
    points.push(-length / 2, 0, 0, ...b, ...a, length / 2, 0, 0, ...d, ...c)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  g.computeVertexNormals()
  return g
}
export const transform = (x, y, z, rot = origin, scale = [1, 1, 1]) =>
  new T.Matrix4().compose(
    vec(x, y, z),
    rot.isQuaternion ? rot : new T.Quaternion().setFromEuler(new T.Euler(...rot)),
    vec(...scale),
  )
export function haloMap() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [pos, a] of [
    [0, 1],
    [0.09, 0.95],
    [0.18, 0.6],
    [0.28, 0.36],
    [0.45, 0.16],
    [0.7, 0.05],
    [1, 0],
  ])
    g.addColorStop(pos, 'rgba(255,255,255,' + a + ')')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  return new T.CanvasTexture(canvas)
}
export function carrier(index, flight = false, modular = false, kit = null) {
  const ink = kit ? parseInt(paint[kit.paint].slice(1), 16) : orange
  let seed = 856 + index * 57
  const rand = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const choice = (a) => a[Math.floor(rand() * a.length)]
  let group = new T.Group()
  // The distant LOD removes sub-pixel fittings. The inspection and close
  // flight cameras retain the plate seams and individual array conductors.
  const distant = flight === 'distant'
  let solid = new Batch(),
    lamps = new Batch(),
    cell = new Batch()
  const halo = haloMap()
  let xf = new T.Matrix4()
  const local = (x, y, z, rot, fn) => {
    const old = xf
    xf = xf.clone().multiply(transform(x, y, z, rot))
    fn()
    xf = old
  }
  const draw = (g, x, y, z, col, rot = origin, scale, b = solid) =>
    b.add(g, xf.clone().multiply(transform(x, y, z, rot, scale)), col === orange ? ink : col)
  const box = (x, y, z, l, h, w, color = white, rot = origin, batch = solid) => {
    if (distant && batch === solid && (l * h * w < 0.29 || Math.min(l, h, w) < 0.094)) return
    draw(boxGeo, x, y, z, color, rot, [l, h, w], batch)
  }
  const led = (x, y, z, l, h, w, color = light) => box(x, y, z, l, h, w, color, origin, lamps)
  const cyl = (x, y, z, r, length, color = steel, rot = axisX, n = 12, rt = r, batch = solid) => {
    if (distant) {
      if (r < 0.166 && length < 6) return
      n = r < 1 ? 5 : 8
    }
    const g = geo('c' + [n, rt / r], () => new T.CylinderGeometry(rt / r, 1, 1, n))
    draw(g, x, y, z, color, rot, [r, length, r], batch)
  }
  const beam = (a, b, r = 0.11, col = alloy, sides = 6) => {
    const v = vec(...b).sub(vec(...a))
    const center = vec(...a).lerp(vec(...b), 0.5)
    cyl(
      ...center,
      r,
      v.length(),
      col,
      new T.Quaternion().setFromUnitVectors(vec(0, 1, 0), v.normalize()),
      sides,
    )
  }
  const hull = (x, y, z, l, h, w, c, col, r0 = 1, r1 = 1) =>
    draw(pressure(l, h, w, c, r0, r1), x, y, z, col)
  const lamp = (x, y, z, size, color = light, opacity = 0.86) => {
    if (flight && size < 8) return
    const m = new T.SpriteMaterial({
      map: halo,
      color,
      depthWrite: false,
      transparent: true,
      opacity,
      blending: T.AdditiveBlending,
    })
    const s = new T.Sprite(m)
    s.position.set(x, y, z).applyMatrix4(xf)
    s.scale.set(size, size, 1)
    group.add(s)
  }
  const decal = (text, x, y, z, w, h, rot = origin, ink = '#252b33') => {
    if (flight) return
    const cn = document.createElement('canvas')
    cn.width = 512
    cn.height = 128
    const ctx = cn.getContext('2d')
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'center'
    ctx.fillStyle = ink
    ctx.font = 'bold 122px Arial, sans-serif'
    ctx.scale(496 / ctx.measureText(text).width, 1)
    ctx.fillText(text, (256 / 496) * ctx.measureText(text).width, 69)
    const map = new T.CanvasTexture(cn)
    map.anisotropy = 8
    map.colorSpace = T.SRGBColorSpace
    const m = new T.Mesh(
      new T.PlaneGeometry(w, h),
      new T.MeshPhongMaterial({
        map,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    )
    m.applyMatrix4(xf.clone().multiply(transform(x, y, z, rot)))
    group.add(m)
  }
  function greeble(x, y, z, l, h, density, top = false) {
    if (distant) return
    // Surface-mounted breaker boxes, handholds and access panels.
    local(x, y, z, top ? [-PI * 0.5, 0, 0] : origin, () => {
      for (let i = 0; i < density; i++) {
        const u = (rand() - 0.5) * l,
          v = (rand() - 0.5) * h,
          w = 0.16 + rand() * 0.84,
          depth = 0.04 + rand() * 0.18
        box(
          u,
          v,
          depth * 0.5,
          w,
          0.11 + rand() * 0.35,
          depth,
          choice([white, steel, alloy, carbon, ceramic, alloy]),
        )
      }
    })
  }
  function vents(x, y, z, l, h, n = 8) {
    box(x, y, z, l, h, 0.12, black)
    if (distant) return
    for (let i = 0; i < n; i++)
      box(x + l * ((i + 0.5) / n - 0.5), y, z + 0.085, (l * 0.52) / n, h * 0.92, 0.095, steel, [0, 0.38, 0])
  }
  function plate(x, y, z, l, h, base = ceramic) {
    box(x, y, z, l, h, 0.24, base)
    if (distant) return
    for (const s of [-1, 1]) {
      box(x - l * 0.4, y + h * 0.39 * s, z + 0.13, 0.12, 0.12, 0.06, steel)
      box(x + l * 0.4, y + h * 0.39 * s, z + 0.13, 0.12, 0.12, 0.06, steel)
    }
  }
  function collar(x, h = 10, w = 10, c = 1.8, thick = 1) {
    hull(x, 0, 0, thick, h, w, c, steel)
    if (distant) return
    for (const s of [-1, 1]) hull(x + s * thick * 0.43, 0, 0, thick * 0.14, h + 0.17, w + 0.17, c, alloy)
    for (const s of [-1, 1])
      for (const k of [-1, 1]) {
        box(x, s * h * 0.28, k * w * 0.5, thick * 0.73, 0.6, 0.45, ochre)
        box(x, s * h * 0.5, k * w * 0.28, thick * 0.73, 0.44, 0.6, carbon)
      }
  }
  function rail(x, y, z, length, supports = 6) {
    if (distant) return
    beam([x - length * 0.5, y, z], [x + length * 0.5, y, z], 0.074, alloy)
    for (let i = 0; i <= supports; i++)
      beam(
        [x - length * 0.5 + (length * i) / supports, y, z],
        [x - length * 0.5 + (length * i) / supports, y - 0.83, z],
        0.065,
        alloy,
      )
  }
  function antenna(x, y, z, length, sign = 1) {
    cyl(x, y, z, 0.44, 0.74, black, origin)
    cyl(x, y + sign * length * 0.5, z, 0.09, length, ceramic, origin, 7, 0.044)
    cyl(x, y + sign * 0.93, z, 0.195, 1.6, steel, origin)
    led(x, y + sign * length, z, 0.14, 0.22, 0.14, red)
    lamp(x, y + sign * length, z, 1.15, red)
  }
  function rack(x, y, z, l, h, w, n = 5) {
    box(x, y, z, l, h, w, charcoal)
    for (let i = 0; i < n; i++) {
      const mid = x + l * ((i + 0.5) / n - 0.5)
      box(mid, y + 0.12, z, l / n - 0.13, h, w + 0.22, choice([alloy, white, ceramic]))
      box(mid, y + h * 0.5 + 0.14, z, l / n - 0.32, 0.09, w * 0.55, steel)
      box(mid, y - 0.2, z + w * 0.5 + 0.11, (l / n) * 0.6, h * 0.41, 0.08, carbon)
    }
  }
  function make_backbone(a, b, span = 3.3, count = 7) {
    const x = (a + b) * 0.5,
      d = (b - a) / count
    cyl(x, 0, 0, span * 0.48, b - a, carbon)
    for (const s of [-1, 1])
      for (const k of [-1, 1]) {
        const y = s * span,
          z = k * span
        cyl(x, y, z, 0.29, b - a, ceramic)
        cyl(x, y * 0.6, z * 0.55, 0.18, b - a, ochre)
        cyl(x, y * 0.5, z * 0.72, 0.31, b - a, steel)
        for (let i = 0; i < count; i++) {
          const start = a + i * d,
            mid = start + 0.5 * d
          beam([start, y, z], [mid, -y, z], 0.118, alloy)
          beam([start, y, z], [mid, y, -z], 0.108, alloy)
          cyl(start, y, z, 0.39, 0.54, steel)
        }
      }
    for (let i = 0; i < count; i++) cyl(a + i * d, 0, 0, span * 0.55, 0.65, alloy)
  }
  function make_array(x, z, width, length, leaves = 3, tilt = 0, rows = 4) {
    for (const s of [-1, 1])
      local(x, 0, 0, [tilt, 0, 0], () => {
        cyl(0, 0, (z + length) * s * 0.5, 0.35, z + length, alloy, axisZ)
        cyl(0, 0, s * (z - 1.4), 1.08, 2.4, steel, axisZ)
        cyl(0, 0, s * (z - 1.4), 1.14, 0.74, ochre, axisZ)
        for (const t of [-1, 1]) {
          beam([t * width * 0.5, 0, s * z], [0, 0, s * z], 0.13, white)
          beam([0, 0, s * (z - 1.8)], [t * width * 0.22, 0, s * z], 0.09, alloy)
        }
        const l = width / leaves,
          h = length / rows
        for (let i = 0; i < leaves; i++) {
          const mid = (i + 0.5) * l - width * 0.5
          box(mid, 0, s * (z + length * 0.5), l - 0.32, 0.16, length, alloy)
          for (let j = 0; j < rows; j++) {
            const zz = s * (z + (j + 0.5) * h)
            box(
              mid,
              0,
              zz,
              l - 0.52,
              0.19,
              h - 0.18,
              choice([solar, 0x101e41, 0x172554, 0x13244c]),
              origin,
              cell,
            )
            for (let k = 1; k < 6; k++)
              box(mid + (k / 6 - 0.5) * (l - 0.54), 0, zz, 0.024, 0.211, h - 0.2, 0x455585)
            for (let k = 1; k < 7; k++)
              box(mid, 0, zz + s * (k / 7 - 0.5) * (h - 0.18), l - 0.48, 0.21, 0.022, 0x4b608b)
            box(mid, 0, zz, l - 0.48, 0.22, 0.054, 0xb6a076)
            if (i === 0 || i === leaves - 1)
              box(
                mid + (i === 0 ? -0.5 : 0.5) * (l - 0.39),
                0,
                s * (z + j * h + 0.15),
                0.23,
                0.23,
                0.3,
                ochre,
              )
          }
        }
        led(width * 0.5 - 0.18, 0, s * (z + length), 0.23, 0.26, 0.26, amber)
        lamp(width * 0.5 - 0.18, 0.18, s * (z + length), 1.1, amber)
      })
  }
  function make_pod(x, l, h, w, role = 'bay') {
    const c = Math.min(h, w) * 0.19
    hull(x, 0, 0, l, h, w, c, steel)
    hull(x, 0, 0, l - 0.55, h + 0.18, w + 0.18, c, alloy)
    for (const s of [-1, 1]) {
      local(x, 0, 0, s === 1 ? origin : [PI, 0, 0], () => {
        const z = w / 2 + 0.15
        for (const t of [-1, 1]) {
          box(0, h * 0.3 * t, z, l - 0.72, 0.28, 0.32, carbon)
          cyl(0, h * 0.35 * t, w * 0.454, 0.13, l - 0.55, alloy, axisX, 6)
          local(0, h * 0.418 * t, w * 0.417, [(t * -PI) / 4, 0, 0], () => {
            const n = Math.ceil(l / 5)
            for (let i = 0; i < n; i++)
              box(
                (l - 0.6) * ((i + 0.5) / n - 0.5),
                0,
                0.035,
                (l - 0.6) / n - 0.06,
                c * 1.29,
                0.3,
                choice([ceramic, white, alloy, white]),
              )
          })
        }
        if (role === 'bay') {
          const slots = Math.round(l / 6)
          const sl = (l - 1) / slots
          for (let i = 0; i < slots; i++) {
            const u = sl * (i + (1 - slots) * 0.5)
            box(u, 0, z, sl - 0.19, h * 0.55, 0.42, ceramic)
            box(u, 0, z + 0.25, sl * 0.8, h * 0.41, 0.26, steel)
            box(u, 0.04, z + 0.4, sl * 0.74, h * 0.32, 0.18, black)
            for (let j = 0; j < 4; j++)
              box(u, -h * 0.094 + j * h * 0.06, z + 0.5, sl * 0.69, h * 0.052, 0.042, 0x353945)
            box(u - sl * 0.35, 0, z + 0.52, 0.14, h * 0.29, 0.11, orange)
            led(u, h * 0.175, z + 0.49, sl * 0.55, 0.16, 0.17, light)
            lamp(u, h * 0.177, z + 0.65, 1.6, blue, 0.48)
            for (let j = 0; j < 4; j++) {
              box(
                u + sl * (j - 1.5) * 0.06,
                -h * 0.213,
                z + 0.25,
                0.17,
                0.46,
                0.13,
                j % 2 === 0 ? orange : black,
                [0, 0, -0.45],
              )
            }
            led(u + sl * 0.338, -h * 0.082, z + 0.52, 0.13, 0.46, 0.12, amber)
            lamp(u + sl * 0.338, -h * 0.082, z + 0.63, 1.24, amber)
            box(u + sl * 0.41, 0, z + 0.275, 0.18, h * 0.29, 0.17, alloy)
            for (const v of [-1, 1]) box(u + sl * 0.29 * v, -h * 0.216, z + 0.26, 0.47, 0.28, 0.22, carbon)
          }
        } else {
          plate(0, 0, z + 0.08, l - 0.72, h * 0.56, white)
          if (role === 'bridge') {
            decal(
              kit?.name?.trim()?.toUpperCase() || ['LV–01', 'PH–02', 'CX–03', 'ND–04'][index],
              -0.08 * l,
              0,
              z + 0.215,
              l * 0.44,
              h * 0.19,
            )
            box(l * 0.318, 0, z + 0.235, l * 0.088, h * 0.56, 0.055, orange)
            box(l * 0.236, 0, z + 0.235, l * 0.025, h * 0.56, 0.055, orange)
            greeble(-0.37 * l, 0, z + 0.23, l * 0.102, h * 0.43, 8)
            for (let j = 0; j < 7; j++) {
              const xx = (j - 4) * l * 0.07
              box(xx, h * 0.207, z + 0.24, l * 0.05, h * 0.059, 0.08, black)
              if (j < 4) led(xx, h * 0.207, z + 0.3, l * 0.039, 0.21, 0.084, j === 1 ? amber : light)
            }
            box(-0.092 * l, -h * 0.18, z + 0.24, l * 0.28, 0.25, 0.085, steel)
            for (let j = 0; j < 3; j++)
              box(0.159 * l, -h * 0.175 + 0.27 * j, z + 0.238, l * 0.112, 0.13, 0.08, steel)
            lamp(-0.22 * l, h * 0.207, z + 0.37, 1.76, amber)
            lamp(-0.01 * l, h * 0.207, z + 0.37, 1.26, blue)
          } else {
            vents(-0.18 * l, 0, z + 0.24, l * 0.42, h * 0.31, 14)
            greeble(0.25 * l, 0, z + 0.21, l * 0.25, h * 0.34, 15)
          }
        }
        const n = Math.round(l / 3)
        for (let i = 0; i < n; i++) {
          const px = (l - 0.52) * ((i + 0.5) / n - 0.5)
          box(
            px,
            h * 0.5 + 0.15,
            0,
            (l - 0.52) / n - 0.1,
            0.25,
            w * 0.56,
            choice([white, white, ceramic, alloy]),
          )
          if (i % 3 === 1) box(px, h * 0.5 + 0.36, 0, (l / n) * 0.43, 0.24, w * 0.47, steel)
        }
        for (const t of [-1, 1]) box(0, h * 0.5 + 0.17, t * w * 0.29, l - 0.51, 0.25, 0.19, charcoal)
        greeble(0, h * 0.5 + 0.25, 0, l - 0.9, w * 0.47, Math.floor(l), true)
        for (const t of [-1, 1]) {
          cyl(0, h * 0.505, t * w * 0.245, 0.125, l - 0.73, white, axisX, 7)
          for (let j = 1; j < n; j++) {
            const px = l * (j / n - 0.5)
            box(px, h * 0.367, t * w * 0.456, 0.18, 0.22, 0.29, steel)
            box(px, h * 0.353, t * w * 0.46, 0.78, 0.25, 0.19, carbon, [t * PI * 0.25, 0, 0])
            if (j % 2 === 0) {
              led(px, h * 0.345, t * w * 0.469, 0.48, 0.14, 0.081, amber)
              lamp(px, h * 0.35, t * w * 0.477, 1.45, amber, 0.67)
            }
          }
        }
      })
      collar(x + s * (l * 0.5 - 0.25), h + 0.38, w + 0.55, c, 0.55)
    }
  }
  function make_hub(x, h = 12) {
    collar(x, h, h, 2, 3.45)
    for (let i = 0; i < 4; i++)
      local(x, 0, 0, [PI * 0.5 * i, 0, 0], () => {
        cyl(0, h * 0.5, 0, 1.52, 1.36, black, origin)
        cyl(0, h * 0.5 + 0.47, 0, 1.57, 0.44, orange, origin)
        box(0, h * 0.5 + 0.89, 0, 2.68, 0.69, 2.68, alloy)
        cyl(0, h * 0.5 + 1.25, 0, 0.96, 0.18, black, origin)
        for (const k of [-1, 1]) led(0, h * 0.5 + 1.28, k, 1.3, 0.22, 0.19, light)
      })
  }
  function nozzle(x, y, z, r) {
    cyl(x, y, z, r * 0.75, r * 1.5, black, axisX, 18, r)
    for (let j = 0; j < 5; j++)
      cyl(x + r * (j * 0.27 - 0.5), y, z, r * (0.84 + j * 0.045), r * 0.12, steel, axisX, 18)
    cyl(x + r * 0.72, y, z, r * 1.015, r * 0.18, 0x6a5041, axisX, 18)
    cyl(x + r * 0.83, y, z, r * 0.89, r * 0.14, index === 4 ? red : blue, axisX, 18, r * 0.89, lamps)
    cyl(x + r * 0.94, y, z, r * 0.65, 0.22, light, axisX, 18, r * 0.65, lamps)
    lamp(x + 1.45 * r, y, z, r * 5.6, index === 4 ? red : 0x489aff, 0.95)
    lamp(x + 1.5 * r, y, z, r * 3.1, index === 4 ? amber : 0x7eeaff, 0.84)
  }
  function make_engines(x, w = 12, h = 12) {
    hull(x, 0, 0, 6, h, w, 1.8, steel, 0.84, 1)
    collar(x + 3, h + 0.55, w + 0.55, 2, 1)
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        const z = a * w * 0.234,
          y = b * h * 0.234
        cyl(x + 1, y, z, Math.min(h, w) * 0.235, 5, alloy)
        nozzle(x + 4.8, y, z, Math.min(h, w) * 0.211)
        box(x, y, a * w * 0.48, 4, h * 0.38, 1, white)
        box(x + 0.9, y, a * w * 0.52, 0.74, h * 0.38, 0.2, orange)
        for (let i = 0; i < 3; i++) box(x - 1.72 + i * 0.42, y, a * w * 0.54, 0.19, h * 0.25, 0.15, black)
      }
    for (const s of [-1, 1]) {
      box(x, s * h * 0.51, 0, 4, 0.8, w * 0.67, ceramic)
      for (const t of [-1, 1]) antenna(x, s * h * 0.5, t * 2, 3.6, s)
    }
  }
  function make_bow(x, h = 10, w = 11) {
    hull(x, 0, 0, 3.8, h, w, 1.85, alloy, 0.8, 1)
    hull(x - 0.44, 0, 0, 1.03, h * 0.92, w * 0.92, 1.77, orange, 0.94, 1)
    hull(x - 1.12, 0, 0, 0.24, h * 0.89, w * 0.89, 1.7, carbon)
    hull(x - 2.12, 0, 0, 0.94, h * 0.76, w * 0.76, 1.45, ceramic)
    hull(x - 2.72, 0, 0, 0.48, h * 0.64, w * 0.66, 1.18, charcoal)
    cyl(x - 3.1, 0, 0, h * 0.28, 0.8, alloy, axisX, 12)
    cyl(x - 3.6, 0, 0, h * 0.22, 0.39, black)
    cyl(x - 3.83, 0, 0, h * 0.17, 0.21, steel)
    cyl(x - 4, 0, 0, h * 0.133, 0.22, carbon)
    for (const s of [-1, 1]) {
      box(x - 2.9, 0, s * w * 0.326, 1.34, h * 0.32, 1, white)
      box(x - 3.6, 0, s * w * 0.326, 0.34, h * 0.2, 0.96, black)
      led(x - 3.8, 0, s * w * 0.326, 0.15, h * 0.119, 0.51, light)
      lamp(x - 3.95, 0, s * w * 0.326, 4.4, 0x39baff)
      lamp(x - 3.91, 0, s * w * 0.326, 2.2, 0x9dfaff)
      for (const j of [-1, 1]) box(x - 1.51, s * 1.2, j * 0.395 * w, 1.3, 0.4, 0.37, steel)
      cyl(x - 3.7, -h * 0.22, s * w * 0.28, 0.23, 3.1, black)
      cyl(x - 6, -h * 0.22, s * w * 0.28, 0.095, 3.6, ceramic, axisX, 7)
      cyl(x - 4.7, -h * 0.22, s * w * 0.28, 0.28, 0.5, orange)
      box(x - 1.29, h * 0.284, s * w * 0.31, 3.2, 1.83, 1.29, white)
    }
    hull(x + 0.35, h * 0.47, 0, 4.2, 2.85, w * 0.54, 0.62, steel, 0.75, 1)
    box(x - 1.71, h * 0.477, 0, 0.4, 1.13, w * 0.415, black)
    for (let i = -2; i <= 2; i++) led(x - 1.96, h * 0.486, i * 0.86, 0.11, 0.42, 0.69, 0x95dfff)
    box(x + 0.08, h * 0.593, 0, 3.84, 0.46, w * 0.47, pearl)
    lamp(x - 2.05, h * 0.48, 0, 4.6, blue, 0.76)
    for (const s of [-1, 1]) {
      beam([x - 1.62, h * 0.6, s * 2.48], [x + 1.8, h * 0.6, s * 2.48], 0.068, alloy)
      for (let j = 0; j < 3; j++) {
        led(x - 0.6 + j * 0.7, h * 0.47, s * w * 0.267, 0.43, 0.24, 0.12, light)
        box(x + 1.6, h * 0.4, s * w * 0.29, 0.3, 1.96, 0.36, carbon)
      }
    }
  }
  function make_bridge(x, h) {
    local(x, h, 0, origin, () => {
      box(0, 0.6, 0, 6, 1.3, 4.7, alloy)
      hull(0, 1.7, 0, 4, 2.6, 4, 0.64, white)
      box(0.32, 3, 0, 4.72, 0.47, 5.26, carbon)
      box(0.32, 3.53, 0, 4.06, 0.57, 4.58, ceramic)
      for (const s of [-1, 1]) {
        for (let i = 0; i < 4; i++) led(-1.5 + i * 1.1, 3, 2.66 * s, 0.8, 0.23, 0.053, light)
        antenna(1.7, 3.79, s * 1.86, s === 1 ? 4.4 : 2.9)
      }
      antenna(-1.27, 3.8, 0, 2.45)
      box(-0.25, 3.98, 0, 1.6, 0.47, 2, steel)
    })
  }
  function make_ring(x, R, t) {
    // Rotating habitat around the truss, assembled in separate arc segments.
    const parts = 36
    for (let i = 0; i < parts; i++) {
      local(x, 0, 0, [(i * TAU) / parts, 0, 0], () => {
        const q = t + 0.15
        box(0, R, 0, 5.4, t, R * 0.178, steel)
        box(0, R, 0, 5.7, q, R * 0.168, choice([ceramic, white, white, alloy]))
        for (const s of [-1, 1]) {
          box(1.27 * s, R + t * 0.47, 0, 0.2, 0.72, R * 0.174, charcoal)
          box(s * 2.88, R - 0.4, 0, 0.1, 0.37, R * 0.169, carbon)
          led(s * 2.993, R - 0.4, 0, 0.12, 0.14, R * 0.06, light)
        }
        if (i % 6 === 0) {
          box(0, R, 0, 6.3, t + 0.65, 2.25, orange)
          box(0, R, 0, 6.45, t + 0.9, 1.09, black)
          beam([-1, 3, 0], [0, R - t / 2, 0], 0.83, ceramic)
          for (const k of [-1, 1]) beam([1, 3, k], [0, R - t / 2, 4 * k], 0.19, alloy)
        }
        if (i % 3 === 0) box(0, R + t * 0.59, 0, 1.96, 0.37, 1.34, steel)
        for (const s of [-1, 1]) box(2 * s, R + t * 0.51, 0, 1.03, 0.33, 2.63, alloy)
        if (i % 3 === 1) lamp(-3.1, R - 0.4, 0, 2.66, blue, 0.5)
      })
    }
  }
  // Gameplay batches the whole ship by material. GLB exports instead retain
  // a transform per major assembly, without changing its vertices or layout.
  function flush() {
    if (solid.pos.length)
      group.add(
        solid.mesh(
          plateSkin(new T.MeshPhongMaterial({ vertexColors: true, specular: 0x51575f, shininess: 18 })),
        ),
      )
    if (cell.pos.length)
      group.add(
        cell.mesh(new T.MeshPhongMaterial({ vertexColors: true, specular: 0x172954, shininess: 24 })),
      )
    if (lamps.pos.length) group.add(lamps.mesh(new T.MeshBasicMaterial({ vertexColors: true })))
  }
  function part(label, make, slot = null) {
    if (!modular) return make
    let i = 0
    return (...args) => {
      const parent = [group, solid, cell, lamps]
      group = new T.Group()
      solid = new Batch()
      cell = new Batch()
      lamps = new Batch()
      const key = typeof slot === 'function' ? slot(...args) : slot
      if (key) group.userData.socket = key
      group.name = label + ' ' + ++i
      make(...args)
      flush()
      if (group.children.length) parent[0].add(group)
      ;[group, solid, cell, lamps] = parent
    }
  }
  const gear =
    kit &&
    fixtures(kit, ink, {
      box,
      cyl,
      beam,
      led,
      lamp,
      hull,
      local,
      array: make_array,
      engines: make_engines,
      pod: make_pod,
      ring: make_ring,
      collar,
      rack,
      nozzle,
      lamps: () => lamps,
    })
  const backbone = part('Primary truss', make_backbone)
  const array = part('Photovoltaic wings', gear?.wings || make_array, 'power')
  const pod = part('Pressure module', gear?.hangar || make_pod, (_x, _l, _h, _w, role = 'bay') =>
    role === 'bay' ? 'bay' : null,
  )
  const hub = part('Docking collar', make_hub)
  const engines = part('Engine cluster', gear?.motor || make_engines, 'engine')
  const bow = part('Forward sensors', make_bow)
  const bridge = part('Command deck', make_bridge)
  const ring = part('Habitat ring', make_ring)
  if (index === 4) {
    // The opposing flagship has twin forked gun rails, an exposed red capacitor,
    // and four distinct thruster nacelles for a clear overhead silhouette.
    const scarlet = 0xde2925,
      iron = 0x39434e,
      em = 0xff5146
    hull(7, 0, 0, 80, 13, 21, 3.6, iron, 0.51, 1.16)
    hull(27, 0, 0, 38, 10, 57, 3, steel, 0.58, 1)
    hull(10, 2, 0, 66, 9, 15, 2.4, alloy, 0.4, 1)
    hull(15, 5, 0, 57, 4, 8, 1.2, scarlet, 0.35, 1)
    for (const s of [-1, 1]) {
      local(0, 0, 0, origin, () => {
        // Angled armored flanks.
        local(17, 0, 21 * s, [0, -s * 0.46, 0], () => {
          hull(0, 0, 0, 57, 9, 16, 3.2, carbon, 0.38, 1)
          hull(1, 1.3, 0, 52, 8, 15, 2, scarlet, 0.42, 0.98)
          hull(4, 2.1, 0, 38, 7.7, 11, 1.4, steel, 0.53, 1)
          for (let i = 0; i < 6; i++) box(3 + i * 2, 6.04, 0, 0.98, 0.5, 7.4, black)
          box(17, 6.22, 0, 2.7, 0.82, 8.2, ceramic)
        })
        // Pincers that enclose the main particle beam.
        local(-9, 1, s * 12, [0, -s * 0.105, 0], () => {
          hull(3, 1, 0, 72, 11, 10.3, 2.1, steel, 0.54, 1.3)
          hull(-13, 1.6, 0, 55, 10.7, 10, 2.4, scarlet, 0.28, 1)
          hull(-11, 2, 0, 48, 11.2, 7.5, 2, ceramic, 0.23, 1)
          box(-27, 3.5, -s * 2.9, 29, 2.8, 1.76, carbon)
          led(-27, 4.98, -s * 2.94, 28, 0.3, 1.02, em)
          lamp(-39, 5, -s * 3, 9, red)
          for (let j = 0; j < 5; j++) box(-4 + j * 2.3, 7.65, 0, 1.54, 1, 3.2, steel)
          cyl(-41, 0, 0, 1.03, 10, black)
          cyl(-44, 0, 0, 1.18, 2.45, alloy)
          led(-46.55, 0, 0, 1.3, 1.68, 1.58, em)
          lamp(-46.64, 0.8, 0, 8, red)
        })
        for (let j = 0; j < 2; j++) {
          local(24 - j * 10, 0, s * (14.7 + 19.5 * j), origin, () => {
            hull(-7, 0, 0, 43, 12, 14, 3, iron, 0.43, 1)
            hull(4, 0.6, 0, 37, 13, 13.9, 3, scarlet, 0.85, 1)
            hull(1, 1.52, 0, 32, 13, 11, 2.5, alloy, 0.83, 1)
            collar(15.5, 15.67, 14, 2.5, 3)
            hull(-3, 6, 0, 24, 5, 7, 1.6, steel, 0.5, 1)
            box(4, 8.5, 0, 7, 1, 5, black)
            for (let k = 0; k < 3; k++) led(1.6 + k * 2.2, 9.1, 0, 0.92, 0.34, 4, em)
            box(10, 8.24, 0, 2, 1.42, 9, scarlet)
            nozzle(23.86, 0, 0, 5.7)
            cyl(-20, 0, 0, 1.7, 24, carbon)
            cyl(-26, 0, 0, 2, 3, ceramic)
            lamp(-32.5, 0, 0, 10, red)
            greeble(0, 8.8, 0, 18, 6, 12, true)
          })
        }
        hull(-5, 2, s * 6.7, 40, 5.7, 4.8, 1.15, black)
        led(-6, 5, s * 6.1, 34, 0.51, 1.62, em)
        lamp(-18, 5.7, s * 6, 10, red)
      })
    }
    for (let i = 0; i < 10; i++) {
      cyl(-26 + i * 3.32, 2, 0, 4.26, 3.42, carbon)
      cyl(-25.8 + i * 3.32, 2, 0, 4.62, 1.38, em, axisX, 12, 4.62, lamps)
      cyl(-27 + i * 3.32, 2, 0, 4.8, 0.51, steel)
    }
    lamp(-29, 5, 0, 21, red)
    lamp(-29, 5, 0, 8, amber)
    hull(23, 5, 0, 30, 8, 16, 2.33, iron, 0.68, 1)
    hull(18, 8, 0, 18, 5, 13, 1.5, scarlet, 0.5, 1)
    box(24, 10, 0, 5.7, 2, 11, ceramic)
    box(14, 10, 0, 8, 2.6, 5.6, black)
    led(11, 11.6, 0, 2.4, 0.35, 5.7, em)
    lamp(11, 12, 0, 11, red)
    nozzle(44, 0, 0, 7)
  } else if (index === 0) {
    backbone(-37, 47, 3.3, 16)
    bow(-49, 10.25, 11.2)
    pod(-39, 16.5, 10.5, 11.35, 'bridge')
    pod(-24.4, 10.4, 9.8, 10.2, 'systems')
    collar(-30, 11, 11.7, 2, 1.47)
    collar(-18.3, 10.85, 11, 1.8, 1.1)
    hub(-10.5, 12.4)
    array(-10.5, 9.5, 24, 29, 3, 0, 5)
    pod(6, 17, 11, 11.6)
    pod(24.4, 17, 11, 11.6)
    collar(15.3, 11.76, 12.33, 2, 1)
    hub(37.2, 10.1)
    pod(43.4, 8.1, 12, 13, 'systems')
    engines(49.8, 14, 13.6)
    bridge(27.2, 5.59)
    for (const s of [-1, 1]) {
      rack(10, 6.15, s * 2, 15, 1.34, 2.1, 6)
      cyl(15, -5.32, s * 3.1, 0.59, 35, alloy)
      beam([-5, 5, s * 3], [3, 8, s * 3], 0.19, ceramic)
      beam([3, 8, s * 3], [32, 8, s * 3], 0.19, white)
      beam([3, 8, s * 3], [3, 5, s * 3], 0.16, steel)
      for (let i = 0; i < 6; i++) beam([3 + i * 4.9, 8, s * 3], [5 + i * 4.9, 5.3, s * 3], 0.075, alloy)
      rail(-37, 6.47, s * 2.6, 14, 5)
      antenna(-32, 5.45, s * 2.4, 2.94)
      antenna(-15, 3.65, s * 3.2, 6.8)
      cyl(-13, 4, s * 4, 0.88, 7, steel)
      cyl(-14.36, 4, s * 4, 0.89, 0.82, orange)
      led(-16.58, 4, s * 4, 0.24, 0.41, 0.71, light)
      lamp(-16.78, 4, s * 4, 2.88, blue)
      cyl(37.24, 0, s * 5.8, 1.6, 5.4, ceramic)
      for (let i = 0; i < 3; i++) cyl(35.6 + i * 1.67, 0, s * 5.8, 1.67, 0.28, i === 0 ? orange : steel)
      cyl(34.48, 0, s * 5.8, 1.14, 0.45, steel)
      cyl(34.19, 0, s * 5.8, 0.81, 0.21, black)
      lamp(33.93, 0, s * 5.8, 1.1, amber)
      for (let j = 0; j < 2; j++) {
        const x = 32.7 - j * 3.18
        box(x, 6.2, s * 2.3, 1.96, 0.84, 1.64, alloy)
        vents(x, 6.36, s * 2.3 + 0.8, 1.5, 0.37, 6)
      }
    }
    rack(-24, 5.54, 0, 7.7, 1.1, 3, 4)
  } else if (index === 1) {
    backbone(-41, 50, 2.58, 16)
    bow(-46, 9, 9.6)
    pod(-36.3, 15.8, 9.25, 10, 'bridge')
    pod(15.9, 16, 9.6, 9.9)
    pod(37.9, 17.58, 9, 10)
    hub(-3, 11.9)
    hub(26.4, 10)
    ring(-3, 21, 4.2)
    array(26.4, 9.7, 13, 18, 2, 0.58, 3)
    array(-25, 7.7, 8, 12, 2, 0.58, 3)
    engines(49, 12.7, 12)
    for (const s of [-1, 1]) {
      local(-3, 0, s * 21, [0, -s * 0.05, 0], () => {
        pod(0, 12.8, 6.74, 7.4, 'systems')
        nozzle(7.47, 0, 0, 2.62)
        cyl(-7.4, 0, 0, 2, 2.2, alloy)
      })
      rail(-35, 5.7, 2.2 * s, 12)
      antenna(-29, 4.9, 1.2 * s, 5.15)
    }
    bridge(37, 4.83)
  } else if (index === 2) {
    backbone(-62, 58, 2.85, 21)
    bow(-59, 8.5, 10)
    pod(-49.2, 15.8, 9, 10.1, 'bridge')
    hub(-36, 10)
    array(-36, 9, 18, 30, 3, 0.48, 5)
    pod(-21, 20, 9.72, 10.7)
    pod(1.2, 22, 10.36, 11.4, 'systems')
    pod(23, 20, 9.72, 10.7)
    hub(38, 10.54)
    array(38, 9, 18, 30, 3, 0.48, 5)
    pod(49, 11.72, 9.6, 10.6, 'systems')
    bridge(17, 5.1)
    engines(58, 13, 13)
    for (const s of [-1, 1]) {
      local(0.8, 0, 10.54 * s, origin, () => {
        pod(0, 17, 6.5, 7)
        nozzle(10, 0, 0, 2.5)
        box(0, 0, -s * 5, 14, 2.4, 4, steel)
        collar(-9, 6, 6, 1.02, 1.38)
      })
      rail(0, 6.37, 2 * s, 50, 17)
      rack(-20, 5.42, s * 1.64, 16, 1.4, 2)
      antenna(-41, 4.75, s * 2, 4.5)
    }
  } else {
    hull(0, 0, 0, 94, 4, 21, 1.5, carbon)
    pod(-32, 29, 7.4, 10.3, 'bridge')
    bow(-48.32, 7.28, 9.7)
    pod(0, 33, 8.66, 10.4, 'systems')
    pod(33, 31, 7.56, 10)
    array(9.5, 18.6, 26, 22, 3, 0.09, 4)
    for (const s of [-1, 1]) {
      local(0, 0, 10.1 * s, origin, () => {
        pod(-26.3, 26, 6.23, 8.1)
        hull(-44, 0, 0, 9.88, 6.1, 7.7, 1.46, steel, 0.51, 1)
        hull(-41, 0, 0, 1.8, 5.89, 7.59, 1.19, orange, 0.9, 1)
        cyl(-47, 0, 0, 1.52, 5.15, black)
        led(-49.6, 0, 0, 0.3, 0.9, 1.73, blue)
        lamp(-49.98, 0, 0, 4, blue)
        pod(1.45, 27, 7.01, 8.39, 'systems')
        pod(29, 26, 6.6, 8.14)
        engines(45, 7.9, 7.1)
        rail(18, 4.56, 1.56 * s, 46)
        for (let i = 0; i < 9; i++) box(-33 + i * 8, 0, -4.8 * s, 6.4, 5.6, 1.8, steel)
      })
      cyl(-49, 0, s * 4, 0.5, 11, steel)
      antenna(26.9, 3.75, s * 9.47, 5)
    }
    bridge(-4, 4.58)
    engines(51.4, 10, 8)
  }
  if (gear) {
    if (kit.gun) gear.plinth()
    if (kit.extra !== 'bare') part('Service collar', gear.accessory, 'extra')()
  }
  flush()
  return group
}
