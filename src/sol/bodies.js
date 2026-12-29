// Flight models. Each vessel has a shared indexed hull and an emissive
// batch, with negative local X at the bow and positive Y toward the bridge.
import * as T from 'three'
import { Batch, pressure, transform, carrier, haloMap } from '../model.js'
import { plateSkin } from '../surface.js'
import { random } from './media.js'
import { gunSeats } from './fittings.js'
import { gridHull } from './modules3d.js'
import { isGrid } from './grid.js'
import { enemyPlan, systems } from './damage.js'

const { PI, sin, cos, hypot, max, min, abs, exp } = Math
const TAU = 2 * PI
const boxGeometry = new T.BoxGeometry()
const gizmo = new T.Vector3()
const along = [0, 0, -PI / 2]
const graphite = 0x1b2537,
  iron = 0x444c5e,
  steel = 0x8996a9,
  red = 0xe13726,
  amber = 0xff7229,
  ceramic = 0xe5e7ee
const trimColors = [0xf1ad47, 0xff9637, 0x6bfdc6, 0xc799ff, 0x78e4ff]
const common = () => new T.MeshPhongMaterial({ vertexColors: true, specular: 0x778698, shininess: 27 })
export function lightBatch() {
  const hull = new Batch(),
    lit = new Batch()
  return {
    panel(x, y, z, length, height, width, front, back, color, rot, light = false) {
      const surface = pressure(length, height, width, min(height, width) * 0.26, front, back)
      ;(light ? lit : hull).add(surface, transform(x, y, z, rot), color)
    },
    box(x, y, z, l, h, w, c, rot, light = false) {
      ;(light ? lit : hull).add(boxGeometry, transform(x, y, z, rot, [l, h, w]), c)
    },
    tube(x, y, z, r0, r1, l, c, light = false) {
      const surf = new T.CylinderGeometry(r1, r0, l, 10)
      ;(light ? lit : hull).add(surf, transform(x, y, z, along), c)
    },
    finish() {
      const ship = new T.Group()
      ship.add(hull.mesh(common()), lit.mesh(new T.MeshBasicMaterial({ vertexColors: true })))
      return ship
    },
  }
}
// Designed around six physical pivots. Each section has its own two material
// batches. Flight, the fire-control scope and tumbling wreckage share them.
export function raider(kind, d = 100) {
  const dart = kind === 'dart',
    skiff = kind === 'skiff',
    boss = kind === 'archon'
  const heavy = kind === 'cruiser' || boss
  const ship = new T.Group()
  const gold = 0xe29155,
    dark = 0x171222,
    flare = 0xff4c21,
    hot = 0xffd58c
  const sides = [-1, 1]
  for (let id = 0; id < 6; id++) {
    const { panel, box, tube, finish } = lightBatch()
    const led = (x, y, z, l, h, w, tint = flare, rot) => box(x, y, z, l, h, w, tint, rot, true)
    const pin = (x, y, z, r, l, tint = flare) => tube(x, y, z, r, r, l, tint, true)
    const width = dart ? 14 : heavy ? 25 : 20
    if (id === 0) {
      // A central obsidian fortress, with a dorsal red range-finder.
      panel(-10, 0, 0, 33, 17, width, 0.68, 1, graphite)
      panel(-9, 3, 0, 28, 14, width - 3, 0.46, 1, iron)
      panel(-9, 8, 0, 24, 8, 11, 0.25, 1, steel)
      panel(-9, 9, 0, 26, 6, 8, 0.22, 1, red)
      led(-7, 12, 0, 12, 1.05, 3)
      for (let j = 0; j < 9; j++) {
        const x = -14 + j * 1.86
        box(x, 12.4, 0, 0.88, 0.61, 3.42, dark)
        for (const s of sides) led(x, 8.4, s * 5.37, 0.73, 0.46, 0.55, amber)
      }
      for (const s of sides) {
        const z = s * width * 0.48
        panel(-9, -1, z, 31, 9, 5, 0.36, 1, red, [0, -s * 0.06, 0])
        for (let j = 0; j < 5; j++) {
          const x = 1 - 4.35 * j
          panel(
            x,
            4,
            s * (width * 0.32 - j * 0.23),
            3.85,
            6 - j * 0.4,
            6,
            0.78,
            1,
            j === 1 ? gold : steel,
            [s * 0.24, -s * 0.36, 0],
          )
          led(x, 3.5, z, 2.77, 0.69, 1.32)
        }
        tube(-19, -1, s * 4.2, 3.2, 4.3, 14, iron)
        led(-16, -3, s * 3, 21, 0.79, 1.14)
        if (heavy) {
          const rot = [s * 0.35, 0, -0.17]
          panel(-12, -7, s * 11, 27, 8, 16, 0.23, 1, graphite, rot)
          panel(-12, -4, s * 14, 23, 4, 9, 0.24, 1, red, rot)
          led(-12, -4, s * 16, 15, 2, 1.1, flare, rot)
        }
      }
    } else if (id === 1) {
      // Long forked weapon rails on a shared carriage.
      panel(-27, 0, 0, 10, 13, width, 0.81, 0.95, iron)
      tube(-34, 1, 0, 2.8, 4.7, 21, dark)
      pin(-44.2, 1, 0, 2.54, 1.13, hot)
      for (const s of sides) {
        const z = s * (dart ? 4 : skiff ? 7 : 9.1),
          rot = [0, s * (dart ? -0.24 : 0.102), 0]
        panel(-36.4, 2, z, 26.7, 9, 7, 0.31, 1.06, iron, rot)
        panel(-36.4, 5.8, z, 24, 3.7, 6, 0.31, 1.12, red, rot)
        led(-39, 6.83, z, 18, 1.37, 1.4, flare, rot)
        for (let j = 0; j < 6; j++) {
          box(-42 + j * 2.32, 5.38, z + s * 2.58, 1.37, 1.83, 0.74, steel, rot)
          led(-42 + j * 2.32, 5.23, z + s * 2.97, 0.87, 0.51, 0.23)
        }
        tube(-43, 2, z, 1.28, 1.87, 14, steel)
        pin(-49.7, 2, z, 1.33, 0.8)
        for (let j = 0; j < 4; j++) box(-33 + j * 2.38, 7.9, z, 1.38, 0.87, 4.73, j % 2 ? steel : dark)
        if (heavy || skiff) {
          const n = boss ? 7 : 4
          for (let j = 0; j < n; j++) {
            tube(-31, 1, s * (10 + j * 1.65), 1.11, 1.81, 14, graphite)
            pin(-38, 1, s * (10 + j * 1.65), 0.91, 0.6)
          }
          panel(-30, -1, s * 12, 12, 3.9, 18, 0.69, 0.87, red)
        }
      }
    } else if (id === 2) {
      panel(31, 0, 0, 18, 15, 25, 0.88, 1.21, iron)
      for (const s of sides) {
        const z = s * (dart ? 6.46 : 9.4)
        panel(35, 0, z, 22, 14, 14, 1, 0.82, graphite)
        panel(34, 5, z, 18, 7.67, 11, 1, 0.73, red)
        tube(40, 0, z, 6.44, 5.13, 13, steel)
        tube(46, 0, z, 6.14, 5.94, 4.3, graphite)
        tube(48.48, 0, z, 5.48, 5.51, 0.71, red)
        pin(49.1, 0, z, 4.47, 0.56)
        pin(49.6, 0, z, 2.89, 0.4, hot)
        for (let j = 0; j < 5; j++) box(29 + j * 2.64, 8.77, z, 1.5, 1.03, 6.22, steel)
        if (heavy) {
          panel(36, 2, z * 2.11, 24, 8, 12, 0.42, 0.86, iron, [0, -s * 0.37, 0])
          panel(36, 4, z * 2.11, 22, 6, 7, 0.34, 0.88, red, [0, -s * 0.37, 0])
          led(37, 7, z * 2.11, 13, 1.26, 1.3, hot, [0, -s * 0.37, 0])
        }
      }
      if (boss) {
        tube(37, 0, 0, 8.7, 8.24, 22, iron)
        pin(48.71, 0, 0, 6.1, 1.23, hot)
      }
    } else if (id === 3) {
      // The port crown carries a recessed sensor eye and tracking aerials.
      panel(-10, 2, -14, 17, 7, 18, 0.36, 1.11, iron, [0.19, 0, 0])
      panel(-6, 6, -22, 23, 7, 12, 0.3, 0.85, graphite, [0.33, -0.33, 0])
      tube(-8, 8, -22, 4.7, 6.8, 13, red)
      tube(-15, 8, -22, 4.95, 5.2, 2.17, steel)
      for (let j = 0; j < 4; j++) {
        const x = -12.9 + 3.12 * j
        tube(x, 8, -22, 5.77 + j * 0.35, 5.87 + j * 0.35, 0.91, dark)
      }
      pin(-16.49, 8, -22, 3.74, 0.85)
      pin(-17, 8, -22, 1.62, 0.72, hot)
      for (let i = 0; i < (heavy ? 5 : 3); i++) {
        const z = -19 - i * 2.92
        panel(-5, 10, z, 19, 3.6, 2.47, 0.25, 1, i % 2 ? iron : steel, [0, 0.08, -0.4])
        led(-11, 13, z, 5.46, 0.7, 0.87, flare, [0, 0.08, -0.4])
      }
    } else if (id === 4) {
      panel(14, 0, 15, 11, 7.5, 17, 0.69, 1, iron)
      const len = dart ? 21 : boss ? 45 : 34,
        n = heavy ? 7 : 4
      panel(15, 0, 24, len, 12, 14, 0.67, 1, graphite)
      panel(15, 4.3, 24, len + 2, 5, 14, 0.63, 1.12, red)
      panel(14, -4.7, 25, len, 4, 14, 0.68, 1.13, iron)
      for (let j = 0; j < n; j++) {
        const x = 15 + (((j - (n - 1) / 2) * len) / n) * 0.83
        box(x, 7, 24, (len / n) * 0.62, 2.6, 8.7, j % 3 ? steel : iron, [0, 0.2, 0])
        led(x, 8.48, 24, (len / n) * 0.36, 0.66, 5.7, amber)
        for (let j = 0; j < 4; j++)
          box(x, 8.67, 22 + j * 1.42, (len / n) * 0.57, 0.46, 0.65, dark, [0, 0.2, 0])
        for (const s of sides) box(x, 4.05 * s, 31.74, (len / n) * 0.79, 1.03, 1.58, steel)
        box(x, 0, 30.7, (len / n) * 0.76, 6.97, 1.68, dark)
        led(x, 0, 31.64, (len / n) * 0.57, 1.28, 0.82, hot)
      }
      if (heavy)
        for (const s of sides) {
          panel(15, s * 5, 33, len * 0.85, 3.61, boss ? 14 : 9, 0.28, 1.21, s > 0 ? iron : red, [
            s * 0.4,
            -0.21,
            0,
          ])
          led(16, s * 4.25, 36, 14, 1.28, 1.14, flare, [s * 0.4, -0.21, 0])
        }
    } else {
      // A conspicuous luminous coupling between the two halves.
      tube(13, 0, 0, 5.81, 5.81, 25, graphite)
      for (let j = 0; j < 5; j++) {
        const x = 4 + j * 4.53
        tube(x, 0, 0, 8.22, 7.71, 3.02, j % 2 ? red : steel)
        tube(x + 1.77, 0, 0, 7.41, 7.41, 1.12, flare, true)
      }
      for (const side of sides) {
        box(13, 0, side * 7.63, 26, 5, 2.17, dark)
        led(13, 0, side * 8.6, 22, 1.4, 1.34)
      }
      led(13, 7.92, 0, 24, 1.16, 1.31, hot)
    }
    const module = finish()
    plateSkin(module.children[0].material)
    module.children[0].material.specular.setHex(0x555860)
    module.children[0].material.shininess = 36
    module.name = systems[id]
    module.userData.section = id
    // Keep the pivot in local coordinates so a detached module spins in place.
    module.position.fromArray(enemyPlan[id][0]).multiplyScalar(100)
    for (const mesh of module.children)
      mesh.geometry.translate(...module.position.clone().negate().toArray())
    ship.add(module)
  }
  ship.scale.setScalar(d / 100)
  return ship
}
function interceptor() {
  const { box, panel, tube, finish } = lightBatch()
  panel(-1, 0, 0, 64, 11, 16, 0.14, 1, graphite)
  panel(-4, 1.6, 0, 57, 9.6, 16, 0.13, 0.96, ceramic)
  panel(-8, 6.6, 0, 26, 6, 8, 0.24, 0.93, graphite)
  panel(-10, 7.62, 0, 19, 4.7, 7, 0.27, 1, 0x4ba5c9)
  for (const s of [-1, 1]) {
    const rot = [s * 0.09, -s * 0.55, 0]
    panel(6, 0, 12 * s, 27, 3.3, 25, 0.24, 1, steel, rot)
    panel(10, 0.7, 15 * s, 14, 4.43, 26, 0.16, 1, ceramic, rot)
    panel(16, 1.45, 18 * s, 8, 3.37, 16, 0.4, 1, amber, rot)
    panel(20, 4.55, 9 * s, 16, 11, 2, 0.18, 1, graphite, [s * 0.38, 0, 0.42])
    tube(10, -1, 7.8 * s, 2.64, 5.66, 32, iron)
    tube(27, -1, 7.8 * s, 5.51, 4.15, 6, graphite)
    tube(30, -1, 7.8 * s, 3.55, 3.51, 1, 0x5be3ff, true)
    tube(-9, -1, 7.8 * s, 0.97, 0.97, 13, steel)
    box(20, 1, 24 * s, 4, 1.5, 1.82, s === 1 ? 0x75ffe3 : 0xff8167, undefined, true)
  }
  return finish()
}
export function wingModel(fighter, kind, length) {
  return fitModel(fighter ? interceptor() : drone(kind), length)
}
function drone(kind) {
  const { box, panel, tube, finish } = lightBatch()
  const tint = kind === 5 ? red : trimColors[kind]
  panel(-3, 0, 0, 54, 10, 13, 0.21, 1, ceramic)
  panel(-8, 5, 0, 23, 5, 8, 0.35, 1, graphite)
  box(2, 7, 0, 13, 1.4, 5, tint, undefined, true)
  tube(21, 0, 0, 6, 4, 10, graphite)
  tube(27, 0, 0, 4, 3.9, 2, 0x6fcfff, true)
  for (const s of [-1, 1]) {
    const rot = [-0.1, -s * 0.52, 0]
    panel(4, 0, s * 13, 24, 3, 22, 0.31, 1, steel, rot)
    panel(12, 1, s * 16, 9, 3, 20, 0.62, 1, kind === 1 ? amber : tint, rot)
    panel(9, 2, s * 19, 28, 5, 5, 0.31, 1, ceramic)
    box(12, 5, s * 19, 7, 2, 5, tint, undefined, true)
    box(17, 5, s * 19, 12, 9, 1.7, graphite, [s * 0.31, 0, 0])
    if (kind === 1) tube(-7, 1, s * 19, 1, 1, 11, graphite)
    if (kind === 2) box(0, 0, s * 13, 16, 10, 9, ceramic)
    if (kind === 3) tube(0, 2, s * 17, 4, 6, 7, tint, true)
    if (kind === 4) box(-5, 0, s * 24, 9, 1, 28, iron, [0, -s * 0.31, 0])
  }
  return finish()
}
function missile(human) {
  const { tube, box, finish } = lightBatch()
  const tint = human ? 0x76ceff : 0xff4234
  tube(-15, 0, 0, 0.2, 3.8, 11, steel)
  tube(2, 0, 0, 3.8, 3.8, 24, human ? ceramic : iron)
  tube(13, 0, 0, 3.8, 3.8, 5, tint, true)
  for (const s of [-1, 1]) {
    box(11, 0, 6 * s, 9, 1, 7, steel, [0, -s * 0.38, 0])
    box(11, 6 * s, 0, 9, 7, 1, steel, [0, 0, s * 0.38])
  }
  return finish()
}
function fitModel(obj, d) {
  const bounds = new T.Box3()
  bounds.setFromObject(obj, true)
  const length = bounds.getSize(gizmo).x || 1
  obj.position.copy(bounds.getCenter(gizmo)).multiplyScalar(-d / length)
  obj.scale.setScalar(d / length)
  const pivot = new T.Group()
  pivot.add(obj)
  return pivot
}
export function hullModel(a, detail = true) {
  if (a.human && !a.from && isGrid(a.fit)) return gridHull(a.fit, deckMount, a, detail !== 'distant')
  if (a.human && !a.from) return fitModel(carrier(a.index, detail, true, a.fit), a.d)
  if (a.from) return fitModel(missile(a.human), 18)
  if (typeof a.kind === 'number') return wingModel(a.fighter, a.kind, 24)
  if (a.derelict) return fitModel(carrier(4, detail), a.d || 147)
  return raider(a.kind, a.d)
}

