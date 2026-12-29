import * as T from 'three'
import { axes, cellMap, positionId, adjacent, pitch } from './grid.js'
import { moduleMesh, cellXYZ } from './modules3d.js'
import { deckMount } from './bodies.js'
import { builders } from './construction.js'

const { PI, min, max } = Math
let shared
export function engine() {
  if (shared && !shared.getContext().isContextLost()) return shared
  const canvas = document.createElement('canvas')
  const config = {
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  }
  const context = canvas.getContext('webgl2', config)
  if (!context) return
  shared = new T.WebGLRenderer({ canvas, context, ...config })
  shared.setClearColor(0x000000, 0)
  shared.shadowMap.enabled = true
  shared.shadowMap.type = T.PCFSoftShadowMap
  return shared
}
export function disposeNode(node) {
  if (!node) return
  node.removeFromParent()
  node.traverse((m) => {
    if (m.geometry) m.geometry.dispose()
    if (m.isInstancedMesh) m.dispose()
    if (m.material) {
      m.material.map?.dispose()
      m.material.dispose()
    }
  })
}
export function lightRig(scene) {
  const sun = new T.DirectionalLight(0xfff1dc, 3.21)
  const rim = new T.DirectionalLight(0x9acfff, 2.43)
  rim.position.set(14, 4, -29)
  const fill = new T.DirectionalLight(0x91bcef, 1.17)
  fill.position.set(0, -5, 13)
  sun.position.set(-60, 95, 34)
  scene.add(new T.HemisphereLight(0xdfedff, 0x6b90cc, 0.85), sun, sun.target, rim, fill)
  return sun
}
const vec = (...p) => new T.Vector3(...p)
function corners() {
  const root = new T.Group(),
    lines = []
  for (let j = 0; j < 8; j++) {
    const p = vec(...[0, 1, 2].map((i) => ((j >> i) & 1 ? 1 : -1) * 0.495 * pitch))
    for (let i = 0; i < 3; i++) {
      const q = p.clone().multiply(vec(...[0, 1, 2].map((k) => (k === i ? 0.62 : 1))))
      lines.push(p, q)
    }
  }
  const geo = new T.BufferGeometry().setFromPoints(lines)
  for (const visible of [false, true]) {
    const obj = new T.LineSegments(
      geo,
      new T.LineBasicMaterial({
        color: 0x8ff0ff,
        transparent: true,
        depthWrite: false,
        depthTest: visible,
        opacity: visible ? 0.92 : 0.25,
      }),
    )
    obj.renderOrder = visible ? 4 : 3
    root.add(obj)
  }
  return root
}

