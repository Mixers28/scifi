import * as T from 'three'
import { moduleMesh } from '../src/sol/modules3d.js'
import { dockHull, deckMount } from '../src/sol/bodies.js'
import { cell, cellMap, slotsById } from '../src/sol/grid.js'
import { patterns as designs, deckPlans } from '../src/sol/ships.js'
import { lightRig, disposeNode } from '../src/sol/forge3d.js'
const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true })
renderer.setClearColor(0, 0)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = T.PCFSoftShadowMap
const world = new T.Scene(),
  sun = lightRig(world),
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 1200)
sun.castShadow = true
sun.shadow.mapSize.set(1024, 1024)
sun.shadow.normalBias = 0.079
sun.shadow.bias = -0.00017
function shoot(model, w, h, scale = 1) {
  const bounds = new T.Box3().setFromObject(model, true)
  const center = bounds.getCenter(new T.Vector3())
  model.position.sub(center)
  world.add(model)
  const radius = bounds.getSize(new T.Vector3()).length() * 0.62
  Object.assign(sun.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius })
  sun.shadow.camera.updateProjectionMatrix()
  camera.position.set(-111, 89, 172)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  model.updateMatrixWorld()
  // Fit the projected vertices, not the axis-aligned bounding box.
  const box = new T.Box3(),
    v = new T.Vector3()
  model.traverse((o) => {
    if (!o.isMesh) return
    const p = o.geometry.attributes.position
    for (let j = 0; j < p.count; j++)
      box.expandByPoint(
        v.fromBufferAttribute(p, j).applyMatrix4(o.matrixWorld).applyMatrix4(camera.matrixWorldInverse),
      )
  })
  const mid = box.getCenter(new T.Vector3()),
    size = box.getSize(new T.Vector3())
  const hx = (Math.max(size.x, (size.y * w) / h) * 0.535) / scale,
    hy = (hx * h) / w
  Object.assign(camera, { left: mid.x - hx, right: mid.x + hx, top: mid.y + hy, bottom: mid.y - hy })
  camera.updateProjectionMatrix()
  renderer.setSize(w, h)
  renderer.render(world, camera)
  disposeNode(model)
  return renderer.domElement.toDataURL('image/webp', 0.91).split(',')[1]
}
window.generateThumbs = () => {
  const output = {}
  for (const key of Object.keys(slotsById)) {
    const c = cell(key)
    const map = cellMap(key === 'truss' ? [c, cell('truss', -1), cell('truss', 1)] : [c])
    output[key] = shoot(moduleMesh(c, { paint: 0, twin: key === 'spinal' }, map, deckMount), 200, 145)
  }
  for (const f of [...designs, ...deckPlans]) {
    const model = dockHull(0, { ...f, twin: true })
    output[f.name.toLowerCase()] = shoot(model, 450, 270, 0.96)
  }
  return output
}
