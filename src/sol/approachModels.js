// Render the globe, the command ship and a formation model with the same
// mesh, paint, fittings and lighting as the battle. The plot composites
// them at chart scale, keeping markers readable outside weapon range.
import * as T from 'three'
import { engine, disposeNode, lightRig } from './forge3d.js'
import { texture, planet } from './orbitSky.js'
import { raider } from './bodies.js'
import { orbitHull } from './orbitHull.js'
import { groups, slot } from './formation.js'
import { byId } from './atlas.js'
import { picture, art } from './media.js'
const pixels = 492
function target() {
  const node = document.createElement('canvas')
  node.width = node.height = pixels
  return node
}
export function approachModels(state, invalidate, grade) {
  const carrier = orbitHull(state, pixels)
  const disk = target(),
    alien = target()
  let gl
  try {
    gl = engine()
  } catch {
    gl = null
  }
  const earthScene = new T.Scene(),
    hostileScene = new T.Scene()
  const globeView = new T.OrthographicCamera(-1.05, 1.05, 1.05, -1.05, 0.1, 100)
  globeView.position.z = 10
  const shipView = new T.OrthographicCamera(-65, 65, 65, -65, 1, 600)
  shipView.up.set(0, 0, -1)
  shipView.position.y = 350
  shipView.lookAt(0, 0, 0)
  const model = new T.Group()
  if (gl)
    for (const [index, kind] of groups[grade].entries()) {
      const hull = raider(kind, index ? (grade < 4 ? 37 : 32) : 55)
      model.add(hull)
    }
  hostileScene.add(model)
  lightRig(hostileScene)
  lightRig(earthScene)
  const textures = new Map()
  let id,
    world,
    ready = false,
    orbit,
    attitude
  function get(key) {
    if (!textures.has(key))
      textures.set(
        key,
        texture(key, () => {
          orbit = null
          invalidate()
        }),
      )
    return textures.get(key)
  }
  function capture(scene, cam, buffer) {
    gl.render(scene, cam)
    const ctx = buffer.getContext('2d')
    ctx.clearRect(0, 0, pixels, pixels)
    ctx.drawImage(gl.domElement, 0, 0, pixels, pixels)
  }
  function globe(ctx, body, yaw, tilt, x, y, r, width, height) {
    if (body !== id) {
      id = body
      if (world) disposeNode(world.globe)
      orbit = null
      world = gl && planet(earthScene, { site: byId[body] }, get, true)
      if (world) {
        world.globe.position.set(0, 0, 0)
        world.globe.scale.setScalar(1 / world.radius)
        if (world.sun) {
          world.globe.children[0].material.uniforms.chartLight.value = 0.81
          world.sun.set(-0.84, 0.48, 0.42).normalize()
        }
      }
    }
    if (gl && world && !gl.getContext().isContextLost()) {
      // Crop the camera to the visible patch at high zoom. Scaling a
      // whole-planet portrait here would smear the horizon at contact.
      const l = body === 'saturn' ? 2.43 : world.sun ? 1.05 : 1.32
      const crop = r * l > Math.min(width, height) * 0.63
      const key = [yaw, tilt, ...(crop ? [x, y, r, width, height] : [])].join(',')
      if (key !== orbit) {
        Object.assign(
          globeView,
          crop
            ? { top: y / r, left: -x / r, bottom: (y - height) / r, right: (width - x) / r }
            : { top: l, left: -l, bottom: -l, right: l },
        )
        globeView.updateProjectionMatrix()
        world.globe.rotation.set(tilt - 0.25, yaw + 1.64, body === 'saturn' ? -0.36 : -0.18, 'ZXY')
        capture(earthScene, globeView, disk)
        orbit = key
      }
      const w = r * l
      if (crop) ctx.drawImage(disk, 0, 0, width, height)
      else ctx.drawImage(disk, x - w, y - w, 2 * w, 2 * w)
    } else {
      const img = picture(art(body))
      if (img?.naturalWidth) {
        const w = r * (body === 'saturn' ? 2.4 : 1.05)
        ctx.drawImage(img, x - w, y - w, w * 2, w * 2)
      } else if (img && !ready) {
        ready = true
        img.addEventListener(
          'load',
          () => {
            ready = false
            invalidate()
          },
          { once: true },
        )
      }
    }
  }
  function formation(ctx, x, y, angle, pitch, size, rear) {
    if (gl && !gl.getContext().isContextLost()) {
      const key = [angle, pitch, rear].join(',')
      if (key !== attitude) {
        model.children.forEach((hull, i) => {
          const q = slot(i, rear)
          hull.position.set(-q.x * 0.22, q.z * 0.19, q.y * 0.24)
        })
        model.rotation.set(0.24, Math.PI - angle, -pitch, 'YZX')
        capture(hostileScene, shipView, alien)
        attitude = key
      }
    }
    if (gl && !gl.getContext().isContextLost()) {
      const d = size * 1.61
      ctx.drawImage(alien, x - d / 2, y - d / 2, d, d)
      return
    }
    const sprite = picture('foe4')
    if (!sprite.width) return
    for (const sign of [1, -1, 0]) {
      const d = size * (sign ? 0.61 : 1)
      const rear = size * (sign ? -0.54 : 0)
      const spread = sign * size * 0.34
      const px = x + rear * Math.cos(angle) - spread * Math.sin(angle),
        py = y + rear * Math.sin(angle) + spread * Math.cos(angle)
      ctx.drawImage(sprite, px - d / 2, py - d / 2, d, d)
    }
  }
  function dispose() {
    carrier.dispose()
    disposeNode(earthScene)
    disposeNode(hostileScene)
    for (const tex of textures.values()) tex.dispose()
  }
  return { carrier, globe, formation, dispose }
}
