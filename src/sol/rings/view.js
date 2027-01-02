import * as T from 'three'
import { engine, disposeNode, lightRig } from '../forge3d.js'
import { airModel } from '../airModel.js'
import { lightView } from './canvas.js'
import {
  caldera,
  flagship,
  glowMap,
  halo,
  iceBelt,
  payloadModel,
  runway,
  saturn,
  sentry,
  wake,
} from './scenery.js'
import { v, clamp, contacts } from './sector.js'

const { sin, cos, PI } = Math
const up = v(0, 1, 0)
const fade = (t) => t * t * (3 - 2 * t)

// A true perspective camera in both modes. The line from the fighter to the
// camera shortens at a bulkhead instead of clipping through the structure.
function positionCamera(cam, g, body, t, reduced) {
  const bay = g.phase === 'bay'
  const portrait = cam.aspect < 0.95
  const size = g.spec.size
  const preview = bay ? 1 : g.phase === 'launch' ? 1 - fade(clamp(g.transit / 1.5, 0, 1)) : 0
  const direction = g.forward
  const top = up.clone().applyQuaternion(body.quaternion)
  const follow = g.p
    .clone()
    .addScaledVector(direction, -size * (portrait ? 2.6 : 1.93))
    .addScaledVector(top, size * 0.45)
  const target = g.p.clone().addScaledVector(direction, 74).addScaledVector(top, 1)
  const tilt = reduced ? 0 : sin(t * 0.22) * 0.108
  if (preview) {
    const offset = portrait ? v(0.97 + tilt, 0.48, 1.43) : v(0.99 + tilt, 0.49, 1.49)
    const aim = portrait ? v(0, -0.03, 0) : v(-0.38, 0.15, 0.34)
    follow.lerp(
      g.p.clone().addScaledVector(offset, size * (portrait ? Math.max(1, 0.68 / cam.aspect) : 1)),
      preview,
    )
    target.lerp(g.p.clone().addScaledVector(aim, size), preview)
  }
  if (g.phase === 'dock') {
    const a = clamp(g.transit / 1.2, 0, 1)
    follow.lerp(g.p.clone().add(v(9, 6, -15)), a)
    target.lerp(g.p, a)
  }
  if (!preview && g.phase !== 'dock' && !g.sector.clear(g.p, follow, 0.1)) {
    let near = 0,
      far = 1
    for (let i = 0; i < 7; i++) {
      const k = (near + far) / 2
      if (g.sector.clear(g.p, g.p.clone().lerp(follow, k), 0.2)) near = k
      else far = k
    }
    follow.lerp(g.p, 1 - near)
  }
  cam.position.copy(follow)
  cam.up.copy(up).lerp(top, preview ? 0 : 0.22)
  cam.lookAt(target)
  cam.fov =
    (portrait ? 69 : 58) - preview * (portrait ? 16 : 12) + (reduced ? 0 : clamp(g.thrust - 1, 0, 1) * 9)
  cam.updateProjectionMatrix()
  cam.updateMatrixWorld(true)
  body.visible = cam.position.distanceTo(g.p) > size * 0.81 && g.phase !== 'lost'
}

function carrierCamera(cam, bounds, time) {
  const size = bounds.getSize(v()),
    center = bounds.getCenter(v())
  const shift = cam.aspect < 0.95 ? 0 : 0.16 * cam.aspect
  const diameter = Math.max(size.x, size.z, size.y * 1.7)
  const range = diameter * Math.max(1.4, (shift ? 2.39 : 1.47) / cam.aspect)
  const axis = v(0.51 + 0.09 * sin(time * 0.25), 0.44, 1).normalize()
  cam.position.copy(center).addScaledVector(axis, range)
  cam.up.copy(up)
  cam.lookAt(center.addScaledVector(up.clone().cross(axis).normalize(), -range * shift))
  cam.fov = 48
  cam.updateProjectionMatrix()
  cam.updateMatrixWorld(true)
}

