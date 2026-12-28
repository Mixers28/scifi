// A paused 3D inspection. Reuse the idle construction renderer so changing
// contacts does not allocate another WebGL context. All picking is local.
import * as T from 'three'
import { engine, disposeNode } from './forge3d.js'
import { raider, dockHull } from './bodies.js'
import { LiteCamera, drawObject, liveKit, litePivot } from './lite.js'
import { positionId } from './grid.js'
import { stock } from './yard.js'

export function scope(stage, onPick, exhibit = null, service = null) {
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-80, 80, 70, -70, 1, 2000)
  const add = (x, y, z, tint, intensity) => {
    const lamp = new T.DirectionalLight(tint, intensity)
    lamp.position.set(x, y, z)
    scene.add(lamp)
  }
  scene.add(new T.HemisphereLight(0xd2e2ff, 0x4a5c77, 1.16))
  add(-31, 87, 52, 0xffefda, 3.05)
  add(20, 40, -84, 0x9bd4ff, 3.59)
  add(-86, -41, 11, 0xff8354, 1.31)
  const ray = new T.Raycaster()
  let renderer
  try {
    renderer = engine()
  } catch {}
  const canvas = renderer ? renderer.domElement : document.createElement('canvas')
  const ctx = renderer ? null : canvas.getContext('2d')
  canvas.removeAttribute('aria-hidden')
  canvas.setAttribute('aria-label', 'Drag to rotate the ship. Tap a module to select it.')
  canvas.className = 'scopeRender'
  canvas.style.cssText = ''
  stage.append(canvas)
  const marker = document.createElement('div')
  marker.className = 'scopeCross'
  marker.innerHTML = '<i></i><i></i><i></i><i></i>'
  stage.append(marker)
  let a,
    model,
    hot = 0,
    yaw = service ? -0.49 : -0.42,
    tilt = service ? 0.58 : 0.85,
    split = false,
    zoom = 1,
    points = [],
    labels = new Map(),
    xform = []
  const eye = new T.Vector3(),
    mid = new T.Vector3(),
    size = new T.Vector3()
  const rig = new LiteCamera(null)
  const origin = { x: 0, y: 0, z: 0 }
  function show(ship, active) {
    a = ship
    hot = active
    if (renderer) {
      disposeNode(model)
      model = a.human
        ? dockHull(
            a.index,
            a.fit || { ...stock, frame: a.index, paint: 0, rail: a.stats.rail, twin: a.stats.twin },
          )
        : raider(a.kind)
      scene.add(model)
      labels.clear()
      xform = []
      const box = new T.Box3().setFromObject(model, true)
      box.getCenter(mid)
      box.getSize(size)
      for (const part of model.children) {
        const q = a.human
          ? a.stats.grid
            ? a.sections.find((q) => positionId(q.cell) === part.userData.cellId)
            : a.sections.find((q) => q.slot === part.userData.socket) || a.sections[0]
          : a.sections[part.userData.section]
        const bounds = new T.Box3().setFromObject(part, true)
        if (bounds.isEmpty()) continue
        const p = bounds.getCenter(new T.Vector3())
        const half = bounds.getSize(new T.Vector3()).multiplyScalar(0.5)
        const vec = p.clone().sub(mid)
        xform.push({ q, part, p, vec, half, base: part.position.clone() })
        part.visible = !q.lost || !!service
        part.traverse((m) => {
          if (m.isMesh) labels.set(m, q)
        })
      }
    }
    service?.setup({ scene, model, xform, mid, size, a, stage })
    draw()
  }
  function draw() {
    if (!a || !stage.isConnected) return
    const w = stage.clientWidth,
      h = stage.clientHeight
    if (w <= 0 || h <= 0) return
    const pixel = Math.min(1.8, devicePixelRatio || 1)
    let anchor
    if (renderer) {
      const extent = (split ? 1.34 : 1) * Math.max(size.x, size.y, size.z)
      eye.set(Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt))
      camera.position.copy(mid).addScaledVector(eye, 760)
      camera.lookAt(mid)
      camera.updateMatrixWorld()
      // A ship viewed end-on can turn vertical during an orbit gesture.
      // Keep the tips of its separated modules inside the inspection frame.
      const right = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 0)
      const up = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 1)
      let fit =
        extent * Math.max(service ? 0.198 : exhibit ? 0.315 : a.human ? 0.47 : 0.415, (0.56 * h) / w)
      for (const { vec, half } of xform) {
        const edge = (axis) =>
          Math.abs(vec.dot(axis)) * (split ? 1.39 : 1) +
          Math.abs(axis.x) * half.x +
          Math.abs(axis.y) * half.y +
          Math.abs(axis.z) * half.z
        fit = Math.max(fit, 1.052 * edge(up), (1.052 * edge(right) * h) / w)
      }
      const radius = (fit / zoom) * (service?.expand?.(h / w) || 1)
      camera.top = radius
      camera.bottom = -radius
      camera.right = (radius * w) / h
      camera.left = -camera.right
      camera.updateProjectionMatrix()
      for (const { part, p, vec, base, q } of xform) {
        const k = split ? 0.39 : 0
        part.position.copy(base).addScaledVector(vec, k)
        if (q.i === hot && (service || part.visible)) anchor = p.clone().addScaledVector(vec, k)
        part.traverse((mesh) => {
          if (!mesh.material?.emissive) return
          mesh.material.emissive.setHex(
            service
              ? service.tint(q, hot)
              : q.i === hot
                ? a.human
                  ? 0x126278
                  : 0x704000
                : q.hp / q.max < 0.5
                  ? 0x641605
                  : 0,
          )
        })
      }
      if (a.human && !a.stats.grid && a.sections[hot] && !a.sections[hot].lost)
        anchor = new T.Vector3(...a.sections[hot].local)
          .multiplyScalar(size.x * (split ? 1.39 : 1))
          .add(mid)
      exhibit?.(xform)
      service?.draw({ xform, scene, model, a, camera, mid, size, split, hot, w, h, eye, radius })
      const pw = Math.ceil(w * pixel),
        ph = Math.ceil(h * pixel)
      if (canvas.width !== pw || canvas.height !== ph) renderer.setSize(pw, ph, false)
      renderer.render(scene, camera)
      if (anchor) {
        anchor.project(camera)
        anchor = { x: w * (0.5 + 0.5 * anchor.x), y: h * (0.5 - 0.5 * anchor.y) }
      }
    } else {
      canvas.width = Math.round(w * pixel)
      canvas.height = Math.round(h * pixel)
      ctx.setTransform(pixel, 0, 0, pixel, 0, 0)
      rig.camera(
        yaw,
        tilt,
        250,
        (Math.min(w * 0.78, h * 0.97) * 2.5 * zoom) / (service?.expand?.(h / w) || 1),
        origin,
        w / 2,
        h / 2,
      )
      if (service && service.gaps() && a.revision) {
        ctx.globalAlpha = 0.24
        drawObject(ctx, rig, a.fit || a.index, origin, 1, Math.PI)
        ctx.globalAlpha = 1
      }
      points = a.hp ? drawObject(ctx, rig, liveKit(a), origin, 1, Math.PI, 0, a) || [] : []
      service?.lite({ ctx, rig, a, hot, w, h })
      const q = a.sections[hot]
      if (q && !q.lost) anchor = litePivot(rig, a, q)
    }
    marker.hidden = !anchor || (a.sections[hot]?.lost && !service?.gaps())
    if (anchor) {
      marker.style.left = anchor.x + 'px'
      marker.style.top = anchor.y + 'px'
    }
  }
  function pick(x, y) {
    const pin = service?.nearest(x, y)
    if (pin) return pin
    if (renderer) {
      ray.setFromCamera({ x: (2 * x) / stage.clientWidth - 1, y: 1 - (2 * y) / stage.clientHeight }, camera)
      const hit = ray.intersectObject(model, true).find((i) => {
        if (!labels.has(i.object)) return false
        if (!service) return !labels.get(i.object).lost
        for (let n = i.object; n; n = n.parent) if (!n.visible) return false
        return true
      })
      return hit && labels.get(hit.object)
    }
    const hit = points
      .slice()
      .reverse()
      .find((p) =>
        p.list.every((v, i) => {
          const n = p.list[(i + 1) % p.list.length]
          return (n.x - v.x) * (y - v.y) >= (n.y - v.y) * (x - v.x)
        }),
      )
    if (hit && hit.id != null)
      return a.stats?.grid ? a.sections.find((q) => positionId(q.cell) === hit.id) : a.sections[hit.id]
    if (a.human && !a.stats.grid)
      return a.sections
        .filter((q) => !q.lost)
        .map((q) => {
          const p = rig.project({ x: 100 * q.local[0], y: 100 * q.local[2], z: 100 * q.local[1] })
          return { q, d: Math.hypot(x - p.x, y - p.y) }
        })
        .sort((a, b) => a.d - b.d)[0]?.q
  }
  const fingers = new Map()
  let spread = 0
  function gap() {
    const [a, b] = fingers.values()
    return Math.max(1, Math.hypot(a.nowX - b.nowX, a.nowY - b.nowY))
  }
  canvas.onpointerdown = (e) => {
    if (fingers.size === 2 || e.button !== 0) return
    fingers.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY,
      nowX: e.clientX,
      nowY: e.clientY,
      yaw,
      tilt,
      drag: false,
    })
    canvas.setPointerCapture(e.pointerId)
    if (fingers.size === 2) {
      for (const p of fingers.values()) p.drag = true
      spread = gap()
    }
  }
  canvas.onpointermove = (e) => {
    const start = fingers.get(e.pointerId)
    if (!start) return
    start.nowX = e.clientX
    start.nowY = e.clientY
    if (fingers.size === 2) {
      const d = gap()
      zoom = Math.min(2.6, Math.max(0.6, (zoom * d) / spread))
      spread = d
      draw()
      return
    }
    const dx = e.clientX - start.x,
      dy = e.clientY - start.y
    if (Math.hypot(dx, dy) < 5 && !start.drag) return
    start.drag = true
    yaw = start.yaw - dx * 0.011
    tilt = Math.min(1.548, Math.max(-1.54, start.tilt + dy * 0.011))
    draw()
  }
  canvas.onpointerup =
    canvas.onlostpointercapture =
    canvas.onpointercancel =
      (e) => {
        const start = fingers.get(e.pointerId)
        if (!start) return
        fingers.delete(e.pointerId)
        for (const p of fingers.values()) Object.assign(p, { x: p.nowX, y: p.nowY, yaw, tilt })
        if (start.drag || e.type !== 'pointerup') return
        const r = canvas.getBoundingClientRect()
        const q = pick(e.clientX - r.left, e.clientY - r.top)
        if (q) onPick(q)
      }
  canvas.onwheel = (e) => {
    e.preventDefault()
    zoom = Math.max(0.6, Math.min(2.6, zoom * Math.exp(-e.deltaY * 0.0013)))
    draw()
  }
  const observer = new ResizeObserver(draw)
  observer.observe(stage)
  return {
    show,
    redraw: draw,
    select(i) {
      hot = i
      draw()
    },
    split() {
      split = !split
      draw()
      return split
    },
    reset() {
      zoom = 1
      yaw = service ? -0.49 : -0.42
      tilt = service ? 0.58 : 0.85
      draw()
    },
    isGL: !!renderer,
    metrics() {
      return renderer ? { ...renderer.info.render } : null
    },
    dispose() {
      observer.disconnect()
      service?.dispose()
      disposeNode(model)
      renderer?.renderLists.dispose()
      canvas.onpointerdown =
        canvas.onpointermove =
        canvas.onpointerup =
        canvas.onwheel =
        canvas.onlostpointercapture =
        canvas.onpointercancel =
          null
      canvas.remove()
      canvas.removeAttribute('aria-label')
      canvas.className = ''
      marker.remove()
    },
  }
}
