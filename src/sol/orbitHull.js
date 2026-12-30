// Draw the flight model into the plot with the yard's shared GL context.
// Look down from +Y. Screen down is +Z. The bow of a hull is local -X.
import * as T from 'three'
import { engine, disposeNode, lightRig } from './forge3d.js'
import { vessel } from './damage.js'
import { deckMount, hullModel } from './bodies.js'
import { cellXYZ, orientation, gunScale } from './modules3d.js'
import { pitch } from './grid.js'
import { railMount } from './balance.js'
import { portrait } from './blueprint.js'
import { picture } from './media.js'

export function orbitHull(state, raster = 288) {
  const ship = vessel(state)
  ship.d = 128
  const fallback = picture(portrait(state, state.hull, 'unit'))
  const scene = new T.Scene()
  const cam = new T.OrthographicCamera(-1, 1, 1, -1, 1, 800)
  const stamp = document.createElement('canvas')
  stamp.width = stamp.height = raster
  const ink = stamp.getContext('2d')
  let gl, model, prev, oldPitch
  try {
    gl = engine()
    if (gl) {
      model = hullModel(ship, true)
      const grid = ship.stats.grid
      if (grid)
        for (const c of grid.guns) {
          const step = ship.d / grid.span.length
          const rail = railMount(c, ship.fit.batteryRail)
          const gun = deckMount(rail, rail && ship.stats.twin, c.k)
          gun.position.copy(cellXYZ(c, grid.center, step))
          gun.quaternion.copy(orientation(c.d))
          gun.scale.setScalar((gunScale(c.k, rail) * step) / pitch)
          model.add(gun)
        }
      const box = new T.Box3().setFromObject(model, true)
      const r = box.getBoundingSphere(new T.Sphere()).radius * 1.04
      const group = new T.Group()
      model.position.sub(box.getCenter(new T.Vector3()))
      group.add(model)
      model = group
      scene.add(model)
      lightRig(scene)
      cam.up.set(0, 0, -1)
      cam.position.set(0, 400, 0)
      cam.zoom = 1 / r
      cam.updateProjectionMatrix()
      cam.lookAt(0, 0, 0)
      gl.setPixelRatio(1)
      gl.setSize(stamp.width, stamp.height, false)
    }
  } catch {
    gl = null
  }
  function draw(ctx, x, y, angle, d, pitch = 0) {
    if (gl && !gl.getContext().isContextLost()) {
      if (prev !== angle || oldPitch !== pitch) {
        oldPitch = pitch
        model.rotation.set(0.41, Math.PI - angle, -pitch, 'YZX')
        gl.render(scene, cam)
        ink.clearRect(0, 0, stamp.width, stamp.height)
        ink.drawImage(gl.domElement, 0, 0)
        prev = angle
      }
      ctx.drawImage(stamp, x - d / 2, y - d / 2, d, d)
    } else if (fallback.naturalWidth) {
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(angle - Math.PI + 0.29)
      ctx.drawImage(fallback, -d / 2, -d * 0.42, d, d * 0.84)
      ctx.restore()
    }
  }
  return { draw, name: ship.name, dispose: () => disposeNode(model) }
}
