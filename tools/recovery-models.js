// Export the two live service craft. The individual render batches keep
// their original vertex colours. Markers expose the tow and tool origins.
import * as T from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { hullModel } from '../src/sol/bodies.js'
import { tugModel } from '../src/sol/rescueRig.js'

window.exportServiceCraft = async (tug) => {
  const ship = tug ? tugModel() : hullModel({ kind: 2 })
  ship.name = tug ? 'Vega' : 'Repair drone'
  // The service overlay scales for readability. These exports use fixed
  // art-direction dimensions, measured nose to exhaust, in metres.
  const geometry = new T.Box3().setFromObject(ship, true)
  const length = tug ? 30 : 8
  const unit = length / geometry.getSize(new T.Vector3()).x
  const root = new T.Group()
  root.name = ship.name + ' assembly'
  root.userData = {
    meters: length,
    bow: '-X',
    up: '+Y',
    origin: 'Model pivot',
    purpose: tug ? 'Tow' : 'Patch',
    source: 'Orbital Vanguard / Recovery',
  }
  root.scale.setScalar(unit)
  root.add(ship)
  const coat = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.28, roughness: 0.54 })
  const light = new T.MeshBasicMaterial({ vertexColors: true })
  coat.name = 'Painted alloy'
  light.name = 'Running lights'
  ship.traverse((o) => {
    if (!o.isMesh) return
    o.material = o.material.isMeshBasicMaterial ? light : coat
    o.name = ship.name + ' · ' + o.material.name
  })
  function pivot(key, x, y, z) {
    const pin = new T.Group()
    pin.name = key
    pin.position.set(x, y, z)
    pin.userData = { anchor: key }
    root.add(pin)
  }
  if (tug) {
    pivot('Winch port', 1.96, 0, 2.17)
    pivot('Winch starboard', 1.96, 0, -2.17)
  } else pivot('Patch tool', geometry.min.x, 0, 0)
  const raw = await new GLTFExporter().parseAsync(root, { binary: true, trs: true, onlyVisible: true })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([raw], { type: 'model/gltf-binary' }))
  a.download = (tug ? 'Vega' : 'Repair-Drone') + '.glb'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
