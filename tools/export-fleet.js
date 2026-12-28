import * as T from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { carrier } from '../src/model.js'
import { fleet } from '../src/fleet.js'

function dimensions(root) {
  root.updateMatrixWorld(true)
  const b = new T.Box3().setFromObject(root, true)
  const size = b.getSize(new T.Vector3())
  let tris = 0,
    meshes = 0
  root.traverse((c) => {
    if (!c.isMesh) return
    meshes++
    tris += (c.geometry.index?.count || c.geometry.attributes.position.count) / 3
  })
  return { length: size.x, height: size.y, span: size.z, tris, meshes }
}
function prepare(s) {
  const lights = []
  s.traverse((c) => {
    if (c.isSprite) lights.push(c)
  })
  for (const l of lights) l.removeFromParent()
}
function nameMeshes(root) {
  const paint = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.24, roughness: 0.56 })
  const panel = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.42, roughness: 0.27 })
  const lamps = new T.MeshBasicMaterial({ vertexColors: true })
  paint.name = 'Painted alloy'
  panel.name = 'Solar cells'
  lamps.name = 'Navigation lights'
  root.traverse((c) => {
    if (!c.isMesh) return
    const m = c.material
    if (m.map) {
      const stencil = new T.MeshStandardMaterial({
        map: m.map,
        transparent: true,
        metalness: 0.04,
        roughness: 0.75,
        side: T.DoubleSide,
      })
      stencil.name = 'Hull markings'
      c.material = stencil
    } else c.material = m.isMeshBasicMaterial ? lamps : m.shininess === 24 ? panel : paint
    c.name = c.parent.name + ' · ' + c.material.name
  })
}
window.exportHull = async (index) => {
  const f = fleet[index]
  const hull = carrier(index, false, true)
  hull.name = f.name
  const source = carrier(index)
  prepare(hull)
  prepare(source)
  const before = dimensions(source),
    after = dimensions(hull)
  if (before.tris !== after.tris || Math.abs(before.span - after.span) > 0.001)
    throw Error('Geometry changed')
  const bound = new T.Box3().setFromObject(hull, true)
  const center = bound.getCenter(new T.Vector3())
  const factor = f.length / after.length
  hull.userData = {
    title: 'Orbital Vanguard',
    vessel: f.name,
    type: f.type,
    capacity: f.capacity,
    lengthMeters: f.length,
    bow: '-X',
    up: '+Y',
  }
  nameMeshes(hull)
  const modules = []
  for (const m of hull.children) {
    if (m.isGroup) {
      // Each pivot sits at the center of the assembly in local space.
      const pivot = new T.Box3().setFromObject(m, true).getCenter(new T.Vector3())
      m.position.copy(pivot)
      for (const p of m.children) p.position.sub(pivot)
      modules.push(m.name)
    }
    m.position.sub(center)
  }
  hull.scale.setScalar(factor)
  const data = await new GLTFExporter().parseAsync(hull, { binary: true, trs: true, onlyVisible: true })
  const imported = await new GLTFLoader().parseAsync(data, '')
  const check = dimensions(imported.scene)
  if (check.tris !== before.tris || Math.abs(f.length - check.length) > 0.001)
    throw Error('GLB reload mismatch')
  const bytes = new Uint8Array(data),
    chunks = []
  for (let i = 0; i < bytes.length; i += 16384)
    chunks.push(String.fromCharCode(...bytes.slice(i, i + 16384)))
  return { name: f.name, modules, ...check, encoded: btoa(chunks.join('')) }
}
