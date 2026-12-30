// Isolated flight-deck camera. Borrow the yard renderer, keep its camera
// untouched, and return it as soon as the dialog closes.
import * as T from 'three'
import { deckMount, wingModel, torch } from './bodies.js'
import { moduleMesh, orientation, cellXYZ } from './modules3d.js'
import { disposeNode, engine, lightRig } from './forge3d.js'
import { cellMap, adjacent, pitch, bayCapacity, isFighterDeck } from './grid.js'
import { gap, ejectionSpeed, craftLength } from './departure.js'

// Project the identical low-detail aperture and craft when WebGL is absent.
// The camera is fixed between gestures, so cache the stationary hull.
export function paint(ctx, model, camera) {
  const w = ctx.canvas.width,
    h = ctx.canvas.height
  const faces = [],
    v = new T.Vector3(),
    rgb = new T.Color()
  const normal = new T.Vector3(),
    sun = new T.Vector3(0.7, 0.83, 0.56).normalize()
  model.updateMatrixWorld(true)
  model.traverseVisible((m) => {
    if (!m.isMesh) return
    const { position: p, normal: n, color: c } = m.geometry.attributes
    const projected = []
    const indices = m.geometry.index.array
    for (let j = 0; j < p.count; j++) {
      v.fromBufferAttribute(p, j).applyMatrix4(m.matrixWorld).project(camera)
      projected.push([(1 + v.x) * 0.5 * w, (1 - v.y) * 0.5 * h, v.z])
    }
    for (let i = 0; i < indices.length; i += 3) {
      const j = indices[i],
        a = projected[j],
        b = projected[indices[i + 1]],
        d = projected[indices[i + 2]]
      if ((b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]) >= 0) continue
      const k = m.material.isMeshBasicMaterial
        ? 1
        : 0.29 +
          Math.max(0, normal.fromBufferAttribute(n, j).transformDirection(m.matrixWorld).dot(sun)) * 0.76
      faces.push({
        a,
        b,
        d,
        z: a[2] + b[2] + d[2],
        color: rgb.fromBufferAttribute(c, j).multiplyScalar(k).getStyle(),
      })
    }
  })
  ctx.lineWidth = 0.52
  for (const { a, b, d, color } of faces.sort((a, b) => b.z - a.z)) {
    ctx.fillStyle = ctx.strokeStyle = color
    ctx.beginPath()
    ctx.moveTo(a[0], a[1])
    ctx.lineTo(b[0], b[1])
    ctx.lineTo(d[0], d[1])
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
  }
}