// Displace every copy of a shared vertex by the same amount, then build
// flat fracture normals and a mottled mineral palette. The world radius
// stays close to the collision sphere, including in the low-detail belt.
export function stone(design, detail = 8) {
  const rnd = random(5815 + design * 2387)
  const div = detail < 3 ? 1 : 13
  const impacts = Array.from({ length: div }, () => {
    const lat = rnd() * 2 - 1,
      lon = rnd() * TAU,
      d = Math.sqrt(1 - lat * lat)
    return { x: d * cos(lon), y: lat, z: d * sin(lon), r: rnd() ** 2 * 0.29 + 0.065 }
  })
  const geo = new T.IcosahedronGeometry(1, detail)
  const pos = geo.attributes.position
  const col = []
  const palette = [0x715f54, 0x697385, 0x8c817d, 0x605958, 0x796c59]
  const tint = new T.Color(palette[design % 5])
  const offset = design * 17.77
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i)
    const oct = (s) => sin(x * s + offset + 0.35) * sin(y * s * 0.89 + 7.13) * cos(z * s * 1.22 + 0.55)
    let r = 0.974 + oct(3) * 0.153 + oct(6) * 0.103 + oct(16) * 0.067 + oct(27) * 0.036 + oct(70) * 0.019
    let c = 0.91 + 0.18 * oct(7) + 0.13 * oct(27) + 0.14 * oct(70)
    for (const p of impacts) {
      const t = hypot(x - p.x, y - p.y, z - p.z) / p.r
      if (t > 1.47) continue
      const rim = exp(-(((t - 1) * 6.8) ** 2))
      const pit = max(0, 1 - t * t)
      r += p.r * (rim * 0.15 - 0.36 * pit)
      c += 0.25 * rim - 0.41 * pit
    }
    pos.setXYZ(
      i,
      x * r * (design === 2 ? 1.06 : 1),
      y * r * (design === 3 ? 0.79 : 0.92),
      z * r * (design === 1 ? 1.06 : 0.93),
    )
    col.push(tint.r * c, tint.g * c, tint.b * c)
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(col, 3))
  geo.computeVertexNormals()
  return geo
}
// Tangent relief and ambient occlusion sampled from three orthogonal
// directions avoid a polar seam as a boulder tumbles.
export function mineralMaterial() {
  const tile = relief()
  return new T.ShaderMaterial({
    uniforms: { rockTile: { value: tile } },
    vertexColors: true,
    vertexShader: `
    varying vec3 localP;
    varying vec3 localN;
    varying vec3 materialCol;
    varying vec3 forwardSun;
    varying mat3 localToView;
    varying vec3 eye;
    void main(){
       localN=normal;
       localP=position;
       materialCol=color;
       localToView=mat3(modelViewMatrix);
       vec4 mv=modelViewMatrix*vec4(position,1.);
       eye=-mv.xyz;
       forwardSun=mat3(viewMatrix)*normalize(vec3(.79,.71,-.58));
       gl_Position=projectionMatrix*mv;
    }`,
    fragmentShader: `
    varying vec3 localP;
    varying vec3 localN;
    varying vec3 materialCol;
    varying vec3 forwardSun;
    varying mat3 localToView;
    varying vec3 eye;
    uniform sampler2D rockTile;
    void main(){
      vec3 s=localP*.59+vec3(.11,.23,.47);
      vec3 b=normalize(localP);
      vec3 weights=abs(b*b*b);
      weights/=dot(weights,vec3(1.));
      vec3 yx=texture2D(rockTile,s.yx).rgb*2.-1.;
      vec3 zy=texture2D(rockTile,s.zy).rgb*2.-1.;
      vec3 xz=texture2D(rockTile,s.xz).rgb*2.-1.;
      vec3 perturb=weights.x*vec3(0.,zy.y,zy.x)+weights.y*vec3(xz.x,0.,xz.y)+weights.z*vec3(yx.y,yx.x,0.);
      float occlusion=dot(weights,vec3(zy.z,xz.z,yx.z));
      vec3 n=normalize(localToView*normalize(mix(b,localN,.68)+perturb*1.17));
      float key=clamp(dot(n,forwardSun)+.02,0.,1.);
      float soft=clamp(.24-dot(n,forwardSun),0.,1.);
      float rim=1.-clamp(dot(normalize(eye),n),0.,1.);
      float bounce=soft*.36+rim*.18;
      vec3 tint=sqrt(materialCol);
      vec3 c=tint*(.125+vec3(.42,.64,.98)*bounce+vec3(1.35,1.18,.98)*key);
      c*=clamp(.84+occlusion*.79,.28,1.42);
      gl_FragColor=vec4(c+vec3(.021,.028,.052),1.);
    }`,
  })
}
let terrainData
function relief() {
  const n = 384
  if (!terrainData) {
    const rnd = random(2917208)
    const level = new Float32Array(n * n)
    for (let j = 0; j < 7; j++) {
      const span = 5 * (1 << j),
        amp = 0.57 ** j,
        offset = rnd() * 31
      const lattice = Float32Array.from({ length: span * span }, () => rnd() * 2 - 1)
      const read = (x, y) => lattice[(x % span) + span * (y % span)]
      for (let i = 0; i < level.length; i++) {
        const px = ((i % n) * span) / n + offset,
          py = (Math.floor(i / n) * span) / n
        const x = Math.floor(px),
          y = Math.floor(py)
        let a = px - x,
          b = py - y
        a = a * a * (3 - 2 * a)
        b = b * b * (3 - 2 * b)
        const left = read(x, y) * (1 - b) + read(x, y + 1) * b
        const right = read(x + 1, y) * (1 - b) + read(x + 1, y + 1) * b
        const v = left + (right - left) * a
        level[i] += amp * (0.38 - abs(v) + 0.27 * v)
      }
    }
    const at = (x, y) => level[((x + n) % n) + ((y + n) % n) * n]
    const data = (terrainData = new Uint8Array(level.length * 4))
    const encode = (x) => min(255, max(0, 128 + x * 127))
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const i = y * n + x,
          h = level[i]
        data[i * 4] = encode((at(x - 1, y) - at(x + 1, y)) * 5.7)
        data[i * 4 + 1] = encode((at(x, y + 1) - at(x, y - 1)) * 5.7)
        const cavity = 2 * h - 0.5 * (at(x - 7, y) + at(x, y + 5) + at(x + 7, y) + at(x, y - 5))
        data[i * 4 + 2] = encode((h - 0.08) * 0.71 + cavity * 0.57 + rnd() * 0.16)
        data[i * 4 + 3] = 255
      }
  }
  const tex = new T.DataTexture(terrainData, n, n)
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.magFilter = T.LinearFilter
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}
// Exhaust uses translucent 3D shells. Length and intensity respond to the
// current acceleration so a carrier coasting with its engines off stays dark.
export function torch(tint) {
  const group = new T.Group()
  for (let n = 0; n < 2; n++) {
    const geo = new T.CylinderGeometry(0.013, n ? 0.48 : 1, n ? 0.61 : 1, 12, 5, true)
    const p = geo.attributes.position,
      cols = []
    const base = new T.Color(n ? 0xe8faff : tint)
    for (let j = 0; j < p.count; j++) {
      const along = p.getY(j) / (n ? 0.61 : 1) + 0.5
      const value = (1 - along) ** 1.37
      cols.push(value * base.r, value * base.g, value * base.b)
    }
    geo.setAttribute('color', new T.Float32BufferAttribute(cols, 3))
    geo.translate(0, n ? 0.305 : 0.5, 0).rotateZ(-PI / 2)
    group.add(
      new T.Mesh(
        geo,
        new T.MeshBasicMaterial({
          vertexColors: true,
          transparent: true,
          blending: T.AdditiveBlending,
          depthWrite: false,
          side: T.DoubleSide,
        }),
      ),
    )
  }
  const glow = new T.Sprite(
    new T.SpriteMaterial({
      map: haloMap(),
      color: tint,
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      opacity: 0.81,
    }),
  )
  glow.scale.set(1.05, 6, 1)
  glow.position.x = 0.12
  group.add(glow)
  return group
}

