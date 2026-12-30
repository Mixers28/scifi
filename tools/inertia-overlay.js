// A single orthographic projection keeps sphere radii independent of depth.
// Both contact sets are drawn on the very same frame in the offline guide.
import * as T from 'three'
import { newCampaign } from '../src/sol/campaign.js'
import { DriftRun } from '../src/sol/drift.js'
import { attitude } from '../src/sol/balance.js'
import { contactPoints } from '../src/sol/contact.js'
import { hullModel } from '../src/sol/bodies.js'

window.contactView = (previous) => {
  const a = new DriftRun({ ...newCampaign(), hull: 2, owned: [2] }).ship
  Object.assign(a, { angle: 0, pitch: 0, inertial: true })
  const model = hullModel(a, true)
  model.rotation.set(...attitude(a, 0), 'YZX')
  const scene = new T.Scene()
  const key = new T.DirectionalLight(0xfff1de, 2.4)
  key.position.set(75, 130, -86)
  const rim = new T.DirectionalLight(0x86cdff, 3.2)
  rim.position.set(-50, 80, 120)
  scene.add(model, new T.HemisphereLight(0xbad7ff, 0x6d84af, 1.65), key, rim)
  const width = 1440,
    height = 704,
    scale = 10
  const camera = new T.OrthographicCamera(
    -width / 2 / scale,
    width / 2 / scale,
    height / 2 / scale,
    -height / 2 / scale,
    1,
    500,
  )
  camera.position.set(85, 59, -180)
  camera.lookAt(0, 0, 0)
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setSize(width, height)
  renderer.render(scene, camera)
  const project = ([x, y, z, r]) => {
    const p = new T.Vector3(x, z, y).project(camera)
    return [((p.x + 1) * width) / 2, ((1 - p.y) * height) / 2, r * scale].map(
      (n) => Math.round(n * 10) / 10,
    )
  }
  const result = {
    width,
    height,
    scale,
    ship: a.name,
    previous: previous.map(project),
    current: contactPoints(a, 0).map(({ x, y, z, r }) => project([x, y, z, r])),
    image: renderer.domElement.toDataURL('image/webp', 0.96),
  }
  renderer.dispose()
  return result
}