// The dock's sun is fixed relative to the hull. On slow renderers bake the
// direct light into a second, lower-detail set while orbiting. The finished
// model, hit testing, live flight and exports all keep the original geometry.
function navigationMesh(c, draft) {
  const obj = moduleMesh(c, draft.model, draft.lookup, deckMount, { detail: false, fast: true })
  for (const part of obj.children) {
    const material = part.material
    part.castShadow = part.receiveShadow = false
    if (material.isMeshBasicMaterial) continue
    const { normal, color } = part.geometry.attributes
    for (let i = 0; i < normal.count; i++) {
      const x = normal.getX(i),
        y = normal.getY(i),
        z = normal.getZ(i)
      const light =
        0.29 +
        max(0, -0.53 * x + 0.82 * y + 0.27 * z) * 1.12 +
        max(0, 0.41 * x + 0.13 * y - 0.87 * z) * 0.75
      color.setXYZ(
        i,
        color.getX(i) * light,
        color.getY(i) * (light + 0.045),
        color.getZ(i) * (light + 0.105),
      )
    }
    const flat = new T.MeshBasicMaterial({ vertexColors: true })
    part.material = flat
    material.dispose()
  }
  return obj
}
export function forge3D(host, onLoss) {
  const gl = engine()
  if (!gl) return null
  const canvas = gl.domElement
  canvas.className = 'snapRender'
  canvas.setAttribute('aria-hidden', 'true')
  host.prepend(canvas)
  canvas.addEventListener('webglcontextlost', onLoss)
  const camera = new T.PerspectiveCamera(35, 1, 0.5, 10000),
    scene = new T.Scene()
  const sun = lightRig(scene)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.bias = -0.00025
  sun.shadow.normalBias = 0.083
  sun.shadow.radius = 2.5
  const mounts = new Map(),
    marker = corners(),
    ray = new T.Raycaster()
  scene.add(marker)
  let preview,
    previewKey,
    buildersRig,
    lastKey,
    lastDraft,
    shadows = true
  const targets = []
  function sync(draft) {
    const { model, cells, lookup } = draft
    const key = [model.grid, model.form, model.paint, model.twin, model.batteryRail].join('/')
    if (key === lastKey) return
    lastKey = key
    lastDraft = draft
    shadows = true
    for (const [id, entry] of mounts) {
      if (!lookup.has(id)) {
        disposeNode(entry.obj)
        disposeNode(entry.nav)
        mounts.delete(id)
      }
    }
    targets.length = 0
    for (const c of cells) {
      const id = positionId(c),
        old = mounts.get(id)
      const stamp = [
        model.paint,
        model.form,
        c.k,
        c.d,
        c.port?.k,
        c.port?.d,
        adjacent(lookup, c)
          .map((v) => v?.k || '')
          .join('/'),
        model.twin,
        model.batteryRail,
      ].join('-')
      if (old?.stamp === stamp) {
        targets.push(old.obj)
        continue
      }
      disposeNode(old?.obj)
      disposeNode(old?.nav)
      const obj = moduleMesh(c, model, lookup, deckMount)
      mounts.set(id, { obj, stamp, c })
      scene.add(obj)
      targets.push(obj)
    }
    previewKey = null
  }
  function ghost(state, step) {
    const key = state
      ? state.parts.map((c) => [positionId(c), c.k, c.d].join(':')).join('/') + state.bad + step
      : null
    if (key === previewKey && !(key == null && preview)) return
    disposeNode(preview)
    preview = null
    previewKey = key
    if (!state) return
    preview = new T.Group()
    const map = cellMap(state.cells)
    for (const c of state.parts) {
      const shell = moduleMesh(c, lastDraft.model, map, deckMount, { detail: false })
      for (const mesh of shell.children) {
        mesh.castShadow = false
        const m = mesh.material
        m.transparent = true
        m.depthWrite = false
        m.color.setHex(state.bad ? 0xff847a : 0x66f5ff)
        if (m.emissive) m.emissive.setHex(state.bad ? 0x830707 : 0x086077)
        m.opacity = 0.42
        mesh.renderOrder = 2
      }
      shell.position.copy(cellXYZ(c, [0, 0, 0], step))
      preview.add(shell)
    }
    scene.add(preview)
  }
  function draw(draft, proj, opts) {
    sync(draft)
    const {
      w,
      h,
      f,
      range,
      target: T0,
      rig: { s, c, cp, sp },
    } = proj
    const { selected = true, hot, progress, delivery, fast } = opts
    const anim = progress != null
    const density = fast ? 0.86 : min(2, max(1.21, devicePixelRatio || 1), Math.sqrt(2500000 / (w * h)))
    const width = Math.round(w * density),
      height = Math.round(h * density)
    if (canvas.width !== width || canvas.height !== height) gl.setSize(width, height, false)
    camera.aspect = w / h
    camera.fov = (360 / PI) * Math.atan((0.5 * h) / f)
    camera.setViewOffset(w, h, w * 0.5 - proj.x, h * 0.5 - proj.y, w, h)
    camera.updateProjectionMatrix()
    const target = vec(T0.x, T0.z, T0.y)
    camera.position
      .set(s * cp, sp, c * cp)
      .multiplyScalar(range)
      .add(target)
    camera.lookAt(target)
    camera.updateMatrixWorld()
    const edge = proj.span.length * proj.step * 0.96
    sun.target.position.copy(target)
    sun.position.copy(target).addScaledVector(vec(-0.62, 0.98, 0.33), 2 * edge)
    Object.assign(sun.shadow.camera, {
      left: -edge,
      right: edge,
      bottom: -edge,
      top: edge,
      near: 1,
      far: 5 * edge,
    })
    sun.shadow.camera.updateProjectionMatrix()
    sun.shadow.autoUpdate = false
    sun.shadow.needsUpdate = shadows || anim || !!delivery || proj.explode > 0
    shadows = false
    let order = 0
    for (const [id, entry] of mounts) {
      const { obj, c: part } = entry
      obj.visible = !fast
      if (fast && !entry.nav) {
        entry.nav = navigationMesh(part, draft)
        scene.add(entry.nav)
      }
      if (entry.nav) entry.nav.visible = !!fast
      const focus = id === draft.active
      obj.position.copy(cellXYZ(part, [0, 0, 0], proj.step))
      if (anim && part.k !== 'bridge') {
        const dist = Math.hypot(part.x, part.y, part.z)
        const t = T.MathUtils.smoothstep(progress, min(0.59, dist * 0.058), min(0.91, 0.3 + dist * 0.058))
        obj.position.multiplyScalar(1 + (1 - t) * 0.6)
        obj.position.y += (order++ % 2 ? 1 : -1) * pitch * (1 - t) * 0.84
      } else if (delivery?.ids.includes(id)) {
        const q = delivery.start?.get(id)
        if (q) obj.position.lerp(q, 1 - delivery.amount)
        else obj.position.addScaledVector(vec(...axes[delivery.dir]), (1 - delivery.amount) * 0.37 * pitch)
      }
      if (fast) {
        entry.nav.position.copy(obj.position)
        continue
      }
      const glow =
        focus && selected && !anim
          ? 0x073039
          : opts.branch?.some((c) => positionId(c) === id)
            ? 0x7c2504
            : 0
      for (const m of obj.children) if (m.material.emissive) m.material.emissive.setHex(glow)
    }
    marker.visible = selected && !anim
    marker.position.copy(mounts.get(draft.active).obj.position)
    for (const line of marker.children) line.material.color.setHex(draft.move ? 0xffae5b : 0x84f8ff)
    ghost(hot, proj.step)
    if (anim) {
      buildersRig ??= builders()
      if (!buildersRig.group.parent) scene.add(buildersRig.group)
      // Move the work drones to actual modules as the weld pass advances.
      const sweep = [...mounts.values()].sort((a, b) => a.c.x - b.c.x)
      buildersRig.animate(progress, 0, (t, s) => {
        const n = (s > 0 ? 1 - t : t) * (sweep.length - 1),
          i = Math.floor(n)
        const at = sweep[i].obj.position.clone().lerp(sweep[Math.ceil(n)].obj.position, n - i)
        at.y += s * 3.2
        at.z += 6.4
        return at
      })
    } else if (buildersRig) buildersRig.group.visible = false
    gl.render(scene, camera)
  }
  return {
    draw,
    pick(x, y, w, h) {
      ray.setFromCamera({ x: (2 * x) / w - 1, y: 1 - (2 * y) / h }, camera)
      return ray.intersectObjects(targets, true)[0]?.object.parent.userData.cellId
    },
    get positions() {
      return new Map([...mounts].map(([k, o]) => [k, o.obj.position.clone()]))
    },
    mark() {
      shadows = true
    },
    restoreCanvas() {
      canvas.className = 'snapRender'
      canvas.setAttribute('aria-hidden', 'true')
      host.prepend(canvas)
      shadows = true
    },
    dispose() {
      canvas.removeEventListener('webglcontextlost', onLoss)
      canvas.remove()
      gl.renderLists.dispose()
      sun.shadow.dispose()
      disposeNode(scene)
    },
  }
}