function world(scene, g, craft) {
  const glow = glowMap()
  const sky = saturn(scene, glow)
  const updateWreck = caldera(scene, glow)
  const ice = iceBelt(scene, g.sector.ice)
  const glints = wake(scene)
  runway(scene)
  const key = lightRig(scene)
  key.color.set(0xffdfb5)
  key.position.set(75, 84, 27)
  // Keep the dark side of the wreck legible against Saturn.
  for (const light of scene.children) if (light.isLight && light !== key) light.intensity *= 0.55
  const lamp = new T.PointLight(0x8bdcff, 80, 19)
  const beam = new T.SpotLight(0xc2e8ff, 200, 142, 0.59, 0.72, 1.6)
  const spot = new T.Object3D()
  beam.target = spot
  scene.add(lamp, beam, spot)
  scene.fog = new T.FogExp2(0x0a1930, 0.00053)
  const shadow = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({
      color: 0x01050d,
      transparent: true,
      opacity: 0.92,
      map: glow,
      depthWrite: false,
    }),
  )
  shadow.rotation.x = -PI / 2
  scene.add(shadow)
  const bodies = contacts.map((c, i) => {
    const m = payloadModel(i, glow)
    m.position.copy(c.p)
    scene.add(m)
    return m
  })
  const guards = g.sentries.map(() => {
    const m = sentry(glow)
    scene.add(m)
    return m
  })
  const bolts = []
  const makeBolt = () => {
    const obj = new T.Mesh(new T.CylinderGeometry(0.28, 0.18, 6, 6), new T.MeshBasicMaterial())
    obj.add(halo(glow, 0xffffef, 6, 0.8))
    scene.add(obj)
    return obj
  }
  let exhaust = []
  function motors(model) {
    exhaust = []
    for (const [x, y, z, r] of model.userData.nozzles) {
      const group = new T.Group()
      group.position.set(x, y, z)
      for (let i = 0; i < 2; i++) {
        const len = (i ? 6.2 : 3.5) * r
        const jet = new T.Mesh(
          new T.ConeGeometry(r * (i ? 0.84 : 0.54), len, 10),
          new T.MeshBasicMaterial({
            color: i ? 0x1eaaff : 0xeaffff,
            transparent: true,
            opacity: i ? 0.46 : 0.94,
            depthWrite: false,
            blending: T.AdditiveBlending,
          }),
        )
        jet.rotation.z = -PI / 2
        jet.position.x = len / 2
        group.add(jet)
      }
      const plume = halo(glow, 0x57c5ff, r * 9, 0.82)
      group.add(plume)
      model.add(group)
      exhaust.push(group)
    }
  }
  return {
    motors,
    update(cam, t, reduced, inspecting) {
      glints(g, reduced)
      shadow.visible = g.phase === 'bay' || g.phase === 'launch' || g.phase === 'dock'
      shadow.position.set(g.p.x - 1, -3.01, g.p.z - 0.6)
      shadow.scale.set(g.spec.size * 2.25, g.spec.size * 2, 1)
      shadow.material.opacity = 0.86 * clamp((g.p.z + 38) / 10, 0, 1)
      ice(g.time, inspecting)
      updateWreck(g, t)
      sky.update(cam, t)
      lamp.position
        .copy(g.p)
        .addScaledVector(g.forward, -1.6)
        .add(v(0, 2, 0))
      lamp.intensity = g.flash ? 148 : 12 + g.thrust * 10
      beam.position.copy(g.p).addScaledVector(g.forward, g.spec.size * 0.52)
      spot.position.copy(g.p).addScaledVector(g.forward, 40)
      beam.visible = g.active
      // Dim the work light on final approach to preserve the hull markings.
      beam.intensity = 120 + 1550 * clamp((g.distance - 20) / 65, 0, 1)
      for (const [i, thrust] of exhaust.entries()) {
        thrust.scale.x = (g.phase === 'bay' ? 0.12 : 0.37 + g.thrust * 1.55) * (1 + 0.08 * sin(t * 37 + i))
      }
      for (const [i, obj] of bodies.entries()) {
        const item = contacts[i]
        const pull = g.effects.find((e) => e.type === 'pickup' && e.p.equals(item.p))
        obj.visible = !g.taken(item) || !!pull
        const k = pull ? fade(pull.age / pull.duration) : 0
        obj.scale.setScalar(1 - k)
        obj.position.lerpVectors(item.p, craft.position, k)
        obj.rotation.set(0.28 * Math.sin(t * 0.4 + i), t * 0.28 + i, 0.18)
      }
      for (const [i, obj] of guards.entries()) {
        const b = g.sentries[i]
        obj.visible = b.hp > 0
        obj.position.copy(b.p)
        obj.rotation.y = b.armed ? Math.atan2(g.p.z - b.p.z, b.p.x - g.p.x) : b.angle
        obj.rotation.x = 0.34 * Math.sin(t + i)
        obj.children[1].material.color.set(b.hit ? 0xff613d : 0xffffff)
      }
      while (bolts.length < g.shots.length) bolts.push(makeBolt())
      bolts.forEach((m, i) => {
        const shot = g.shots[i]
        m.visible = !!shot
        if (shot) {
          m.material.color.set(shot.enemy ? 0xff5134 : 0x89f5ff)
          m.position.copy(shot.p)
          m.quaternion.setFromUnitVectors(up, shot.v.clone().normalize())
        }
      })
    },
    dispose() {
      sky.dispose()
      glow.dispose()
    },
  }
}

