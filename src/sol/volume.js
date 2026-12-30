import { pilotView, jets } from './inertialView.js'
import { railShift } from './departure.js'
import { airModel } from './airModel.js'
import { tracked } from './watch.js'
// The flight solution and view are independent. Changing from the 3D
// perspective back to the tactical display never advances or resets time.
import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { capsuleModel, tenderModel, grip } from './rescueModel.js'
import { lengthOf } from './lifeboat.js'
import { clamp, lead } from './flight.js'
import { hullModel, stone, mineralMaterial, torch, deckMount } from './bodies.js'
import { Horizon } from './orbitSky.js'
import { gunSeats } from './fittings.js'
import { orientation, gunScale, mountTint, moduleMesh } from './modules3d.js'
import { axes, pitch, positionId, cellMap } from './grid.js'
import { aim } from './damage.js'
import { attitude, mountOrigin, railMount } from './balance.js'

const { sin, cos, hypot, PI, min, max, abs, atan2, exp } = Math
const world = (v, p) => v.set(p.x, p.z || 0, p.y)
const out = new T.Vector3(),
  vec = new T.Vector3(),
  scratch = new T.Vector3()
const yAxis = new T.Vector3(0, 1, 0)
const xAxis = new T.Vector3(1, 0, 0)
const interpolateAngle = (a, b, t) => a + atan2(sin(b - a), cos(b - a)) * t

