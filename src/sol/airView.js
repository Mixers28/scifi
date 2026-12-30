import * as T from 'three'
import { airModel } from './airModel.js'
import { inspectModel, assembly } from './airWear.js'
import { art } from './media.js'
import { paint } from './deckView.js'
import { engine, lightRig, disposeNode } from './forge3d.js'
const { sin, cos, max, min, hypot, PI } = Math
export function airView(host, site) {
  const stage = host.parentElement
  const planet = stage.querySelector('.dockPlanet')
  const earth = site === 'earth' || site === 'l1'
  stage.style.backgroundImage =
    'linear-gradient(150deg,#02081c28,#0209131f),url("' + assets.world_galaxy + '")'
  planet.style.backgroundImage = 'url("' + (earth ? assets.earth : assets[art(site)]) + '")'
  planet.classList.toggle('homeworld', earth)
  planet.classList.toggle('ringed', site === 'saturn')
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(29, 1, 0.1, 300)
  let gl, canvas, model, frame, kit, turn, tilt, zoom, drag, hull, animate
  const gestures = new Map()
  const events = new AbortController()
  const listen = (el, event, fn) => el.addEventListener(event, fn, { signal: events.signal })
  try {
    gl = engine()
  } catch {}
  function create() {
    canvas = gl?.domElement || document.createElement('canvas')
    canvas.className = 'awCanvas'
    canvas.setAttribute('aria-hidden', 'true')
    host.dataset.renderer = gl ? 'webgl' : 'canvas'
    host.replaceChildren(canvas)
    if (gl)
      listen(canvas, 'webglcontextlost', () => {
        gl = null
        create()
        fit(kit, hull, true)
      })
  }
  create()
  const key = lightRig(scene)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.normalBias = 0.021
  key.shadow.bias = -0.00027
  Object.assign(key.shadow.camera, { top: 15, left: -15, right: 15, bottom: -15, near: 40, far: 178 })
  key.shadow.camera.updateProjectionMatrix()
  const rim = new T.DirectionalLight(0xbceafa, 1.142)
  rim.position.set(-12, 2, -1)
  scene.add(rim)
  function draw() {
    frame = 0
    if (!model || !host.clientWidth || !host.clientHeight) return
    const w = host.clientWidth,
      h = host.clientHeight,
      dpr = min(gl ? 2 : 1.6, max(1.1, devicePixelRatio))
    const width = Math.ceil(w * dpr),
      height = Math.ceil(h * dpr)
    if (canvas.width !== width || canvas.height !== height) {
      if (gl) gl.setSize(width, height, false)
      else {
        canvas.width = width
        canvas.height = height
      }
    }
    camera.aspect = w / h
    const dist = max(42, 55 / camera.aspect) / zoom
    camera.position.set(dist * cos(turn) * cos(tilt), dist * sin(tilt), dist * sin(turn) * cos(tilt))
    camera.lookAt(0, 0.14, 0)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    if (animate) {
      if (animate()) refresh()
      else animate = null
    }
    if (gl) gl.render(scene, camera)
    else {
      const context = canvas.getContext('2d')
      context.clearRect(0, 0, width, height)
      paint(context, model, camera)
    }
  }
  function refresh() {
    if (!frame) frame = requestAnimationFrame(draw)
  }
  function fit(code, condition = 1, replace = false) {
    if (!replace && code === kit && condition === hull) return
    animate = null
    hull = condition
    kit = code
    disposeNode(model)
    model = airModel(code, !!gl)
    inspectModel(model, hull, !!gl)
    scene.add(model)
    refresh()
  }
  function view(pose = 'home') {
    turn = pose === 'stern' ? 0 : pose === 'top' || pose === 'side' ? PI / 2 : 2.226
    tilt = pose === 'top' ? 1.568 : pose === 'side' ? 0.02 : pose === 'stern' ? 0.12 : 0.47
    zoom = pose === 'top' ? 0.72 : 1
    refresh()
  }
  function shift(dx, dy) {
    turn -= dx
    tilt = min(1.568, max(-1.568, tilt + dy))
    refresh()
  }
  function scale(n) {
    zoom = min(2.12, max(0.58, zoom * n))
    refresh()
  }
  const distance = () => {
    const [a, b] = gestures.values()
    return b ? hypot(a.x - b.x, a.y - b.y) : 0
  }
  listen(host, 'wheel', (e) => {
    e.preventDefault()
    scale(Math.exp(-0.0011 * e.deltaY))
  })
  listen(host, 'pointerdown', (e) => {
    if (e.button !== 0) return
    gestures.set(e.pointerId, e)
    host.setPointerCapture(e.pointerId)
    drag = distance()
  })
  listen(host, 'pointermove', (e) => {
    const from = gestures.get(e.pointerId)
    if (!from) return
    gestures.set(e.pointerId, e)
    const next = distance()
    if (gestures.size > 1) {
      if (drag > 1) scale(next / drag)
      drag = next
    } else shift((e.x - from.x) * 0.009, (e.y - from.y) * 0.009)
  })
  listen(host, 'lostpointercapture', (e) => {
    gestures.delete(e.pointerId)
    drag = distance()
  })
  listen(host, 'keydown', (e) => {
    if (e.key === 'Home') view()
    else if (e.key.startsWith('Arrow'))
      shift(
        { ArrowLeft: 0.18, ArrowRight: -0.18 }[e.key] || 0,
        { ArrowUp: 0.15, ArrowDown: -0.15 }[e.key] || 0,
      )
    else if (['-', '+', '='].includes(e.key)) scale(e.key === '-' ? 0.89 : 1.12)
    else return
    e.preventDefault()
  })
  listen(host, 'dblclick', () => view())
  const resize = new ResizeObserver(refresh)
  resize.observe(host)
  view()
  return {
    fit,
    rebuild() {
      if (!gl || matchMedia('(prefers-reduced-motion: reduce)').matches) return
      animate = assembly(model.children)
      refresh()
    },
    view,
    scale,
    dispose() {
      events.abort()
      resize.disconnect()
      cancelAnimationFrame(frame)
      disposeNode(scene)
      key.shadow.dispose()
      canvas.remove()
    },
  }
}