export function deckView(el, update) {
  const host = el('fdStage'),
    scene = new T.Scene(),
    camera = new T.PerspectiveCamera(31, 1, 0.125, 220)
  let gl
  try {
    gl = engine()
  } catch {}
  const canvas = gl?.domElement || document.createElement('canvas')
  const bg = !gl && document.createElement('canvas')
  canvas.className = 'fdCanvas'
  canvas.setAttribute('aria-hidden', 'true')
  host.prepend(canvas)
  host.dataset.renderer = gl ? 'webgl' : 'canvas'
  lightRig(scene)
  const keyLight = new T.PointLight(0x71dcff, 54, 14)
  keyLight.position.set(7.41, 1.27, 0)
  scene.add(keyLight)
  let model,
    craft,
    wing = [],
    count = 0,
    frame = 0,
    clock = 0,
    playing = false,
    last = 0,
    ready = false
  let turn = 0.84,
    tilt = 0.24,
    drag
  const reduce = matchMedia('(prefers-reduced-motion:reduce)')
  const finish = () => gap * (count - 1) + 0.39
  const refresh = () => {
    if (!model || !host.clientWidth) return
    const w = host.clientWidth,
      h = host.clientHeight,
      density = Math.min(2, Math.max(1.25, devicePixelRatio))
    const width = Math.ceil(w * density),
      height = Math.ceil(h * density)
    if (gl) gl.setSize(width, height, false)
    else {
      canvas.width = bg.width = width
      canvas.height = bg.height = height
    }
    camera.aspect = w / h
    camera.fov = Math.max(29, Math.min(47, 50 / camera.aspect))
    const dist = 39
    camera.position.set(
      10.8 + dist * Math.cos(turn) * Math.cos(tilt),
      dist * Math.sin(tilt),
      dist * Math.sin(turn) * Math.cos(tilt),
    )
    camera.lookAt(10.8, 0, 0)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    if (!gl) paint(bg.getContext('2d'), model, camera)
    show()
  }
  function show() {
    const at = clock
    let launched = 0
    for (const [i, obj] of wing.entries()) {
      const t = at - i * gap
      const active = t >= 0 && t < 0.39
      obj.visible = active
      if (t > 0.08) launched++
      if (!active) continue
      // A slow-motion view of the rails, with the same separation, sizes and
      // exit velocity as a 20 m pitch in flight. Banking begins in free space.
      const dt = Math.max(0, t - 0.08),
        clear = Math.max(0, t - 0.196)
      const x = t < 0.08 ? 5.64 + 4.16 * (t / 0.08) ** 2 : 9.8 + ejectionSpeed(pitch) * dt
      obj.position.set(x, clear * clear * 117, clear * clear * 84 * (i % 2 ? 1 : -1))
      if (gl)
        for (const jet of obj.children.slice(1)) {
          jet.visible = x > 10.4
          jet.scale.set(1.1 + Math.min(4.5, dt * 60), 0.355, 0.355)
        }
      obj.rotation.set(
        -clear * 3.57,
        Math.PI - Math.atan(clear * 1.6) * (i % 2 ? 1 : -1),
        -Math.atan(clear * 2.25),
        'YZX',
      )
    }
    host.dataset.departed = String(launched)
    update(playing, launched, count, at >= finish())
    if (gl) gl.render(scene, camera)
    else {
      const ctx = canvas.getContext('2d')
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(bg, 0, 0)
      paint(ctx, craft, camera)
    }
  }
  function tick(now) {
    if (!playing) return
    if (last) clock += Math.min(110, now - last) / 4900
    last = now
    if (clock >= finish()) {
      clock = finish()
      playing = false
    }
    show()
    if (playing) frame = requestAnimationFrame(tick)
  }
  function toggle() {
    if (!ready) return
    cancelAnimationFrame(frame)
    if (reduce.matches) {
      clock = clock >= finish() ? 0 : Math.min(finish(), clock + 0.16)
      show()
      return
    }
    if (clock >= finish()) clock = 0
    playing = !playing
    last = 0
    if (playing) frame = requestAnimationFrame(tick)
    show()
  }
  const observer = new ResizeObserver(refresh)
  observer.observe(host)
  const controller = new AbortController()
  const listen = (type, fn) => host.addEventListener(type, fn, { signal: controller.signal })
  listen('pointerdown', (e) => {
    if (e.target !== canvas) return
    host.setPointerCapture(e.pointerId)
    drag = { x: e.clientX, y: e.clientY }
  })
  listen('lostpointercapture', () => (drag = null))
  listen('pointermove', (e) => {
    if (!drag) return
    turn = Math.max(-1.39, Math.min(1.39, turn + (e.clientX - drag.x) * 0.009))
    tilt = Math.max(-0.85, Math.min(0.85, tilt + (e.clientY - drag.y) * 0.009))
    drag = { x: e.clientX, y: e.clientY }
    refresh()
  })
  return {
    toggle,
    load(host, fit, cells) {
      playing = false
      cancelAnimationFrame(frame)
      disposeNode(model)
      disposeNode(craft)
      clock = 0
      const map = cellMap(cells)
      model = new T.Group()
      const { k, d } = host.port
      // Keep surrounding plates in the shot, so the open frame reads as
      // part of the ship. Do not draw neighbors that obstruct this camera.
      model.quaternion.copy(orientation(d)).invert()
      for (const c of [host, ...adjacent(map, host)]) {
        if (!c) continue
        const p = cellXYZ(c, [host.x, host.y, host.z])
        const delta = p.clone().applyQuaternion(model.quaternion)
        // Dorsal and ventral hatches put the keel on the preview's Y axis.
        // Include it there so both ends of the host remain attached.
        if (delta.x > 1 || (Math.abs(delta.y) > 1 && d !== 2 && d !== 3)) continue
        const part = moduleMesh(c, fit, map, deckMount, { detail: !!gl && host === c })
        part.position.copy(p)
        model.add(part)
      }
      const fighter = isFighterDeck(k)
      count = bayCapacity(k)
      const kind = fighter ? 1 : k === 'hospital' || k === 'drill' ? 2 : 4
      craft = new T.Group()
      const length = craftLength(fighter)
      const sample = wingModel(fighter, kind, length)
      if (gl)
        for (const z of fighter ? [-0.121, 0.121] : [0]) {
          const jet = torch(0x41c3ff)
          jet.position.set(length * 0.484, fighter ? -0.23 : 0, z * length)
          sample.add(jet)
        }
      wing = Array.from({ length: count }, () => sample.clone())
      craft.add(...wing)
      scene.add(model, craft)
      ready = true
      refresh()
    },
    dispose() {
      controller.abort()
      playing = ready = false
      cancelAnimationFrame(frame)
      observer.disconnect()
      disposeNode(scene)
      canvas.remove()
    },
  }
}