// Under thrust the modules form a single rigid body. Combine only those
// static surfaces for the flight renderer. Guns and exhaust keep their own
// transforms. Docked ships still have one selectable group per module.
function flightModel(a, detail) {
  if (a.craft) return airModel(a.kit, detail !== 'distant')
  const ship = hullModel(a, detail)
  if (!a.stats?.grid) return ship
  const groups = new Map()
  ship.traverse((m) => {
    if (!m.isMesh) return
    const id = m.material.isMeshBasicMaterial ? 'lights' : m.material.shininess
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id).push(m)
  })
  const body = new T.Group()
  for (const list of groups.values()) {
    const mat = list[0].material
    const merged = mergeGeometries(list.map((m) => m.geometry))
    // Keep contiguous index ranges so a structural break only touches the
    // index buffer. The large position, normal and color arrays stay on GPU.
    merged.userData.segments = list.map((m) => [m.parent.userData.cellId, m.geometry.index.count])
    body.add(new T.Mesh(merged, mat))
    for (const m of list) {
      m.geometry.dispose()
      if (m.material !== mat) m.material.dispose()
    }
  }
  return body
}
// Reuse a single WebGL context across all battles and expeditions.
let shared
function makeRenderer() {
  if (shared && !shared.getContext().isContextLost()) return shared
  const canvas = document.createElement('canvas')
  canvas.id = 'depthView'
  canvas.setAttribute('aria-hidden', 'true')
  const options = { antialias: false, alpha: false, powerPreference: 'high-performance', depth: true }
  const gl = canvas.getContext('webgl2', options)
  if (!gl) return null
  shared = new T.WebGLRenderer({ canvas, context: gl, ...options })
  shared.setClearColor(0x02050e, 1)
  return shared
}
export function createVolume(plane, failed) {
  let v
  try {
    const gl = makeRenderer()
    if (!gl) return null
    v = new Volume(plane, gl, failed)
    v.prepare()
    return v
  } catch (err) {
    v?.dispose()
    console.warn('Using overhead tactical display', err.message)
    return null
  }
}
class Volume {
  constructor(plane, gl, failed) {
    this.gl = gl
    this.overlay = plane
    this.g = plane.g
    this.failed = failed
    this.cam = new T.PerspectiveCamera(33, 1, 0.95, 40000)
    this.space = new T.Scene()
    this.models = new Map()
    this.drawn = new Map()
    this.scraps = new Map()
    this.rescueCraft = new Map()
    this.terrain = []
    this.verniers = []
    this.sceneCanvas = gl.domElement
    this.overlay.canvas.before(this.sceneCanvas)
    this.loss = () => {
      this.failed()
    }
    this.sceneCanvas.addEventListener('webglcontextlost', this.loss)
    this.dirty = true
    this.projector = new T.Matrix4()
    this.mode = 0
    this.slow = 0
    this.lastFrame = 0
    this.reset()
  }
  prepare() {
    const scene = this.space,
      g = this.g
    this.sky = new Horizon(scene, g, () => {
      this.dirty = true
    })
    const hemi = new T.HemisphereLight(0xb4cbf3, 0x679ed9, 0.85)
    const sun = new T.DirectionalLight(0xfff0db, 4.4)
    sun.position.set(70, 98, -35)
    const edge = new T.DirectionalLight(0x9acaee, 2.67)
    edge.position.set(-81, 18, 21)
    const bounce = new T.DirectionalLight(0xffeee0, 0.48)
    bounce.position.set(1, -5, 50)
    scene.add(hemi, sun, edge, bounce)
    this.sky.scene.add(hemi.clone(), sun.clone(), edge.clone())
    const material = mineralMaterial()
    this.tile = material.uniforms.rockTile.value
    const stones = []
    for (const a of g.rocks) {
      const geo = (stones[a.design] ||= stone(a.design, 10))
      const obj = new T.Mesh(geo, material)
      world(obj.position, a)
      obj.scale.setScalar(a.r)
      scene.add(obj)
      this.terrain.push({ a, obj })
    }
  }
  reset() {
    this.zoom = 1
    this.twist = 0
    this.tilt = 0
    this.yaw = null
    this.dirty = true
  }
  setMode(index) {
    this.mode = index
    this.sceneCanvas.hidden = index === 2
    this.reset()
    this.overlay.volume = index === 2 ? null : this
  }
  resize() {
    const { w, h, rotate, dpr } = this.overlay
    if (!w || !h) return
    if (this.portrait !== rotate) this.reset()
    this.portrait = rotate
    const scale =
      this.slow >= 9
        ? min(0.94, Math.sqrt(1160000 / (w * h)))
        : min(max(dpr, 1.22), 1.68, Math.sqrt(2110000 / (w * h)))
    this.sky.resize(w, h)
    this.gl.setSize(Math.round(w * scale), Math.round(h * scale), false)
    this.dirty = true
  }
  drag(dx, dy) {
    this.twist -= dx * 0.0061
    this.tilt = clamp(this.tilt + dy * 0.0047, this.mode ? -0.26 : -0.49, this.mode ? 1.06 : 0.83)
    this.dirty = true
  }
  dolly(factor) {
    this.zoom = clamp(
      this.zoom * factor,
      this.mode ? 0.56 : 0.69,
      this.watch ? 1.77 : this.mode ? 2.16 : 3.72,
    )
    this.dirty = true
  }
  relative(x, y) {
    const u = this.yaw || 0
    return { x: x * cos(u) + y * sin(u), y: -x * sin(u) + y * cos(u) }
  }
  // Project screen taps onto the horizontal plane at the requested altitude.
  // The inverse of the live camera matrix also handles portrait and zoom.
  ground(x, y, z) {
    const cam = this.cam,
      w = this.overlay.w,
      h = this.overlay.h
    const d = vec
      .set((x / w) * 2 - 1, 1 - (y / h) * 2, 0.4)
      .unproject(cam)
      .sub(cam.position)
      .normalize()
    if (abs(d.y) < 0.0001) return null
    const t = (z - cam.position.y) / d.y
    if (t < 0) return null
    return { x: cam.position.x + t * d.x, y: cam.position.z + t * d.z, z }
  }
  project(p) {
    const m = this.projector.elements
    const x = p.x,
      y = p.z || 0,
      z = p.y
    const depth = m[3] * x + m[7] * y + m[11] * z + m[15]
    const w = Math.max(0.3, abs(depth))
    const a = this.overlay.w / 2,
      b = this.overlay.h / 2
    return {
      x: a * (1 + (m[0] * x + m[4] * y + m[8] * z + m[12]) / w),
      y: b * (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w),
      k: this.focal / w,
      depth,
      behind: depth < 6,
    }
  }
  camera(dt) {
    const focus = tracked(this)
    const g = this.g,
      cam = this.cam,
      a = g.ship
    const { w, h, cy, bottom, top, rotate } = this.overlay
    const play = max(112, bottom - top)
    let offsetX = 0,
      offsetY = 0
    const follow = !focus && this.mode === 1
    cam.fov = follow ? 42 : 32
    this.focal = h / (2 * Math.tan((cam.fov * PI) / 360))
    let heading, elev, range
    const aim = g.target || g.job || g.aimPoint()
    if (focus) {
      offsetY = focus.rise || 0
      heading = focus.heading
      elev = focus.tilt
      range = (this.focal * focus.ship.d) / focus.diameter
      world(out, focus.ship)
    } else if (follow) {
      const look =
        aim && hypot(aim.x - a.x, aim.y - a.y) > 12 ? atan2(a.x - aim.x, a.y - aim.y) : -PI / 2 - a.angle
      const base = look + (rotate ? 0.36 : 0.74)
      if (this.yaw === null) this.tracking = base
      this.tracking = interpolateAngle(this.tracking, base, 1 - exp(-dt * 3.2))
      heading = this.tracking + this.twist
      elev = clamp((rotate ? 0.52 : 0.463) + this.tilt, 0.085, 1.47)
      range = (rotate ? max(385, (221 * h) / w) : max(276, ((318 * h) / play) * 0.75)) / this.zoom
      world(out, a)
    } else if (g.direct) {
      const view = pilotView(this.overlay, this, this.focal)
      heading = view.yaw
      elev = view.tilt
      range = view.range
      world(out, view.center)
    } else {
      heading = (rotate ? -PI / 2 - 0.061 : -0.225) + this.twist
      elev = clamp((rotate ? 0.66 : 0.692) + this.tilt, 0.14, 1.516)
      const horizontal = 1160 * abs(cos(heading)) + 555 * abs(sin(heading))
      const vertical = (1040 * abs(sin(heading)) + 474 * abs(cos(heading))) * sin(elev) + 96 * cos(elev)
      range = (g.framing * (this.focal * max(horizontal / (w * 0.975), vertical / play) + 149)) / this.zoom
      // At high zoom keep the action near the flagship in sight.
      const amount = clamp((this.zoom - 1) * 0.84, 0, 1)
      world(out, a).multiplyScalar(amount)
    }
    this.yaw = heading
    this.elevation = elev
    this.range = range
    cam.position
      .set(sin(heading) * cos(elev), sin(elev), cos(heading) * cos(elev))
      .multiplyScalar(range)
      .add(out)
    cam.up.copy(yAxis)
    cam.lookAt(out)
    cam.updateMatrixWorld()
    if (follow && aim) {
      // Frame the selected contact without moving the carrier into the HUD.
      world(vec, aim).applyMatrix4(cam.matrixWorldInverse)
      const distance = max(range * 0.68, -vec.z)
      offsetX = clamp(((this.focal * vec.x) / distance) * 0.46, -w * 0.245, w * 0.245)
      offsetY = clamp(((-this.focal * vec.y) / distance) * 0.46, -play * 0.216, play * 0.216)
    }
    if (follow) {
      // Frame the hull even when the target is off to one side. Use the
      // projected bow, stern and array tips to account for foreshortening.
      const ax = cos(a.angle),
        az = sin(a.angle)
      let xlo = Infinity,
        xhi = -Infinity,
        ylo = Infinity,
        yhi = -Infinity
      const end = (lateral, longitudinal, altitude, radius) => {
        const x = a.x + a.d * (longitudinal * ax - lateral * az),
          z = a.y + a.d * (longitudinal * az + lateral * ax)
        vec.set(x, a.z + altitude * a.d, z).applyMatrix4(cam.matrixWorldInverse)
        const k = this.focal / max(-vec.z, 3),
          r = radius * k * a.d
        xlo = min(xlo, vec.x * k - r)
        xhi = max(xhi, vec.x * k + r)
        ylo = min(ylo, -vec.y * k - r)
        yhi = max(yhi, -vec.y * k + r)
      }
      end(0, 0.46, 0, 0.071)
      end(0, -0.46, 0, 0.093)
      for (const s of [-1, 1]) {
        const spread = [0.32, 0.22, 0.27, 0.39][a.index]
        end(spread * s, a.index === 2 ? 0.29 : a.index === 0 ? 0.1 : -0.09, 0, 0.06)
        if (a.index === 2) end(spread * s, -0.28, 0, 0.06)
        if (a.index === 1) end(0, 0.02, 0.2 * s, 0.061)
      }
      const fit = (o, lo, hi, span) => {
        const half = span * 0.455
        return hi - lo > 2 * half ? (lo + hi) / 2 : clamp(o, hi - half, lo + half)
      }
      offsetX = fit(offsetX, xlo, xhi, w)
      offsetY = fit(offsetY, ylo, yhi, play)
    }
    cam.setViewOffset(w, h, offsetX, h / 2 - cy + offsetY, w, h)
    this.projector.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
  }

