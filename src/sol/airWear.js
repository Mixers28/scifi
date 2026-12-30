// Visual damage belongs to the copy on the inspection stand. Neither the
// exported model nor the meshes shared by live flight groups are modified.
import * as T from 'three'
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js'

// A pitted core, a chipped paint rim and an irregular soot fan. The same
// texture projects onto several plates in the airframe's actual coordinates.
function impact() {
  const canvas = document.createElement('canvas')
  const w = (canvas.width = canvas.height = 192)
  const ctx = canvas.getContext('2d')
  const image = ctx.createImageData(w, w)
  let seed = 17
  const noise = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  for (let i = 0; i < w * w; i++) {
    const x = (((i % w) - w / 2) / w) * 2,
      y = ((Math.floor(i / w) - w / 2) / w) * 2
    const a = Math.atan2(y, x),
      n = noise(),
      r = Math.hypot(x, y)
    const radial = Math.sin(a * 17) * 0.06 + Math.sin(a * 53) * 0.06 + Math.cos(a * 7) * 0.08
    const t = r * (1 + radial + (n - 0.5) * 0.39)
    if (t > 0.95) continue
    const color =
      t < 0.097
        ? [5, 8, 11]
        : t < 0.19 && noise() < 0.65
          ? [203, 115, 54]
          : t < 0.26 && noise() < 0.41
            ? [151, 154, 154]
            : t < 0.41
              ? [27, 23, 24]
              : [38, 31, 32]
    const alpha = Math.min(1, Math.pow(1 - t, 2) * 2.5) * Math.min(1, (1 - r) * 6)
    const k = 0.5 + noise() * 0.72
    for (let j = 0; j < 3; j++) image.data[i * 4 + j] = color[j] * k
    image.data[i * 4 + 3] = 255 * alpha
  }
  ctx.putImageData(image, 0, 0)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return map
}

export function inspectModel(model, hull, webgl) {
  if (hull >= 1) return
  model.updateMatrixWorld(true)
  const surface = []
  model.traverse((m) => {
    if (m.isMesh) surface.push(m)
  })
  if (!hull) {
    for (const mesh of surface) {
      const { color } = mesh.geometry.attributes
      for (let i = 0; i < color.count; i++) {
        const v = color.getX(i) * 0.44 + 0.16
        color.setXYZ(i, v * 0.09, v * 0.63, v)
      }
      if (!webgl) continue
      const lines = new T.LineSegments(
        new T.EdgesGeometry(mesh.geometry, 31),
        new T.LineBasicMaterial({ color: 0x80ecff, transparent: true, opacity: 0.6 }),
      )
      mesh.add(lines)
      mesh.material.transparent = true
      mesh.material.opacity = 0.38
      mesh.material.depthWrite = false
      mesh.castShadow = false
    }
    return
  }
  const hits = [
    [1.35, 3.05, 4.9],
    [-6.9, 0.2, 2.8],
    [4.5, -4.6, 5.4],
    [1.3, 0, 3.1],
    [-2.3, 2, 2.1],
    [6.7, 2.7, 4.5],
  ]
  const down = new T.Vector3(0, -1, 0)
  const ray = new T.Raycaster()
  let map
  for (const [x, z, width] of hits.slice(0, Math.ceil((1 - hull) * hits.length))) {
    ray.set(new T.Vector3(x, 12, z), down)
    const hit = ray.intersectObjects(surface, false)[0]
    if (!hit) continue
    const { color, position } = hit.object.geometry.attributes
    const v = new T.Vector3()
    for (let i = 0; i < color.count; i++) {
      const distance = v
        .fromBufferAttribute(position, i)
        .applyMatrix4(hit.object.matrixWorld)
        .distanceTo(hit.point)
      const shade = Math.min(1, 0.16 + distance / (width * 0.63))
      color.setXYZ(i, color.getX(i) * shade, color.getY(i) * shade, color.getZ(i) * shade)
    }
    if (!webgl) continue
    map ??= impact()
    const size = new T.Vector3(width, width * 0.87, 1.25)
    const angle = new T.Euler(-Math.PI / 2, 0, x * 0.52)
    const decal = new T.Mesh(
      new DecalGeometry(hit.object, hit.point, angle, size),
      new T.MeshBasicMaterial({
        map,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    )
    decal.renderOrder = 1
    model.add(decal)
  }
}

// Slide the rebuilt model together along the original component pivots.
export function assembly(parts) {
  const pieces = parts.map((piece) => {
    const pivot = piece.userData.pivot
    const offset = pivot ? new T.Vector3(...pivot).normalize().multiplyScalar(3.2) : new T.Vector3()
    return { piece, offset, origin: piece.position.clone() }
  })
  const start = performance.now()
  return () => {
    const t = Math.min(1, (performance.now() - start) / 940)
    for (const { piece, offset, origin } of pieces)
      piece.position.copy(origin).addScaledVector(offset, 1 - t * t * (3 - 2 * t))
    return t < 1
  }
}
