import * as T from 'three'
import { occlusion } from './surface.js'
import { carrier } from './model.js'
import { assembly } from './sol/assembly.js'
import { dockHull } from './sol/bodies.js'
import { builders } from './sol/construction.js'

const defaults = [
  [-0.74, 0.43, 0.022],
  [-0.65, 0.35, 0.024],
  [-0.52, 0.5, 0.06],
  [-0.79, 0.56, 0.025],
  [0, 1.51, 0],
]
export const views = { hero: [1800, 1030], card: [510, 222], unit: [470, 400], foe: [480, 480] }
export function renderer(canvas, photo = false, engineering = false) {
  let rig = null,
    crew
  const gl = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: true,
    powerPreference: 'low-power',
  })
  gl.shadowMap.enabled = true
  gl.shadowMap.type = T.PCFSoftShadowMap
  gl.shadowMap.autoUpdate = false
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(24, 1, 1, 600)
  const sky = new T.HemisphereLight(0x96b2dc, 0x719fdb, 0.67)
  scene.add(sky)
  const sun = new T.DirectionalLight(0xfff2df, 4.1)
  sun.position.set(-74, 108, 24)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -74, right: 74, bottom: -74, top: 74, near: 15, far: 245 })
  if (engineering)
    Object.assign(sun.shadow.camera, { left: -113, right: 113, bottom: -99, top: 99, far: 300 })
  const shadow = engineering && !photo ? 1280 : 2048
  sun.shadow.mapSize.set(shadow, shadow)
  sun.shadow.bias = -0.00009
  sun.shadow.normalBias = 0.037
  scene.add(sun)
  const rim = new T.DirectionalLight(0x9ed0ff, 2.57)
  rim.position.set(30, 35, -70)
  scene.add(rim)
  const key = new T.DirectionalLight(0xffe5cd, 0.76)
  key.position.set(-120, 13, -29)
  scene.add(key)
  let target, plate, lens
  const studio = photo || gl.extensions.has('EXT_color_buffer_float')
  if (studio) {
    target = new T.WebGLRenderTarget(1, 1, {
      type: T.HalfFloatType,
      samples: 4,
      depthTexture: new T.DepthTexture(1, 1),
    })
    const mat = new T.ShaderMaterial({
      uniforms: {
        beauty: { value: target.texture },
        depth: { value: target.depthTexture },
        pixelSize: { value: 0 },
        width: { value: 0 },
        height: { value: 0 },
      },
      vertexShader: 'varying vec2 uvP; void main(){uvP=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: occlusion,
    })
    plate = new T.Mesh(new T.PlaneGeometry(2, 2), mat)
    lens = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  }
  let ship = null,
    index = -1,
    base = 1
  const dispose = (object) => {
    if (!object) return
    const maps = new Set()
    object.traverse((child) => {
      if (!child.isSprite) child.geometry?.dispose()
      if (child.isInstancedMesh) child.dispose()
      if (child.material?.map) maps.add(child.material.map)
      child.material?.dispose()
    })
    for (const map of maps) map.dispose()
  }
  function render(
    i,
    view = 'hero',
    dx = 0,
    dy = 0,
    zoom = 1,
    w = views[view][0],
    h = views[view][1],
    quality = photo,
    split = 0,
    selected = 0,
    isolate = false,
    fit = null,
    dock = null,
  ) {
    const identity = fit ? JSON.stringify(fit) : i
    if (index !== identity) {
      dispose(ship)
      if (ship) scene.remove(ship)
      ship = fit ? dockHull(i, fit) : carrier(i, false, engineering)
      if (engineering) rig = assembly(ship, i, camera, fit)
      scene.add(ship)
      gl.shadowMap.needsUpdate = true
      index = identity
    }
    if (rig) {
      if (rig.pose(split, selected, isolate, dock)) gl.shadowMap.needsUpdate = true
      ship.updateMatrixWorld(true)
    }
    if (dock?.build != null && !crew) {
      crew = builders()
      scene.add(crew.group)
    }
    crew?.animate(dock?.build, i)
    if (canvas.width !== w || canvas.height !== h) gl.setSize(w, h, false)
    const [a, b, r] = defaults[i]
    const yaw = (view === 'unit' ? -0.05 : view === 'card' ? -0.45 : a) + dx
    const pitch = T.MathUtils.clamp((view === 'unit' ? 1.23 : view === 'card' ? 0.34 : b) + dy, -1.52, 1.52)
    const roll = view === 'card' ? 0 : view === 'unit' ? 0.25 : r
    const d = (dock ? 204 : view === 'hero' ? (i === 2 ? 198 : 158) : 242) + split * 94
    camera.position.set(
      d * Math.sin(yaw) * Math.cos(pitch),
      d * Math.sin(pitch),
      d * Math.cos(yaw) * Math.cos(pitch),
    )
    camera.lookAt(0, 0, 0)
    camera.rotateZ(-roll)
    camera.aspect = w / h
    camera.zoom = 1
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    {
      const box = new T.Box2(),
        mat = new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
        p = new T.Vector3()
      ship.traverseVisible((c) => {
        if (!c.isMesh || !c.material.vertexColors) return
        const attr = c.geometry.attributes.position
        const m = rig ? new T.Matrix4().multiplyMatrices(mat, c.matrixWorld) : mat
        for (let j = 0; j < attr.count; j++) {
          p.fromBufferAttribute(attr, j).applyMatrix4(m)
          box.expandByPoint(p)
        }
      })
      const center = box.getCenter(new T.Vector2()),
        size = box.getSize(new T.Vector2())
      base =
        (view === 'unit' ? 1.89 : view === 'hero' ? 1.86 : view === 'foe' ? 1.78 : 1.93) /
        Math.max(size.x, size.y)
      camera.projectionMatrix.elements[8] = center.x * base * zoom
      camera.projectionMatrix.elements[9] = center.y * base * zoom
    }
    camera.projectionMatrix.elements[0] *= base * zoom
    camera.projectionMatrix.elements[5] *= base * zoom
    if (rig) camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    if (quality && studio) {
      target.setSize(w, h)
      gl.setRenderTarget(target)
    }
    gl.render(scene, camera)
    const stats = { ...gl.info.render, geometries: gl.info.memory.geometries }
    if (quality && studio) {
      gl.setRenderTarget(null)
      const u = plate.material.uniforms
      u.pixelSize.value = (2 * d) / (h * camera.projectionMatrix.elements[5])
      u.width.value = w
      u.height.value = h
      gl.render(plate, lens)
    }
    return stats
  }
  return {
    render,
    get assembly() {
      return rig
    },
    dispose() {
      dispose(ship)
      dispose(crew?.group)
      sun.shadow.dispose()
      target?.dispose()
      plate?.material.dispose()
      plate?.geometry.dispose()
      // The canvas survives a mission. Restore pixel unpack flags left by the
      // decal textures before the next renderer allocates its 3D textures.
      gl.resetState()
      const context = gl.getContext()
      context.pixelStorei(context.UNPACK_FLIP_Y_WEBGL, false)
      context.pixelStorei(context.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
      gl.dispose()
    },
  }
}