  getModel(key, make) {
    if (!this.models.has(key)) this.models.set(key, make())
    return this.models.get(key).clone()
  }
  mount(a) {
    const missile = !!a.from,
      drone = a.age != null
    const tag = missile
      ? 'rocket' + a.human
      : a.craft
        ? 'wing' + a.kit
        : drone
          ? a.fighter
            ? 'interceptor'
            : 'drone' + a.kind
          : a.human
            ? 'hull' + a.fleetId
            : a.derelict
              ? 'wreck'
              : a.kind
    const model = this.getModel(tag, () => flightModel(a, 'distant'))
    if (a.stats?.grid) {
      const grid = a.stats.grid,
        step = a.d / grid.span.length
      const active = []
      for (const c of grid.guns) {
        const rail = railMount(c, a.fit.batteryRail),
          twin = rail && a.stats.twin
        const obj = this.getModel('slew' + c.k + rail + twin, () => deckMount(rail, twin, c.k))
        obj.scale.setScalar((gunScale(c.k, rail) * step) / pitch)
        active.push({ obj, c, rail, gun: true })
      }
      for (const c of grid.engines) {
        const obj = this.getModel('gridJet' + c.k, () => torch(mountTint(c.k)))
        active.push({ obj, c })
      }
      const pair = { model, missile, drone, active, step }
      this.space.add(model, ...active.map((m) => m.obj))
      this.drawn.set(a, pair)
      return pair
    }
    const friendly = a.human || (drone && a.kind !== 5)
    const jet = this.getModel('jet' + (a.fit?.engine || (friendly ? 'blue' : 'red')), () =>
      torch(
        { boost: 0xff932c, vector: 0x30ffe2, rift: 0xc26dff, cruise: 0x5bdaff }[a.fit?.engine] ||
          (friendly ? 0x389cff : 0xff4729),
      ),
    )
    const flame = a.craft ? new T.Group() : jet
    if (a.craft)
      for (const [x, y, z] of model.userData.nozzles) {
        const plume = jet.clone()
        plume.position.set(x, y, z)
        flame.add(plume)
      }
    this.space.add(model, flame)
    const pair = { model, flame, missile, drone }
    if (a.human && !missile && !drone) {
      const rail = a.stats.rail && (!a.escort || !!a.fit)
      const twin = rail && a.stats.twin
      pair.gun = this.getModel('turret' + a.fleetId, () => deckMount(rail, twin, a.fit?.gun))
      pair.gun.name = a.fit?.gun || (twin ? 'Twin railgun' : rail ? 'Railgun' : 'Autocannon')
      const body = model.children[0]
      pair.gun.scale.setScalar(body.scale.x)
      pair.mount = new T.Vector3(...gunSeats[a.index]).multiplyScalar(body.scale.x).add(body.position)
      pair.axis = new T.Vector3()
      this.space.add(pair.gun)
    }
    this.drawn.set(a, pair)
    return pair
  }
  aimModules(a, entry, t, drive) {
    const { model, active, step } = entry,
      g = this.g
    model.rotation.set(...attitude(a, t), 'YZX')
    for (const { obj, c, gun, rail } of active) {
      if (!obj.visible && !(gun ? a.stats.grid.guns : a.stats.grid.engines).includes(c)) continue
      const p = mountOrigin(a, c, t, gun ? 0 : 0.464)
      world(obj.position, p)
      vec.set(...axes[c.d % 6]).applyQuaternion(model.quaternion)
      if (gun) {
        const target = (!a.escort && rail && g.rail?.target) || g.target
        if (target && target.hp > 0 && g.combat) {
          const dir = lead(
            p,
            aim(target, rail && g.rail ? g.rail.part : g.part, t),
            rail && g.rail ? 935 : g.tech.rounds ? 611 : 510,
          )
          vec.set(dir.x, dir.z, dir.y).normalize()
        }
        const recoil =
          rail && !a.escort ? g.recoil * 0.31 : g.combat ? max(0, a.gunTimer - 0.208) * 0.39 : 0
        obj.position.addScaledVector(vec, -recoil * step)
      } else {
        const aligned = drive > 1 ? -(a.ax * vec.x + a.az * vec.y + a.ay * vec.z) / drive : 0
        const power =
          a === g.ship && c.d % 6 === 1
            ? clamp((a.main || 0) / 145, 0, 1.8)
            : clamp(drive / 145, 0, 1.5) * max(0, aligned)
        const length = step * (0.114 + power * 1.41) * (0.93 + 0.07 * sin(t * 53 + c.z))
        const width = step * (0.14 + power * 0.068)
        obj.scale.set(length, width, width)
        obj.visible = power > 0.035
      }
      obj.quaternion.setFromUnitVectors(xAxis, vec)
      if (gun && c.d >= 6) obj.rotateX((PI / 2) * Math.floor(c.d / 6))
    }
  }
  fracture(a, entry) {
    entry.revision = a.revision
    if (!a.revision) return
    const { model } = entry
    if (a.stats?.grid) {
      const missing = new Set(a.sections.filter((p) => p.lost).map((q) => positionId(q.cell)))
      for (const { obj, c } of entry.active) if (missing.has(positionId(c))) obj.visible = false
      for (const m of model.children) {
        const geo = m.geometry,
          { segments } = geo.userData
        const data = geo.index.array,
          all = (geo.userData.indices ??= data.slice())
        let n = 0,
          j = 0
        for (const [id, len] of segments) {
          if (!missing.has(id)) {
            data.set(all.subarray(j, j + len), n)
            n += len
          }
          j += len
        }
        geo.setDrawRange(0, n)
        geo.index.needsUpdate = true
      }
    } else if (a.human) {
      const missing = new Set(a.sections.filter((p) => p.lost).map((q) => q.slot))
      for (const p of model.children[0].children) if (missing.has(p.userData.socket)) p.visible = false
      entry.gun.visible = !a.disabled[1]
    } else for (const p of model.children) p.visible = !a.sections[p.userData.section].lost
  }
  fragment(p) {
    const a = p.owner,
      q = p.section
    if (!a.human) {
      const whole = this.getModel(a.kind, () => hullModel(a, 'distant'))
      const part = whole.children[q.i]
      part.position.setScalar(0)
      part.scale.copy(whole.scale)
      return part
    }
    return this.getModel('fragment-' + a.id + '-' + q.i, () => {
      if (q.cell) {
        const obj = moduleMesh(q.cell, a.fit, cellMap(a.stats.grid.cells), deckMount, {
          detail: false,
          fast: true,
        })
        obj.scale.setScalar(p.size / pitch)
        return obj
      }
      const model = new T.Group()
      const whole = this.getModel('hull' + a.fleetId, () => hullModel(a, 'distant')).children[0]
      if (q.slot === 'gun') model.add(deckMount(!!a.stats.rail, !!a.stats.twin, q.k))
      else for (const m of whole.children) if (m.userData.socket === q.slot) model.add(m.clone())
      const mid = new T.Box3().setFromObject(model, true).getCenter(new T.Vector3())
      for (const m of model.children) m.position.sub(mid)
      model.scale.copy(whole.scale)
      return model
    })
  }
  wreckage() {
    const bits = this.g.debris
    for (const [p, mesh] of this.scraps)
      if (!bits.includes(p)) {
        this.space.remove(mesh)
        this.scraps.delete(p)
      }
    for (const p of bits) {
      let entry = this.scraps.get(p)
      if (!entry) {
        entry = new T.Group()
        entry.add(this.fragment(p))
        this.scraps.set(p, entry)
        this.space.add(entry)
      }
      const [r, h, b] = p.angles,
        u = p.phase,
        t = p.age
      world(entry.position, p)
      entry.rotation.set(
        r + t * (0.63 + 0.55 * cos(u)),
        h + t * 0.73 * sin(u),
        b + t * 0.55 * cos(2 * u),
        'YZX',
      )
      entry.scale.setScalar(min(1, (6 - t) * 0.9) * (p.section.hp ? 1 : 0.83))
    }
  }
  fly() {
    const g = this.g,
      t = g.elapsed
    for (const { a, obj } of this.terrain) {
      obj.rotation.set(-a.id * 0.652 + t * 0.042, a.id * 1.25 + t * 0.069, a.id * 0.817 - t * 0.021)
      world(obj.position, a)
      obj.scale.setScalar(a.r)
    }
    this.wreckage()
    const bursts = jets(g.ship, t)
    for (let i = 0; i < Math.max(bursts.length, this.verniers.length); i++) {
      let jet = this.verniers[i]
      if (!jet) {
        jet = this.getModel('rcs', () => torch(0xb5eeff))
        this.verniers.push(jet)
        this.space.add(jet)
      }
      jet.visible = !!bursts[i]
      if (!jet.visible) continue
      const { at, dir, strength } = bursts[i]
      world(jet.position, at)
      jet.quaternion.setFromUnitVectors(xAxis, world(vec, dir).normalize())
      const size = g.ship.d * (0.6 + 0.4 * strength)
      jet.scale.set(size * (0.105 + 0.038 * sin(t * 67)), size * 0.019, size * 0.019)
    }
    for (const pod of g.air?.pods || []) {
      for (const body of [pod, pod.drone]) {
        if (!body) continue
        let model = this.rescueCraft.get(body)
        if (pod.phase === 'aboard') {
          if (model) {
            this.space.remove(model)
            this.rescueCraft.delete(body)
          }
          continue
        }
        if (!model) {
          model = this.getModel(body.rescue, body === pod ? capsuleModel : tenderModel)
          this.rescueCraft.set(body, model)
          this.space.add(model)
          model.scale.setScalar(body.d / lengthOf(body))
        }
        if (body !== pod) grip(model, body.grip)
        world(model.position, body)
        model.rotation.set(0, PI - body.angle, -body.launchPitch, 'YZX')
      }
    }
    const all = [...g.craft, ...g.drones, ...g.swarm, ...g.missiles, ...(g.wreck ? g.jobs : [])]
    for (const [a, { model, flame, gun, active }] of this.drawn) {
      if (!all.includes(a) || a.hp <= 0) {
        if (active) this.space.remove(model, ...active.map((m) => m.obj))
        else this.space.remove(model, flame)
        if (gun) this.space.remove(gun)
        this.drawn.delete(a)
      }
    }
    for (const a of all) {
      if (a.hp <= 0 || a.wait > 0) continue
      const entry = this.drawn.get(a) || this.mount(a)
      const { flame, missile, drone } = entry
      if (a.craft) {
        const close = this.flier === a
        if (!!entry.detailed !== close) {
          this.space.remove(entry.model)
          entry.model = this.getModel((close ? 'follow' : 'wing') + a.kit, () => airModel(a.kit, close))
          this.space.add(entry.model)
          entry.detailed = close
        }
      }
      if (!missile && !drone && (a.human || a.kind === 'archon' || a.derelict)) {
        const close = this.project(a).k * (a.d || 148) > 510
        if (!!entry.detailed !== close) {
          const id = a.human ? 'hull' + a.fleetId : a.derelict ? 'wreck' : 'archon'
          this.space.remove(entry.model)
          entry.model = this.getModel(id + (close ? '-close' : ''), () =>
            flightModel(a, close ? true : 'distant'),
          )
          this.space.add(entry.model)
          if (entry.gun) {
            const b = entry.model.children[0]
            entry.gun.scale.setScalar(b.scale.x)
            entry.mount
              .set(...gunSeats[a.index])
              .multiplyScalar(b.scale.x)
              .add(b.position)
          }
          entry.detailed = close
          entry.revision = -1
        }
      }
      const model = entry.model
      if (a.sections && entry.revision !== a.revision) this.fracture(a, entry)
      world(model.position, a)
      if (a.derelict) {
        model.rotation.set(...attitude(a, t), 'YZX')
        flame.visible = false
        continue
      }
      const d = missile ? 18 : drone ? a.d || 24 : a.d
      if (drone) model.scale.setScalar(d / 24)
      const direction = PI - a.angle
      const drive = hypot(a.ax, a.ay, a.az)
      if (entry.active) {
        this.aimModules(a, entry, t, drive)
        continue
      }
      const roll = clamp((-a.ax * sin(a.angle) + a.ay * cos(a.angle)) * 0.0039, -0.35, 0.35)
      const pitch = missile ? a.pitch : (a.launchPitch ?? clamp((a.vz || 0) * 0.0028, -0.4, 0.4))
      const cant = a.sections ? 0.17 : 0.09
      model.rotation.set(
        a.captured ? t * 0.26 : roll + cant + sin(a.x * 0.008 + t * 0.8) * 0.026,
        direction,
        -pitch,
        'YZX',
      )
      if (a.inertial) model.rotation.set(...attitude(a, t), 'YZX')
      if (a.craft) {
        const folding =
          a.phase === 'launch'
            ? clamp(1 - a.clock / 0.18, 0, 1)
            : a.phase === 'dock'
              ? clamp(a.clock / 0.36, 0, 1)
              : 0
        if (folding) {
          const door = this.drawn.get(a.source)?.model
          if (door) {
            const facing = door.quaternion.clone().multiply(orientation(a.bay.d))
            if (a.phase === 'launch') facing.multiply(orientation(0))
            model.quaternion.slerp(facing, folding)
          }
        }
        const slide = railShift(a)
        if (slide)
          model.position.addScaledVector(vec.copy(xAxis).applyQuaternion(model.quaternion), -slide * d)
        if (entry.detailed)
          for (const part of model.children) {
            if (part.userData.slide)
              part.position.z = -part.userData.slide * folding * (a.spec.frame === 2 ? 2.38 : 1.24)
          }
        // Throttle trails follow each physical nozzle, including split
        // vector bells, and shut off for the final glide into the port.
        flame.visible = a.phase !== 'dock' && slide === 0
        flame.position.copy(model.position)
        flame.quaternion.copy(model.quaternion)
        flame.scale.copy(model.scale)
        if (flame.visible)
          for (const [index, plume] of flame.children.entries()) {
            const r = model.userData.nozzles[index][3]
            plume.scale.set((4.65 + 0.3 * sin(t * 57 + index)) * (0.88 + 0.12 * r), r * 0.81, r * 0.81)
          }
        continue
      }
      if (entry.gun) {
        const { gun, axis, mount } = entry
        const rail = !a.escort && g.tech.coil
        const target = (rail && g.rail?.target) || g.target
        if (target) {
          const dir = lead(
            a,
            aim(target, rail && g.rail ? g.rail.part : g.part, t),
            rail ? 935 : g.tech.rounds ? 611 : 510,
          )
          axis.set(dir.x, dir.z, dir.y).normalize()
        } else axis.copy(xAxis).negate().applyQuaternion(model.quaternion)
        gun.quaternion.setFromUnitVectors(xAxis, axis)
        const recoil = rail ? g.recoil * 9.7 : g.combat ? max(0, a.gunTimer - 0.208) * 8.5 : 0
        gun.position
          .copy(mount)
          .applyQuaternion(model.quaternion)
          .add(model.position)
          .addScaledVector(axis, -recoil)
      }
      if (a.human && !missile && !drone) {
        if (entry.bellHull !== model) {
          entry.bellHull = model
          entry.bells = []
          for (const engine of model.children[0].children) {
            if (!engine.userData.bells) continue
            const lights = engine.children.filter((m) => m.isSprite || m.material?.isMeshBasicMaterial)
            for (const [x, y, z, r] of engine.userData.bells) {
              const plume = flame.clone()
              plume.position.set(x, y, z)
              engine.add(plume)
              entry.bells.push({ plume, r, lights })
            }
          }
        }
        if (entry.bells.length) {
          flame.visible = false
          const axial = a.main ?? a.ax * cos(a.angle) + a.ay * sin(a.angle)
          const power = a.disabled[2] ? 0 : clamp(axial / Math.max(1, a.stats.thrust), 0, 2.6)
          for (const { plume, r, lights } of entry.bells) {
            for (const light of lights) light.visible = power > 0.04
            plume.visible = power > 0.025
            if (plume.visible) {
              const width = r * (0.89 + 0.13 * power)
              plume.scale.set((8 + power * 31) * (0.94 + 0.06 * sin(t * 51 + r)), width, width)
            }
          }
          continue
        }
      }
      const power = missile
        ? 1.18
        : drone
          ? 0.75
          : clamp((a === g.ship ? a.main || 0 : drive) / (a.human ? 145 : 83), 0, 1.65)
      flame.visible = !a.disabled?.[2] && !a.captured && power > 0.024
      if (!flame.visible) continue
      const length = d * (0.049 + power * (missile ? 0.76 : 0.44)) * (0.94 + 0.055 * sin(t * 53))
      const width = d * (missile ? 0.148 : drone ? 0.101 : 0.044 + power * 0.018)
      flame.scale.set(length, width, width)
      const thrust =
        a === g.ship || missile || drone || drive < 2
          ? vec.copy(xAxis).applyQuaternion(model.quaternion)
          : vec.set(-a.ax, -a.az, -a.ay).normalize()
      const dot = thrust.dot(scratch.copy(xAxis).applyQuaternion(model.quaternion))
      flame.position.copy(model.position).addScaledVector(thrust, d * (dot > 0.72 ? 0.49 : 0.128))
      flame.quaternion.setFromUnitVectors(xAxis, thrust)
    }
  }
  draw(dt) {
    if (!dt && !this.dirty) return
    // Keep the HUD and aim at native resolution. On a slow device reduce
    // the background pixel count only after repeated expensive 3D frames.
    if (this.g.ship.stats.grid && dt && this.slow < 9) {
      const now = performance.now(),
        elapsed = now - this.lastFrame
      this.lastFrame = now
      if (elapsed > 53 && elapsed < 450) this.slow++
      else if (elapsed < 34) this.slow = max(0, this.slow - 1)
      if (this.slow >= 9) this.resize()
    }
    this.camera(dt)
    this.fly()
    this.sky.draw(this.gl, this.cam)
    this.gl.render(this.space, this.cam)
    this.dirty = false
  }
  dispose() {
    this.sceneCanvas.removeEventListener('webglcontextlost', this.loss)
    this.sceneCanvas.remove()
    this.sky?.dispose()
    this.tile?.dispose()
    const resources = new Set()
    const collect = (child) => {
      if (!child.isSprite && child.geometry) resources.add(child.geometry)
      if (child.material) {
        resources.add(child.material)
        if (child.material.map) resources.add(child.material.map)
      }
    }
    this.space.traverse(collect)
    this.sky?.scene.traverse(collect)
    for (const obj of this.models.values()) obj.traverse(collect)
    for (const item of resources) item.dispose()
    this.space.clear()
    this.gl.renderLists.dispose()
    this.drawn.clear()
    this.rescueCraft.clear()
    this.scraps.clear()
    this.models.clear()
  }
}
