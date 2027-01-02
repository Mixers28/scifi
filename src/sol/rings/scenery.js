import * as T from 'three'
import { plateSkin } from '../../surface.js'
import { dockHull, lightBatch, stone } from '../bodies.js'
import { planet, texture } from '../orbitSky.js'
import { random } from '../media.js'
import { capsuleModel } from '../rescueModel.js'
import { v, hullParts, contacts } from './sector.js'

const steel = 0x46546a,
  dark = 0x1b2433,
  silver = 0xaab8c5,
  black = 0x080e1c,
  white = 0xe0e1da
const brass = 0xd6742d,
  cyan = 0x76edff,
  gold = 0xffad54
const pi = Math.PI

export function glowMap() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')
  const fill = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [n, a] of [
    [0, 1],
    [0.08, 0.92],
    [0.18, 0.45],
    [0.36, 0.18],
    [0.63, 0.052],
    [1, 0],
  ])
    fill.addColorStop(n, 'rgba(255,255,255,' + a + ')')
  ctx.fillStyle = fill
  ctx.fillRect(0, 0, 128, 128)
  return new T.CanvasTexture(c)
}
export function halo(map, tint, size, alpha = 1) {
  const glow = new T.Sprite(
    new T.SpriteMaterial({
      map,
      color: tint,
      opacity: alpha,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  glow.scale.setScalar(size)
  return glow
}

function clusters(scene, count, position, color, size) {
  const points = new T.BufferGeometry().setFromPoints(Array.from({ length: count }, (_, i) => position(i)))
  const field = new T.Points(
    points,
    new T.PointsMaterial({
      color,
      size,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      sizeAttenuation: false,
    }),
  )
  scene.add(field)
  return field
}

export function saturn(scene, glow) {
  const sky = new T.Group()
  scene.add(sky)
  const maps = new Map()
  function tex(name) {
    if (!maps.has(name))
      maps.set(
        name,
        texture(name, () => {}),
      )
    return maps.get(name)
  }
  const milky = tex('sky')
  milky.colorSpace = T.SRGBColorSpace
  const shell = new T.Mesh(
    new T.SphereGeometry(28000, 48, 24),
    new T.MeshBasicMaterial({
      map: milky,
      side: T.BackSide,
      depthWrite: false,
      fog: false,
      color: 0x91a5c2,
    }),
  )
  shell.rotation.z = -0.63
  shell.renderOrder = -10
  sky.add(shell)
  const world = planet(sky, { site: { id: 'saturn', group: 'saturn' } }, tex)
  world.globe.position.set(-5680, 650, -10000)
  world.globe.rotation.set(0.44, 1.7, 0.31, 'ZXY')
  world.sun.set(0.72, 0.65, 0.15).normalize()
  const surface = world.globe.children[0].material.uniforms
  surface.chartLight.value = 0.51
  surface.power.value = 0.62
  const disk = world.globe.children[2]
  disk.material.fog = false
  disk.material.opacity = 0.92
  disk.material.color.set(0xf7e6ce)
  const sun = halo(glow, 0xffd495, 8100, 0.67)
  sun.position.set(7220, 2260, -14350)
  sky.add(sun)
  const flare = halo(glow, 0xffead6, 940, 1.9)
  flare.position.copy(sun.position)
  sky.add(flare)
  const rand = random(1707)
  clusters(
    sky,
    3200,
    () => v(rand() - 0.5, rand() - 0.5, rand() - 0.5).setLength(18700),
    0xb7d9ff,
    1.32,
  ).material.fog = false
  // Distant ice lives beyond the radio perimeter. Split the plane into
  // narrow bands to leave dark, navigable-looking gaps between strata.
  const sheet = new T.InstancedMesh(
    stone(1, 0),
    new T.MeshPhongMaterial({
      color: 0xd9e7f3,
      flatShading: true,
      shininess: 42,
      specular: 0xb6dcff,
      fog: false,
    }),
    2900,
  )
  const piece = new T.Object3D()
  const cold = new T.Color()
  for (let i = 0; i < sheet.count; i++) {
    const a = rand() * 2 * pi,
      layer = i % 9
    const distance = 2080 + layer * 475 + rand() * 235
    const x = distance * Math.cos(a)
    piece.position.set(
      x,
      -320 + Math.sin(a) * distance * 0.073 + x * 0.076 + (rand() - 0.5) * 145,
      distance * Math.sin(a) - 400,
    )
    piece.rotation.set(rand() * 6, rand() * 6, rand() * 6)
    const r = 3 + rand() ** 4 * 35
    piece.scale.set(r, r * 0.73, r * (0.6 + rand() * 0.75))
    piece.updateMatrix()
    sheet.setMatrixAt(i, piece.matrix)
    sheet.setColorAt(i, cold.setHSL(0.56 + rand() * 0.07, 0.22, 0.22 + rand() * 0.64))
  }
  sheet.computeBoundingSphere()
  scene.add(sheet)
  const dust = clusters(
    scene,
    3900,
    () => v((rand() - 0.5) * 3600, (rand() - 0.5) * 580, (rand() - 0.5) * 3500 - 420),
    0xc2e1fd,
    1.8,
  )
  return {
    update(camera, t) {
      sky.position.copy(camera.position)
      dust.position.x = Math.sin(t * 0.013) * 60
    },
    dispose() {
      for (const t of maps.values()) t.dispose()
    },
  }
}

function stencil(word, color, width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 128
  const c = canvas.getContext('2d')
  c.fillStyle = color
  c.font = 'bold 104px monospace'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillText(word, 512, 67, 1004)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  const sign = new T.Mesh(
    new T.PlaneGeometry(width, height),
    new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
  )
  return sign
}

function armored(batch) {
  const body = batch.finish()
  plateSkin(body.children[0].material)
  return body
}

export function caldera(scene, glow) {
  const hull = lightBatch()
  const circuits = Array.from({ length: 4 }, () => lightBatch())
  const rng = random(1258)
  const vents = [0x454c57, 0x323c48, 0x687581, 0x7e7975]
  for (const { kind, p, w, h, d } of hullParts) {
    if (['deck', 'rail', 'carrier'].includes(kind)) continue
    const { x, y, z } = p
    const side = Math.sign(x)
    const strips = circuits[Math.round(Math.abs(z - contacts[1].p.z) / 60)]
    if (kind === 'panel') {
      // The solar arrays have missing cells, exposed gilded busbars and a
      // sheared edge. Backing plates still block a flight through the gaps.
      hull.box(x, y, z, w, h, d * 0.65, dark)
      for (const sign of [-1, 1]) {
        hull.box(x + (sign * w) / 2, y, z, 0.9, h, 5.6, silver)
        hull.box(x, y + (sign * h) / 2, z, w, 1, 5, brass)
        for (let i = 0; i < 8; i++) {
          const row = y + h * ((i + 0.5) / 8 - 0.5)
          for (const dir of [-1, 1]) {
            if (rng() < 0.17) continue
            hull.box(
              x + dir * w * 0.238,
              row,
              z + sign * 2.31,
              w * 0.437,
              h / 8 - 0.8,
              1,
              rng() > 0.8 ? 0x465c87 : 0x1f3866,
            )
          }
          hull.box(x, row + h / 16, z + sign * 2.4, w - 0.6, 0.34, 0.8, i % 3 === 0 ? brass : steel)
        }
      }
      continue
    }
    if (kind === 'truss') {
      hull.box(x, y, z, w, 3, 5, steel)
      for (const s of [-1, 1]) {
        hull.tube(x, y + s * 6, z, 1.55, 1.55, w, silver)
        for (let i = 0; i < 9; i++)
          hull.box(x + (w * (i - 4)) / 9, y, z + s * 5.8, 1.85, 17, 1.85, i % 3 === 0 ? brass : steel, [
            0,
            0,
            i % 2 ? 0.71 : -0.71,
          ])
      }
      continue
    }
    if (kind === 'mast' || kind === 'fin') {
      hull.panel(x, y, z, w, h, d, 0.48, 0.91, kind === 'fin' ? steel : dark)
      for (let k = -2; k <= 2; k++)
        hull.box(x, y + h * k * 0.18, z, w * 1.03, h * 0.044, d * 1.02, k === 1 ? brass : silver)
      hull.box(x, y + Math.sign(y) * h * 0.49, z, w * 0.72, 1.6, d * 0.73, 0xff6940, undefined, true)
      continue
    }
    hull.panel(
      x,
      y,
      z,
      w,
      h,
      d,
      0.91,
      0.92,
      kind === 'keel' ? steel : vents[Math.floor(rng() * vents.length)],
    )
    // Broken armour plates, square maintenance hatches, running lights.
    for (let i = 0; i < 4; i++) {
      const u = (i / 4 - 0.375) * d
      const span = w * (0.57 + rng() * 0.34)
      if (rng() > 0.13) hull.box(x, y + h / 2, z + u, span, 1.35, d * 0.21, rng() > 0.93 ? brass : silver)
      if (x) hull.box(x + (side * w) / 2, y, z + u, 1.2, h * 0.61, d * 0.177, rng() > 0.71 ? steel : dark)
    }
    if (kind === 'wall' || kind === 'rib') {
      hull.box(x, y, z + d / 2, w * 0.73, h * 0.8, 1.4, dark)
      hull.box(x, y - 4, z + d / 2 + 1, w * 0.56, h * 0.51, 1.5, black)
      for (let k = 0; k < 6; k++) hull.box(x, y + 12 - k * 6, z + d / 2 + 2, w * 0.54, 2.6, 1.7, steel)
      hull.box(x, y + 28, z + d / 2 + 1, w * 0.71, 5, 1.8, brass)
      for (let k = -3; k <= 3; k++)
        hull.box(x + k * 3, y + 28, z + d / 2 + 2, 1.5, 1, 0.65, k === 2 ? black : gold, undefined, true)
      hull.box(x - (side * w) / 2, y, z, 2.5, 55, d * 0.7, dark)
      if (kind === 'wall') {
        const inside = x - side * (w / 2 + 1.6)
        for (let j = 0; j < 3; j++) {
          const u = z - 16 + j * 16
          hull.box(inside, 0, u, 1, 25, 14, black)
          for (let k = -2; k <= 2; k++) {
            hull.box(inside - side * 0.55, k * 4, u, 1, 2.6, 11, steel)
            strips.box(inside - side * 1.16, k * 4, u, 0.24, 0.77, 9.3, cyan, undefined, true)
          }
        }
        strips.box(x + (side * w) / 2, y - 19, z, 2.2, 1.6, 50, cyan, undefined, true)
      }
      for (const edge of [-1, 1]) {
        hull.box(x - side * (w / 2 + 1), edge * 19, z, 2.7, 1.4, d * 0.69, cyan, undefined, true)
        hull.box(x - side * (w / 2 + 1), edge * 15, z, 2.8, 0.65, d * 0.35, white, undefined, true)
      }
    }
    if (kind === 'rib') {
      const front = z + d / 2
      for (const s of [-1, 1]) {
        hull.panel(x + s * 15, y, front, 7, 67, 6, 0.6, 0.8, steel)
        hull.box(x + s * 15, 0, front + 3.3, 3.7, 57, 0.74, dark)
        for (let i = 0; i < 6; i++) {
          const u = -25 + 9 * i
          hull.box(x + s * 15, u, front + 3.6, 5, 2.3, 1.4, (i + side) % 3 ? steel : brass, [
            0,
            0,
            0.36 * s,
          ])
        }
        hull.box(x + 12 * s, y - 30, front + 1.8, 13, 4, 3, silver, [0, 0, s * 0.76])
      }
      for (let j = 0; j < 6; j++) {
        const tint = side === -1 && j > 2 ? 0xff7230 : 0x243647
        hull.box(x, 12 - 6 * j, front + 2.93, 19, 1.2, 0.65, tint, undefined, tint === 0xff7230)
      }
      hull.box(x, 20, front + 3, 23, 4, 1.5, black)
      for (let i = 0; i < 8; i++)
        hull.box(
          x - 10.5 + i * 3,
          20,
          front + 4,
          2,
          1.7,
          0.64,
          rng() < 0.32 ? black : white,
          undefined,
          true,
        )
      hull.box(x, -30, front + 1, 18, 2, 1.4, 0xff742b, undefined, true)
    }
    if (kind === 'keel') {
      const face = y - (Math.sign(y) * h) / 2
      hull.box(0, face, z, w * 0.95, 1, d * 0.96, black)
      for (let i = 0; i < 8; i++) hull.box(0, face, z + 3.6 * (2 * i - 7), 23, 1.4, 1, steel)
      for (const sign of [-1, 1]) {
        hull.box(sign * 26, face, z, 7, 1.3, d * 0.84, dark)
        strips.box(sign * 26, face - Math.sign(y), z, 1.5, 0.3, d * 0.78, 0x54e9ff, undefined, true)
        for (let j = -1; j <= 1; j++)
          strips.box(
            sign * 7,
            face - Math.sign(y),
            z + j * 16,
            15,
            0.5,
            2.2,
            cyan,
            [0, -sign * 0.41, 0],
            true,
          )
        hull.box(sign * 18, face - Math.sign(y), z, 1, 0.55, 7, gold, undefined, true)
      }
      hull.box(0, y, z + d / 2, 62, 13, 2, dark)
      if (z === -426 && y < 0)
        for (let i = 0; i < 14; i++) {
          hull.box((i - 6.5) * 3.8, y, z + d / 2 + 1.4, 2.9, 8, 1.4, i % 2 ? brass : black, [0, 0, -0.38])
        }
    }
    if (kind === 'flank') {
      for (let k = 0; k < 6; k++)
        hull.box(x + side * w * 0.54, 4, z + (k - 2.5) * 7, 3, 29, 4, k === 1 ? brass : steel, [0.28, 0, 0])
    }
  }
  // Side engines mounted along -Z behind the habitable spine.
  for (const side of [-1, 1]) {
    const engines = lightBatch()
    for (let i = 0; i < 4; i++) engines.tube(-i * 6, 0, 0, 23 - i, 24 - i, 5, i % 2 ? dark : steel)
    engines.tube(-20, 0, 0, 16, 16, 1.5, brass, true)
    engines.tube(-22, 0, 0, 14, 14, 2.3, black)
    const e = engines.finish()
    e.rotation.y = -pi / 2
    e.position.set(side * 70, -5, -855)
    scene.add(e)
    for (let i = 0; i < 7; i++) {
      const z = -426 - 60 * i
      if (i === 3) continue
      hull.box(side * 86, 42, z, 9, 9, 52, silver)
      hull.box(side * 86, 46, z, 6, 2, 47, brass)
      for (let j = 0; j < 4; j++)
        hull.box(side * 96.9, 18, z + 11 * j - 18, 1.2, 1.1, 3.9, white, undefined, true)
    }
  }
  // A breach on the port side burns long after the ship went dark.
  const breach = halo(glow, 0xff6d28, 84, 1)
  breach.position.set(-61, -11, -362)
  scene.add(breach)
  const sign = stencil('C A L D E R A   0 9', '#e8e4ce', 57, 8)
  sign.position.set(0, 36, -394.5)
  scene.add(sign, armored(hull))
  // The recorder restores power to the spine. Its rails remain lit through
  // subsequent launches until the player resets this practice field.
  const banks = circuits.map((batch) => batch.finish())
  const surge = new T.PointLight(0x6cebff, 0, 155, 1.53)
  surge.position.copy(contacts[1].p)
  scene.add(...banks, surge)
  let started = null
  const lamps = []
  for (const side of [-1, 1])
    for (const h of [-1, 1]) {
      const l = halo(glow, cyan, 21)
      l.position.set(side * 39, h * 17, -366)
      scene.add(l)
      lamps.push(l)
    }
  return (g, t) => {
    if (g.cargo.has('core') || g.stored.has('core')) started ??= g.time
    else started = null
    const elapsed = started === null ? -1 : g.time - started
    for (const [i, bank] of banks.entries()) bank.visible = elapsed >= i * 0.36
    surge.intensity = elapsed < 0 ? 0 : 2600 * Math.exp(-elapsed * 1.6)
    breach.material.opacity = 0.6 + 0.14 * Math.sin(t * 12) + 0.1 * Math.sin(t * 19)
    for (const l of lamps) l.material.opacity = 0.61 + 0.29 * Math.cos(t * 3)
  }
}

export function runway(scene) {
  const bay = lightBatch()
  bay.box(0, -7, 4, 33, 7, 90, dark)
  bay.box(0, 0, 58, 52, 26, 22, steel)
  bay.box(0, 0, 46.8, 30, 13, 1, black)
  for (let s = -1; s <= 1; s += 2) {
    bay.panel(s * 15, -2, 6, 3, 3, 85, 1, 1, steel)
    bay.box(s * 15, -0.53, 6, 3.15, 0.25, 80, brass)
    bay.box(s * 13.38, -1.1, 6, 0.3, 0.23, 82, cyan, undefined, true)
    bay.box(s * 6, -3.38, 4, 0.2, 0.08, 88, white)
    bay.box(s * 9, -3.37, 4, 0.3, 0.11, 88, gold, undefined, true)
    bay.box(s * 7, -3.26, 4, 1.2, 0.22, 90, black)
    for (let k = 0; k < 21; k++) {
      const z = -36 + k * 4
      bay.box(s * 12, -3.38, z, 3, 0.2, 3.8, steel)
      bay.box(s * 11, -3.24, z, 1, 0.2, 2.4, k % 4 === 0 ? brass : dark)
      bay.box(s * 13.35, -2.1, z, 0.5, 0.6, 3.8, k % 3 ? dark : steel)
      bay.box(s * 7, -3.02, z, 0.34, 0.22, 2.1, cyan, undefined, true)
      bay.box(s * 12.95, -2.5, z, 1.1, 1.45, 1.6, black, [0.4, 0, 0])
      if (k % 3 === 0) bay.box(s * 15, -0.33, z, 2.7, 0.18, 0.55, white, undefined, true)
    }
    for (let i = 0; i < 9; i++)
      bay.box(s * 2.55, -3.39, 12 - i * 5, 3.7, 0.19, 0.63, i % 3 === 1 ? white : brass, [0, -s * 0.55, 0])
  }
  for (let i = 0; i < 27; i++)
    bay.box(0, -3.51, -39 + i * 3.25, 11, 0.16, 3.12, i % 3 === 1 ? 0x424e5d : 0x303948)
  const id = stencil('F L I G H T    0 3', '#f1dfc8', 8, 1.24)
  id.position.set(0, -3.2, 16)
  id.rotation.x = -pi / 2
  scene.add(armored(bay), id)
}

export function flagship(scene, fit) {
  const model = dockHull(fit.frame, fit)
  const bounds = new T.Box3().setFromObject(model, true)
  const size = bounds.getSize(v())
  const scale = Math.min(308 / size.x, 182 / size.z, 118 / size.y)
  model.scale.multiplyScalar(scale)
  model.position.sub(bounds.getCenter(v()).multiplyScalar(scale))
  model.position.add(v(0, -9, 45 + (size.z * scale) / 2))
  scene.add(model)
  return model
}

export function iceBelt(scene, field) {
  const mesh = new T.InstancedMesh(
    stone(3, 3),
    new T.MeshPhongMaterial({ color: 0xeaf7ff, flatShading: true, specular: 0xa6c8e8, shininess: 22 }),
    field.length,
  )
  const m = new T.Object3D(),
    color = new T.Color()
  for (let i = 0; i < field.length; i++)
    mesh.setColorAt(i, color.setHSL(0.53 + (i % 4) * 0.025, 0.06 + (i % 3) * 0.08, 0.32 + (i % 6) * 0.115))
  scene.add(mesh)
  return (t, inspecting) => {
    mesh.visible = !inspecting
    if (!mesh.visible) return
    for (const [i, r] of field.entries()) {
      m.position.copy(r.p)
      m.scale.set(
        r.r * (0.84 + (i % 3) * 0.076),
        r.r * (0.7 + (i % 4) * 0.112),
        r.r * (0.83 + (i % 5) * 0.053),
      )
      m.rotation.set(i * 4.7, r.phase + t * 0.06, Math.cos(t * 0.13 + i) * 0.55)
      m.updateMatrix()
      mesh.setMatrixAt(i, m.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }
}

// Nearby ice glints streak against the direction of motion. Recycle a
// fixed cloud around the pilot to avoid allocating particles during boost.
export function wake(scene) {
  const rng = random(477)
  const flakes = Array.from({ length: 340 }, () => v(rng() * 92, rng() * 92, rng() * 92))
  const shape = new T.BufferGeometry().setFromPoints(flakes.flatMap((a) => [a, a]))
  const material = new T.LineBasicMaterial({
    color: 0xc1e7ff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  })
  const lines = new T.LineSegments(shape, material)
  lines.frustumCulled = false
  scene.add(lines)
  const attr = shape.attributes.position
  const wrap = (x) => x - 92 * Math.floor(x / 92 + 0.5)
  return (g, reduced) => {
    lines.visible = !reduced && g.flying && g.speed > 64
    if (!lines.visible) return
    const speed = Math.min(1, (g.speed - 64) / 75)
    material.opacity = 0.23 * speed
    const velocity = g.velocity,
      trail = 0.009 + 0.023 * speed
    for (const [i, a] of flakes.entries()) {
      const x = wrap(a.x - g.p.x),
        y = wrap(a.y - g.p.y),
        z = wrap(a.z - g.p.z)
      attr.setXYZ(2 * i, x, y, z)
      attr.setXYZ(2 * i + 1, x - velocity.x * trail, y - velocity.y * trail, z - velocity.z * trail)
    }
    lines.position.copy(g.p)
    attr.needsUpdate = true
  }
}

export function payloadModel(i, map) {
  const item = contacts[i]
  const model = new T.Group()
  const shell = lightBatch()
  if (!i) {
    const pod = capsuleModel()
    const size = new T.Box3().setFromObject(pod).getSize(v())
    pod.scale.setScalar(8 / Math.max(size.x, size.y, size.z))
    model.add(pod)
  } else if (item.id === 'core') {
    // Blue memory spindle held between ceramic shock mounts.
    shell.tube(0, 0, 0, 1.75, 1.75, 7, cyan, true)
    for (const s of [-1, 1]) {
      shell.tube(s * 3.7, 0, 0, 2.4, 2.4, 1, steel)
      shell.tube(s * 4.3, 0, 0, 1.7, 1.7, 0.55, brass)
      shell.tube(s * 4.64, 0, 0, 1.35, 1.35, 0.18, cyan, true)
      for (let j = 0; j < 6; j++) {
        const a = (pi * j) / 3
        shell.box(s * 2, 2.22 * Math.sin(a), 2.22 * Math.cos(a), 3.25, 0.93, 0.56, silver, [-a, 0, 0])
      }
    }
    shell.tube(0, 0, 0, 2.7, 2.7, 0.5, black)
    model.add(shell.finish())
  } else {
    shell.panel(0, 0, 0, 10, 5, 6, 0.8, 0.8, dark)
    for (const s of [-1, 1]) {
      shell.panel(s * 4, 0, 0, 2.1, 5.8, 6.6, 0.92, 0.92, steel)
      for (let k = -1; k <= 1; k++)
        shell.box(0, 3.05 * s, k * 1.45, 6, 0.5, 0.68, item.color, undefined, true)
      shell.box(0, 0, 3.22 * s, 5, 3, 0.44, brass)
      shell.box(0, 0, 3.55 * s, 3, 1, 0.2, item.color, undefined, true)
    }
    model.add(shell.finish())
  }
  if (map) model.add(halo(map, item.color, 27, 0.62))
  return model
}

export function sentry(map) {
  const batch = lightBatch()
  batch.panel(0, 0, 0, 7, 4.3, 4.5, 0.64, 1, dark)
  batch.tube(-3, 0, 0, 0.98, 1.25, 2, 0xff5130, true)
  for (const s of [-1, 1]) {
    batch.panel(0.44, 0, s * 5, 5, 1, 7, 0.42, 1, steel, [s * 0.27, 0, 0])
    batch.tube(0, 0.2, s * 6, 1.5, 1.02, 6, dark)
    batch.tube(3, 0.2, s * 6, 0.82, 0.82, 1, 0xff6942, true)
  }
  const body = batch.finish()
  if (!map) return body
  const eye = halo(map, 0xff4118, 8)
  eye.position.x = -4.5
  body.add(eye)
  return body
}