// A moving mount makes reverse-engineered equipment visible in a close pass.
// The pivot is the turret's center. Positive X is its local firing direction.
export function deckMount(rail, twin, weapon) {
  const { box, tube, panel, finish } = lightBatch()
  panel(-1, 0, 0, 7.3, 4.1, 7.1, 0.68, 0.86, graphite)
  panel(-0.68, 0.64, 0, 6.6, 3.8, 6.7, 0.79, 0.78, ceramic)
  box(-2.2, 2.52, 0, 2.45, 0.42, 3.85, iron)
  box(-2.3, 2.78, 0, 1.56, 0.25, 2.81, 0xff842e, undefined, true)
  for (const s of [-1, 1]) {
    box(-0.8, 0, 3.24 * s, 4.86, 2.1, 1.12, steel)
    box(-0.6, 0.1, 3.86 * s, 2.62, 0.45, 0.28, graphite)
    if (weapon === 'bastion') {
      for (const off of [-1, 1])
        for (let i = 0; i < 2; i++) {
          const z = s * (1.22 + i * 2.24),
            y = 0.27 + off * 1.07
          tube(5.7, y, z, 1, 1, 5.81, iron)
          tube(8.67, y, z, 1, 1, 0.57, amber)
          tube(9.05, y, z, 0.78, 0.78, 0.43, graphite)
        }
    } else if (weapon === 'rotary') {
      const z = s * 2.84
      tube(4, 0, z, 2.07, 2.15, 5.1, iron)
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3
        tube(10.11, 1.28 * sin(a), z + 1.28 * cos(a), 0.46, 0.46, 10, steel)
      }
      for (const x of [6.2, 11.58, 14.32]) tube(x, 0, z, 1.93, 1.93, 0.68, x === 6.2 ? amber : graphite)
    } else if (weapon === 'prism') {
      box(9.47, 0, s * 2.3, 15, 2.92, 1.47, iron)
      box(12.4, 0, s * 1.64, 12.73, 1.39, 0.74, 0xb072ff, undefined, true)
      for (let i = 0; i < 6; i++)
        box(5.1 + i * 2.08, 0, s * 2.23, 1.37, 3.04, 2.05, i === 0 ? amber : ceramic)
      tube(4.7, 0, 0, 1.95, 0.37, 5.77, 0xbe9aff, true)
    } else if (!rail) {
      tube(5.1, 0.4, s * 1.29, 0.86, 0.78, 5.65, graphite)
      tube(8.7, 0.4, s * 1.29, 0.45, 0.36, 4.13, steel)
      tube(10.5, 0.4, s * 1.29, 0.6, 0.51, 1.59, iron)
    }
  }
  if (rail)
    for (const z of twin ? [-1.85, 1.85] : [0]) {
      const width = twin ? 0.82 : 1.28
      box(6.7, 0.48, z, 10.6, 1.95, width * 2.7, iron)
      for (const s of [-1, 1]) {
        box(11.6, s * 0.86 + 0.48, z, 16.9, 0.98, width * 1.96, ceramic)
        box(10.2, s * 1.41 + 0.48, z, 12.5, 0.47, width * 1.34, steel)
        box(12.4, 0.48, z + s * width, 13.7, 0.47, 0.21, 0x55caff, undefined, true)
      }
      for (const x of [3.7, 5.2, 6.7, 15.2, 18.3]) {
        box(x, 0.48, z, 0.64, 3.34, width * 2.6, x === 18.3 ? amber : graphite)
      }
    }
  if (weapon === 'spinal') {
    for (let i = 0; i < 3; i++)
      for (const side of [-1, 1]) {
        box(6.1 + i * 3, 1.48, side * (twin ? 3.12 : 1.91), 1.2, 3.47, 0.79, 0x384256)
        box(6.1 + i * 3, 3.19, side * (twin ? 3.12 : 1.91), 1.01, 0.18, 0.82, 0x5afafa, undefined, true)
      }
  }
  return finish()
}