export function ringView(host, g) {
  const scene = new T.Scene()
  const cam = new T.PerspectiveCamera(58, 1, 0.19, 39000)
  const craft = new T.Group()
  scene.add(craft)
  let model,
    fit,
    kit,
    carrier,
    bounds,
    gl,
    canvas,
    env,
    lite,
    w = 1,
    h = 1
  let inspect = false
  try {
    gl = engine()
  } catch {}
  function project(p) {
    const point = p.clone().applyMatrix4(cam.matrixWorldInverse)
    const depth = -point.z
    const scale = (0.5 * h * cam.projectionMatrix.elements[5]) / Math.max(0.02, Math.abs(depth))
    return { x: w / 2 + point.x * scale, y: h / 2 - point.y * scale, front: depth > cam.near, scale, depth }
  }
  const reduced = matchMedia('(prefers-reduced-motion:reduce)')
  function resize() {
    w = host.clientWidth || 1
    h = host.clientHeight || 1
    cam.aspect = w / h
    const density = Math.min(devicePixelRatio, 1.6, Math.sqrt(2300000 / (w * h)))
    if (gl) gl.setSize(Math.round(w * density), Math.round(h * density), false)
    else {
      canvas.width = w
      canvas.height = h
    }
  }
  function refresh() {
    if (g.carrier !== fit) {
      disposeNode(carrier)
      fit = g.carrier
      carrier = flagship(scene, fit)
      bounds = new T.Box3().setFromObject(carrier, true)
      g.sector.carrier(bounds)
    }
    if (kit !== g.fighter.kit) {
      disposeNode(model)
      kit = g.fighter.kit
      model = airModel(kit, !!gl)
      model.rotation.y = -PI / 2
      model.scale.setScalar(g.spec.size / 24)
      craft.add(model)
      env?.motors(model)
    }
  }
  function setup() {
    canvas = gl?.domElement || document.createElement('canvas')
    canvas.className = 'ringWorld'
    canvas.setAttribute('aria-hidden', 'true')
    host.prepend(canvas)
    host.dataset.renderer = gl ? 'webgl' : 'canvas'
    if (gl) {
      env = world(scene, g, craft)
      canvas.addEventListener('webglcontextlost', fallback)
    } else lite = lightView(canvas.getContext('2d'), g, project)
    refresh()
    resize()
  }
  function fallback(e) {
    e.preventDefault()
    dispose()
    gl = env = fit = kit = null
    scene.clear()
    craft.clear()
    scene.add(craft)
    setup()
  }
  function dispose() {
    canvas.removeEventListener('webglcontextlost', fallback)
    canvas.remove()
    env?.dispose()
    disposeNode(scene)
  }
  setup()
  return {
    resize,
    project,
    dispose,
    preview(showCarrier) {
      inspect = showCarrier
    },
    draw(time) {
      refresh()
      const t = reduced.matches ? 0 : time
      craft.position.copy(g.p)
      craft.rotation.set(g.pitch, -g.yaw, g.bank, 'YXZ')
      if (g.phase === 'bay') craft.position.y = 0.13 * sin(t * 1.65)
      if (inspect) carrierCamera(cam, bounds, gl ? t : 0)
      else positionCamera(cam, g, craft, t, reduced.matches)
      scene.updateMatrixWorld(true)
      if (gl) {
        env.update(cam, t, reduced.matches, inspect)
        gl.render(scene, cam)
      } else lite(w, h, craft, cam, carrier, t, inspect)
    },
  }
}
