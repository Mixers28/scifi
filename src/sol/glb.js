// Static GLB with the same named parts as the live viewer. Keep the turret
// pivot at the bearing so a scene editor can rotate it without re-rigging.
import * as T from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { dockHull } from './bodies.js'
import { gunSeats } from './fittings.js'
import { fleet } from '../fleet.js'
import { parts, hullSize, hullLabel } from './yard.js'
import { pitch, isGrid } from './grid.js'
export async function exportDesign(fit) {
  const root = dockHull(fit.frame, fit)
  const lights = [],
    materials = new Set(),
    textures = new Set()
  root.name = fit.name
  root.traverse((o) => {
    if (o.isSprite) lights.push(o)
    if (o.material) materials.add(o.material)
    if (o.material?.map) textures.add(o.material.map)
  })
  for (const light of lights) light.removeFromParent()
  const coat = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.24, roughness: 0.56 })
  const poly = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.42, roughness: 0.29 })
  const lit = new T.MeshBasicMaterial({ vertexColors: true })
  coat.name = 'Painted alloy'
  poly.name = 'Photovoltaic cells'
  lit.name = 'Navigation lights'
  const bounds = new T.Box3().setFromObject(root, true)
  const custom = isGrid(fit)
  const factor = custom ? hullSize(fit) / 92 : fleet[fit.frame].length / bounds.getSize(new T.Vector3()).x
  const center = custom
    ? new T.Vector3(...root.children.find((n) => n.userData.item === 'bridge').userData.pivot)
    : bounds.getCenter(new T.Vector3())
  root.userData = {
    vessel: fit.name,
    frame: hullLabel(fit),
    lengthMeters: hullSize(fit),
    ...(custom ? { pitchMeters: pitch, origin: 'Command core', meterScale: 1 } : {}),
    bow: '-X',
    up: '+Y',
    kit: { ...fit },
  }
  for (const n of root.children) {
    if (n.isGroup) {
      const key = n.userData.socket
      if (key && !custom) n.name = parts[fit[key]].name + ' · ' + n.name
      const pivot = custom
        ? new T.Vector3(...n.userData.pivot)
        : key === 'gun'
          ? new T.Vector3(...gunSeats[fit.frame])
          : new T.Box3().setFromObject(n, true).getCenter(new T.Vector3())
      n.position.copy(pivot)
      if (custom) {
        delete n.userData.pivot
        delete n.userData.step
      }
      for (const mesh of n.children) mesh.position.sub(pivot)
    }
    n.position.sub(center)
  }
  root.traverse((c) => {
    if (!c.isMesh) return
    const m = c.material
    if (m.map) {
      c.material = new T.MeshStandardMaterial({ map: m.map, transparent: true, roughness: 0.76 })
      c.material.name = 'Hull markings'
    } else c.material = m.isMeshBasicMaterial ? lit : m.shininess === 24 ? poly : coat
    materials.add(c.material)
    c.name = c.parent.name + ' · ' + c.material.name
  })
  root.scale.setScalar(factor)
  try {
    const buffer = await new GLTFExporter().parseAsync(root, { binary: true, trs: true, onlyVisible: true })
    downloadGlb(fit.name, buffer)
  } finally {
    root.traverse((c) => c.geometry?.dispose())
    for (const m of materials) m.dispose()
    for (const t of textures) t.dispose()
  }
}
function downloadGlb(name, buffer) {
  const a = document.createElement('a')
  const url = URL.createObjectURL(new Blob([buffer], { type: 'model/gltf-binary' }))
  a.href = url
  a.download = 'Orbital-Vanguard-' + name.replaceAll(' ', '-') + '.glb'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
export async function exportCraft(root, name) {
  const materials = new Set()
  root.name = name
  root.scale.setScalar(root.userData.lengthMeters / 24)
  const alloy = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.29, roughness: 0.48 })
  const glass = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.57, roughness: 0.18 })
  const lights = new T.MeshBasicMaterial({ vertexColors: true })
  alloy.name = 'Alloy'
  glass.name = 'Glass'
  lights.name = 'Lights'
  for (const part of root.children) {
    // Place each pivot at its equipment socket, preserving the exact
    // assembled transform of the model seen in the designer.
    const pivot = new T.Vector3(...part.userData.pivot)
    part.position.addScaledVector(pivot, part.scale.x)
    delete part.userData.pivot
    for (const o of part.children) {
      o.position.sub(pivot)
      materials.add(o.material)
      o.material = o.material.isMeshBasicMaterial ? lights : o.material.name === 'Glass' ? glass : alloy
      materials.add(o.material)
      o.name = part.name + ' · ' + o.material.name
    }
  }
  try {
    downloadGlb(name, await new GLTFExporter().parseAsync(root, { binary: true, trs: true }))
  } finally {
    root.traverse((o) => o.geometry?.dispose())
    for (const m of materials) m.dispose()
  }
}