// A docked weapon is aimed along the negative hull axis. Its local pivot
// becomes the slew bearing when the live renderer takes over.
export function dockHull(index, fit) {
  if (isGrid(fit)) return gridHull(fit, deckMount)
  const ship = carrier(index, false, true, fit)
  if (fit?.gun) {
    const mount = deckMount(fit.rail, fit.twin, fit.gun)
    mount.name = 'Deck battery 1'
    mount.userData.socket = 'gun'
    const pose = transform(...gunSeats[index], [0, PI, 0])
    for (const batch of mount.children) batch.geometry.applyMatrix4(pose)
    ship.add(mount)
  }
  return ship
}

// L1 listening array. A pair of opposed radio dishes, four cell banks and a
// central antenna mast. Dimensions use the same local axes as the carriers.
export function relay() {
  const { box, tube, panel, finish } = lightBatch()
  tube(0, 0, 0, 3.8, 3.8, 47, steel)
  panel(0, 0, 0, 19, 10, 10, 0.91, 0.86, ceramic)
  for (const s of [-1, 1]) {
    tube(12 * s, 0, 0, 5.3, 5.3, 4, iron)
    tube(17 * s, 0, 0, 4.2, 4.2, 6, ceramic)
    tube(24 * s, 0, 0, s === 1 ? 2 : 11, s === 1 ? 11 : 2, 5, steel)
    tube(26.65 * s, 0, 0, 11.3, 11.3, 1.3, ceramic)
    tube(27.4 * s, 0, 0, 9.3, 9.3, 0.24, iron)
    tube(31 * s, 0, 0, 0.68, 0.68, 9, amber)
    tube(35 * s, 0, 0, 0.93, 0.93, 2, 0xffd96d, true)
    box(0, 0, 19 * s, 1.1, 1.1, 32, steel)
    for (const k of [-1, 1]) {
      const x = 6 * k
      box(x, 0, 22 * s, 10.5, 1.2, 24, ceramic)
      box(x, 0, 22 * s, 9.9, 1.39, 23.5, 0x264397)
      for (let j = 0; j < 5; j++) box(x, 0, (14 + j * 4) * s, 10, 1.5, 0.21, steel)
    }
  }
  box(0, 12, 0, 1.4, 22, 1.4, steel)
  box(0, 21, 0, 15, 0.6, 1, ceramic)
  box(0, 24, 0, 1.8, 2, 1.8, 0xff4c20, undefined, true)
  const obj = finish()
  obj.rotation.set(0.38, 0.47, -0.28)
  const pivot = new T.Group()
  pivot.add(obj)
  return pivot
}
