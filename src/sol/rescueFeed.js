import * as T from 'three'
import { sound } from '../sound.js'
import { disposeNode, engine, lightRig } from './forge3d.js'
import { paint } from './deckView.js'
import { art } from './media.js'
import { contact } from './lifeboat.js'
import { capsuleModel, tenderModel, grip } from './rescueModel.js'

// Search telemetry is a short visual replay. The order and its time cost
// have already been saved. Skipping or closing the panel can't lose a rescue.
export function rescueFeed(area, site) {
  const host = area.querySelector('.prFeedModel'),
    status = area.querySelector('output')
  const color = assets[art(site)] || assets.world_earth
  area.style.setProperty('--limb', `url('${color}')`)
  area.style.setProperty('--sky', `url('${assets.world_galaxy}')`)
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(26, 1, 0.05, 110)
  const capsule = capsuleModel(),
    drone = tenderModel()
  scene.add(capsule, drone)
  lightRig(scene)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  let gl,
    canvas,
    frame,
    last = -1,
    begin,
    done,
    soundPlayed,
    spin = 0
  const { smoothstep } = T.MathUtils
  try {
    gl = engine()
  } catch {}
  function setup() {
    canvas = gl?.domElement || document.createElement('canvas')
    canvas.className = 'prCanvas'
    canvas.setAttribute('aria-hidden', 'true')
    host.dataset.renderer = gl ? 'webgl' : 'canvas'
    host.replaceChildren(canvas)
    if (gl) canvas.addEventListener('webglcontextlost', fallback)
  }
  function fallback() {
    canvas.removeEventListener('webglcontextlost', fallback)
    gl = null
    setup()
    refresh()
  }
  function refresh() {
    if (!frame) frame = requestAnimationFrame(draw)
  }
  function draw(now) {
    frame = null
    if (done && now - begin >= 4350) return done()
    const w = host.clientWidth,
      h = host.clientHeight
    if (!w || !h) {
      if (done) refresh()
      return
    }
    const playing = !!done
    if (playing || !reduced) refresh()
    if (last >= 0 && now - last < (playing ? 15 : gl ? 45 : 96)) return
    const dt = last < 0 ? 0 : Math.min(0.125, (now - last) / 1000)
    last = now
    const seconds = playing ? (now - begin) * 0.001 : 0
    if (!playing && !reduced) spin += dt
    const open = smoothstep(seconds, 0, 0.98),
      dock = smoothstep(seconds, 0, 2.38)
    const clamp = smoothstep(seconds, 2.3, 2.87),
      depart = smoothstep(seconds, 3.2, 4.65)
    const factor = Math.min(gl ? 2 : 1.35, Math.max(1, devicePixelRatio))
    const width = Math.round(factor * w),
      height = Math.round(factor * h)
    if (width !== canvas.width || height !== canvas.height) {
      if (gl) gl.setSize(width, height, false)
      else {
        canvas.width = width
        canvas.height = height
      }
    }
    const shift = -open * 1.23 - depart * 3.94
    capsule.position.set(shift, 0.093 * Math.sin(spin) * (1 - open) + depart * 0.89, -depart * 2)
    capsule.rotation.set(0.13, Math.sin(0.73 * spin) * 0.31 * (1 - open), 0.18 * (1 - open) - depart * 0.24)
    drone.visible = playing
    drone.position.copy(capsule.position)
    drone.position.x += contact + 6.6 * (1 - dock)
    drone.position.y += 1.18 * (1 - dock)
    drone.position.z -= 0.71 * (1 - dock)
    drone.rotation.z = -0.29 * (1 - dock) - depart * 0.24
    if (depart) drone.position.y -= depart * 0.52
    grip(drone, clamp)
    if (playing) {
      if (!soundPlayed && clamp >= 0.97) {
        sound('refit')
        soundPlayed = true
      }
      const message =
        seconds < 2.29
          ? 'Closing · ' + Math.round((1 - dock) * 781) + ' m'
          : clamp < 0.97
            ? 'Clamping'
            : 'Pilot secured'
      if (status.textContent !== message) status.textContent = message
    }
    camera.aspect = w / h
    const z = Math.max(8.35 + open * 4.3, (9 + open * 6.9) / camera.aspect)
    camera.position.set((-0.41 + 0.082 * open) * z, 0.387 * z, z)
    camera.lookAt(0, 0.01, 0)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    if (gl) gl.render(scene, camera)
    else {
      const ctx = canvas.getContext('2d')
      ctx.clearRect(0, 0, width, height)
      paint(ctx, scene, camera)
    }
  }
  setup()
  const observer = new ResizeObserver(() => {
    last = -1
    refresh()
  })
  observer.observe(host)
  refresh()
  return {
    play(callback) {
      if (reduced) return callback()
      begin = performance.now()
      done = callback
      refresh()
    },
    dispose() {
      observer.disconnect()
      cancelAnimationFrame(frame)
      canvas.removeEventListener('webglcontextlost', fallback)
      canvas.remove()
      disposeNode(capsule)
      disposeNode(drone)
      gl?.renderLists.dispose()
    },
  }
}
