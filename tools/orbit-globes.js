// Bake small chart disks from the exact shader and geometry used by the
// 3D system view. This keeps the tactical overlay usable without WebGL.
import * as T from 'three'
import { planet, texture } from '../src/sol/orbitSky.js'
import { picture } from '../src/sol/media.js'
import { byId } from '../src/sol/atlas.js'

window.renderMoons = async (source) => {
  window.assets = source
  await Promise.all(Object.keys(source).map((key) => picture(key).decode()))
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true })
  renderer.setSize(448, 448, false)
  const tex = {}
  const get = (id) => (tex[id] ||= texture(id, () => {}))
  const camera = new T.OrthographicCamera(-1.046, 1.046, 1.046, -1.046, 1, 2000)
  camera.position.z = 500
  const output = {}
  for (const [id, yaw] of Object.entries({
    io: 0.82,
    europa: 0.47,
    miranda: 1.5,
    titan: -0.74,
    triton: -0.82,
    pluto: 2.7,
  })) {
    const scene = new T.Scene()
    const { globe, sun, radius } = planet(scene, { site: byId[id] }, get, true)
    globe.children[0].material.uniforms.chartLight.value = 0.76
    globe.position.set(0, 0, 0)
    globe.scale.setScalar(1 / radius)
    globe.rotation.set(0.19, yaw, -0.2, 'ZXY')
    sun.set(-0.74, 0.42, 0.61).normalize()
    renderer.render(scene, camera)
    output[id] = renderer.domElement.toDataURL('image/webp', 0.88).split(',')[1]
  }
  renderer.dispose()
  return output
}
