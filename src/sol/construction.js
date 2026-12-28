// Shipyard-only articulated construction pass. The actual carrier groups
// translate onto their mounts. Two maintenance drones make a welding pass
// down opposite sides of the hull, then depart under power.
import * as T from 'three'
import { haloMap } from '../model.js'
import { hullModel } from './bodies.js'

const { smoothstep } = T.MathUtils
const phases = {
  frame: [0, 0.24],
  bay: [0.1, 0.39],
  power: [0.22, 0.51],
  engine: [0.34, 0.6],
  extra: [0.45, 0.7],
  gun: [0.54, 0.81],
}
export function travelFor(part, t) {
  if (part.kind === 'Primary truss') return 0
  const [start, end] = phases[part.socket || 'frame']
  return 0.85 * (1 - smoothstep(t, start, end))
}
export function builders() {
  const group = new T.Group()
  const halo = haloMap()
  const up = new T.Vector3(0, 1, 0)
  const bow = new T.Vector3(-1, 0, 0)
  const spark = new T.MeshBasicMaterial({
    color: 0xffbd5b,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  const ray = new T.CylinderGeometry(0.16, 0.16, 1, 6)
  const arc = new T.MeshBasicMaterial({
    color: 0xbafaff,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  const geometry = new T.BoxGeometry(0.083, 0.095, 0.57)
  const units = [1, -1].map((s, i) => {
    const bot = hullModel({ kind: i ? 2 : 0 })
    bot.name = 'Assembly drone'
    bot.scale.setScalar(0.39)
    const weld = new T.Mesh(ray, arc)
    const light = new T.Sprite(
      new T.SpriteMaterial({
        color: 0x63dcff,
        map: halo,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    )
    const plume = new T.Sprite(
      new T.SpriteMaterial({
        color: 0x63dcff,
        map: halo,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    )
    const flakes = new T.InstancedMesh(geometry, spark, 22)
    flakes.frustumCulled = false
    group.add(bot, weld, light, flakes, plume)
    return { s, bot, weld, light, flakes, plume }
  })
  const scratch = new T.Object3D()
  const axis = new T.Vector3()
  const tail = new T.Vector3()
  const origin = new T.Vector3()
  function animate(t, frame, destination) {
    group.visible = t != null
    if (!group.visible) return
    const inout = smoothstep(t, 0, 0.15) * (1 - smoothstep(t, 0.81, 0.99))
    const progress = smoothstep(t, 0.06, 0.86)
    const burn = smoothstep(t, 0.09, 0.18) * (1 - smoothstep(t, 0.78, 0.86))
    const span = [6.7, 6, 7.5, 11.5][frame]
    for (const { s, bot, weld, light, flakes, plume } of units) {
      const x = s * (46 - 92 * progress)
      const y = 2.6 * Math.cos(t * 6.4) + 2.4
      const z = span * 0.95
      const approach = 1 - smoothstep(t, 0, 0.23)
      const departure = smoothstep(t, 0.8, 1)
      origin.set(x, s * y, z)
      const spread = 6 * Math.sin(Math.PI * progress) + 10 * approach + 9 * departure
      if (s === 1) bot.position.set(x + 8, 18 + spread + 5 * Math.sin(t * 6.28), z + 2.5)
      else bot.position.set(x - 8, -8 - spread * 0.32, z + 23 + spread)
      if (frame === 1) bot.position.y += s * 3
      if (destination) {
        const location = destination(progress, s)
        bot.position.add(location.clone().sub(origin))
        origin.copy(location)
      }
      axis.subVectors(origin, bot.position)
      const distance = axis.length()
      axis.normalize()
      bot.quaternion.setFromUnitVectors(bow, axis)
      bot.rotateX(s * (0.55 + t * 0.55))
      bot.scale.setScalar(0.47 * inout)
      plume.position.copy(bot.position).addScaledVector(axis, -5.5 * inout)
      plume.scale.setScalar((5 + 4 * departure + 2 * approach) * inout)
      const flicker = 1 + 0.27 * Math.sin(t * 721 + s) + 0.21 * Math.sin(t * 142 + s)
      light.position.copy(origin)
      light.scale.setScalar(13 * flicker * burn)
      weld.position.lerpVectors(origin, bot.position, 0.5)
      weld.quaternion.setFromUnitVectors(up, axis)
      weld.scale.set(1, distance, 1)
      arc.opacity = burn * (0.6 + 0.2 * flicker)
      for (let i = 0; i < flakes.count; i++) {
        const u = (i * 0.618 + t * (14 + (i % 5))) % 1
        const radius = u * (1.3 + (i % 7))
        tail.set(Math.cos(i * 1.77), Math.sin(i * 1.77) * 0.94, s * (0.48 + 0.39 * Math.sin(i * 4)))
        scratch.position.copy(origin).addScaledVector(tail, radius)
        scratch.lookAt(origin)
        scratch.scale.setScalar(0.08 + (1 - u) * 1.24)
        scratch.updateMatrix()
        flakes.setMatrixAt(i, scratch.matrix)
      }
      flakes.instanceMatrix.needsUpdate = true
      spark.opacity = burn
    }
  }
  return { group, animate }
}
