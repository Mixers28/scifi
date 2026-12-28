// Shipyard effects use the same section pivots as Fire control. Only
// the view interpolates. The actual order has already been committed.
import { LiteCamera, drawObject, litePivot } from './lite.js'
import * as T from 'three'
import { lightBatch, hullModel } from './bodies.js'
import { disposeNode } from './forge3d.js'
const { min, max, sin, cos, PI } = Math
const V = (...v) => new T.Vector3(...v)
const smooth = (n) => {
  n = min(1, max(0, n))
  return n * n * (3 - 2 * n)
}
const axis = V(1, 0, 0)

export function tugModel() {
  // Narrow command pod, braced transverse spar, two outboard winches.
  // Gas exhaust stays outboard of the towed hull and the lines.
  const { box, panel, tube, finish } = lightBatch()
  const steel = 0x74879b,
    yellow = 0xff992a,
    black = 0x172238,
    white = 0xf4f1dd
  panel(-0.45, 0, 0, 3.9, 1.64, 2, 0.62, 0.87, white)
  panel(-1.4, 0.66, 0, 1.85, 0.98, 1.48, 0.6, 0.85, yellow)
  box(-2.16, 0.78, 0, 0.46, 0.33, 1.14, 0x283549, [0, 0, -0.3])
  box(-2.34, 0.82, 0, 0.075, 0.14, 0.85, 0x8dfaff, undefined, true)
  tube(1.4, 0, 0, 0.88, 0.67, 1.1, steel)
  box(0.28, 0, 0, 1.4, 0.57, 7.1, black)
  for (const s of [-1, 1]) {
    panel(-0.65, 0, s * 3.4, 4.2, 1.6, 1.52, 0.5, 0.9, yellow)
    box(0.05, 0, s * 3.4, 1.18, 1.66, 1.58, steel)
    box(-0.18, 0.79, s * 3.4, 0.44, 0.14, 1.68, white)
    for (let i = 0; i < 4; i++) box(-1.9 + i * 0.22, 0.64, s * 3.4, 0.12, 0.32, 0.99, black, [0, 0, 0.16])
    for (const y of [-0.43, 0.43]) {
      tube(1.74, y, s * 3.6, 0.47, 0.68, 1.06, black)
      tube(2.23, y, s * 3.6, 0.46, 0.54, 0.22, 0x8cffff, true)
      tube(2.7, y, s * 3.6, 0.43, 0.08, 0.85, 0x3688df, true)
    }
    box(1.05, 0, s * 2.17, 0.72, 0.72, 0.94, white)
    tube(1.56, 0, s * 2.17, 0.28, 0.34, 0.72, black)
    tube(1.91, 0, s * 2.17, 0.32, 0.29, 0.12, yellow, true)
    box(-0.2, 0.98, s * 3.4, 0.25, 0.19, 0.63, s > 0 ? 0x57ffb9 : 0xff4040, undefined, true)
    for (const y of [-0.5, 0.5]) {
      box(0.46, y, s * 1.88, 1.92, 0.19, 2.03, steel, [0, -0.34 * s, 0])
      for (let j = 0; j < 3; j++)
        box(-0.1 + j * 0.28, y + 0.11, s * 1.88, 0.16, 0.12, 1.98, yellow, [0, -0.34 * s, 0])
    }
  }
  const body = finish()
  body.name = 'Vega • recovery tug'
  return body
}

function beam(tint) {
  const cable = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 6), new T.MeshBasicMaterial({ color: tint }))
  cable.geometry.rotateZ(PI / 2)
  return cable
}
function span(mesh, from, to, r) {
  const d = to.clone().sub(from)
  mesh.position.copy(from).lerp(to, 0.5)
  mesh.scale.set(d.length(), r, r)
  mesh.quaternion.setFromUnitVectors(axis, d.normalize())
}
function sparks() {
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(new Float32Array(24 * 3), 3))
  const obj = new T.Points(
    geo,
    new T.PointsMaterial({
      size: 2.1,
      color: 0xb7fff4,
      sizeAttenuation: false,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  obj.frustumCulled = false
  return obj
}

export function rescueRig(stage) {
  const mini = new LiteCamera(null)
  const group = new T.Group(),
    tow = tugModel()
  const teams = [0, 1].map(() => ({
    bot: hullModel({ kind: 2 }),
    ray: beam(0x70ffe7),
    spray: sparks(),
    rope: beam(0xfed798),
  }))
  for (const t of teams) group.add(...Object.values(t))
  group.add(tow)
  group.visible = false
  const overlay = document.createElement('canvas')
  overlay.className = 'dcPins'
  overlay.setAttribute('aria-hidden', 'true')
  const ctx = overlay.getContext('2d')
  stage.append(overlay)
  let job = null,
    elapsed = 0,
    preview = true,
    pins = []
  const ease = () => smooth(elapsed * 4) * smooth((1 - elapsed) * 5)
  const towing = () => job?.mode === 'tow'
  function setup({ scene, model, xform }) {
    if (!model) return
    scene.add(group)
    for (const { q, part } of xform) {
      if (!q.lost) continue
      part.traverse((m) => {
        if (!m.material) return
        const before = m.material
        m.material = new T.MeshBasicMaterial({
          color: 0xff6959,
          wireframe: true,
          transparent: true,
          opacity: 0.16,
          depthWrite: true,
        })
        before.dispose()
      })
    }
  }
  function tint(q, i) {
    if (q.lost) return 0
    if (job?.work?.includes(q.i)) return 0x165849
    if (q.hp < q.max) return q.i === i ? 0x9f4608 : 0x6c2604
    return q.i === i ? 0x103546 : 0
  }

  function clear(w, h) {
    const ratio = Math.min(2, devicePixelRatio || 1)
    for (const [k, v] of [
      ['width', w],
      ['height', h],
    ])
      if (overlay[k] !== Math.round(v * ratio)) overlay[k] = Math.round(v * ratio)
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, w, h)
    pins = []
  }
  function pin(point, q, hot) {
    if (job || !q || (!q.lost && q.hp === q.max)) return
    const { x, y } = point
    if (q.lost && !preview) return
    pins.push({ q, x, y })
    const active = hot === q.i,
      c = q.lost ? '#ff7469' : '#ffc36e'
    ctx.beginPath()
    ctx.moveTo(x, y - 5)
    ctx.lineTo(x + 5, y)
    ctx.lineTo(x, y + 5)
    ctx.lineTo(x - 5, y)
    ctx.closePath()
    ctx.fillStyle = c
    ctx.fill()
    ctx.strokeStyle = '#09111e'
    ctx.lineWidth = 1.4
    ctx.stroke()
    if (!active) return
    const sign = x > stage.clientWidth - 68 || (x > 68 && x < stage.clientWidth * 0.46) ? -1 : 1
    const dy = y < 46 || (y > stage.clientHeight / 2 && y < stage.clientHeight - 46) ? 1 : -1
    const dx = min(28, stage.clientWidth * 0.069)
    const len = dx + 32
    ctx.strokeStyle = c
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(x + 8 * sign, y)
    ctx.lineTo(x + dx * sign, y + 32 * dy)
    ctx.lineTo(x + len * sign, y + 32 * dy)
    ctx.stroke()
    ctx.fillStyle = '#070e19ef'
    ctx.fillRect(x + sign * (len - 13) - 16, y + 32 * dy - 10, 32, 20)
    ctx.strokeRect(x + sign * (len - 13) - 16, y + 32 * dy - 10, 32, 20)
    ctx.fillStyle = c
    ctx.font = 'bold 12px Plex,monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(q.i + 1).padStart(2, '0'), x + sign * (len - 13), y + 32 * dy)
  }
  function draw({ xform, model, camera, mid, size, hot, split, w, h, eye }) {
    clear(w, h)
    const m = Math.max(size.x, size.y, size.z),
      t = elapsed,
      u = ease(),
      isTow = towing()
    group.visible = !!job
    const byID = new Map()
    const side = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 0)
    const up = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 1)
    if (isTow) {
      camera.position.addScaledVector(side, -0.32 * m * u)
      camera.updateMatrixWorld()
    }
    for (const unit of xform) {
      const { q, p, vec, part } = unit
      part.visible = !q.lost || (preview && !job)
      const base = p.clone().addScaledVector(vec, split ? 0.39 : 0)
      if (job?.newParts?.includes(q.i)) {
        // Align the module with its design pivot before engaging the clamp.
        const delay = (job.newParts.indexOf(q.i) / job.newParts.length) * 0.32
        const k = 1 - smooth((t - delay) / 0.6)
        const slide = vec
          .clone()
          .normalize()
          .multiplyScalar(m * 0.15 * k)
          .addScaledVector(up, m * 0.33 * k)
        base.add(slide)
        part.position.add(slide)
      }
      if (!byID.has(q.i)) byID.set(q.i, base)
    }
    if (!job) {
      const marked = xform.filter(({ q }) => q.lost || q.hp < q.max).map(({ q }) => q)
      const focus = marked.find((q) => q.i === hot)
      for (const q of [...new Set([...marked.filter((q) => q !== focus), focus])]) {
        if (!q) continue
        const p = byID.get(q.i).clone().project(camera)
        pin({ x: w * (0.5 + p.x * 0.5), y: h * (0.5 - p.y * 0.5) }, q, hot)
      }
      return
    }
    tow.visible = isTow
    const scale = m * 0.033
    if (isTow) {
      tow.position
        .copy(mid)
        .addScaledVector(side, -m * (0.84 + 0.12 * u))
        .addScaledVector(up, 0.07 * m)
      tow.scale.setScalar(scale * u)
      tow.rotation.set(0.04, 0.26, -0.06)
      tow.updateMatrixWorld()
    }
    const main = byID.get(0) || mid
    // Attach both lines to a surviving bow clamp, with no line passing
    // through other hull sections when the captain rotates the camera.
    const clamps = isTow ? xform.filter(({ q }) => !q.lost) : []
    const left = clamps.sort((a, b) => a.p.dot(side) - b.p.dot(side))[0]?.p ?? main
    for (const [i, { bot, ray, spray, rope }] of teams.entries()) {
      const sign = i ? 1 : -1
      rope.visible = isTow
      bot.visible = ray.visible = spray.visible = !isTow
      if (isTow) {
        const end = left
          .clone()
          .addScaledVector(up, -sign * 0.017 * m)
          .addScaledVector(side, -0.02 * m)
        const hook = tow.localToWorld(V(1.96, 0, sign * 2.17))
        span(rope, hook, hook.clone().lerp(end, smooth(t * 5) * smooth((1 - t) * 7)), m * 0.0017 * u)
        continue
      }
      const target = job.work?.[i % job.work.length] ?? hot
      const dest = (byID.get(target) || main).clone()
      const endpoint = dest
        .addScaledVector(eye, m * 0.044)
        .addScaledVector(side, m * 0.018 * sin(t * 17 + sign))
      const angle = (i ? PI : 0) + t * 2.64 - 0.83
      bot.position
        .copy(endpoint)
        .addScaledVector(side, cos(angle) * m * 0.17)
        .addScaledVector(up, sin(angle) * m * 0.16)
        .addScaledVector(eye, m * 0.13)
      const from = main
        .clone()
        .addScaledVector(up, sign * m * 0.52)
        .addScaledVector(side, -m * 0.31)
      bot.position.lerp(from, 1 - u)
      bot.scale.setScalar(((0.138 * m) / 24) * u)
      const d = bot.position.clone().sub(endpoint).normalize()
      bot.quaternion.setFromUnitVectors(axis, d)
      bot.rotateX(sign * 0.44 + sin(t * 4) * 0.45)
      ray.visible = spray.visible = u > 0.72
      const tip = bot.position.clone().addScaledVector(d, -m * 0.057)
      span(ray, tip, endpoint, m * 0.0016 * (1 + 0.44 * sin(t * 108)))
      const attr = spray.geometry.attributes.position
      for (let j = 0; j < attr.count; j++) {
        const life = (t * 7 + j * 0.618) % 1
        const k = m * 0.059 * life
        const pos = endpoint
          .clone()
          .addScaledVector(side, k * cos(j * 6.64))
          .addScaledVector(up, k * sin(j * 6.64))
          .addScaledVector(eye, m * 0.055 * life)
        attr.setXYZ(j, pos.x, pos.y, pos.z)
      }
      attr.needsUpdate = true
      spray.material.opacity = 0.55 + 0.35 * sin(312 * t)
    }
  }
  function lite({ rig, a, w, h, hot }) {
    clear(w, h)
    const p = (q) => litePivot(rig, a, q)
    for (const q of a.sections) if (q.i !== hot) pin(p(q), q, hot)
    pin(p(a.sections[hot]), a.sections[hot], hot)
    if (!job) return
    const t = elapsed,
      u = ease(),
      isTow = towing()
    for (let i = 0; i < (isTow ? 1 : 2); i++) {
      const target = isTow
        ? a.sections
            .filter((q) => !q.lost)
            .map(p)
            .sort((x, y) => x.x - y.x)[0] || p(a.sections[0])
        : p(a.sections[job.work?.[i % job.work.length] ?? hot])
      const angle = t * 3 + i * PI
      const x = isTow ? w * 0.09 : target.x + cos(angle) * min(w, h) * 0.225
      const y = isTow ? h * 0.46 : target.y + sin(angle) * min(w, h) * 0.185
      ctx.save()
      ctx.strokeStyle = isTow ? '#ffbc62' : '#66ffdb'
      ctx.globalAlpha = u
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(target.x, target.y)
      ctx.stroke()
      ctx.translate(x, y)
      if (!isTow) ctx.rotate(angle)
      const origin = { x: 0, y: 0, z: 0 }
      mini.camera(-0.4, 0.85, 250, min(145, w * 0.31), origin, 0, 0)
      drawObject(
        ctx,
        mini,
        isTow ? 'rescue' : 'patchDrone',
        origin,
        isTow ? 1.62 : 1.05,
        PI,
        0.08 * sin(t * 9),
      )
      ctx.restore()
    }
  }
  return {
    setup,
    tint,
    draw,
    lite,
    expand: () => 1.06 + (towing() ? 0.58 : job ? 0.21 : 0) * ease(),
    gaps: () => preview,
    set(r, fraction = 0) {
      job = r
      elapsed = fraction
    },
    toggle() {
      return (preview = !preview)
    },
    nearest(x, y) {
      return [...pins].reverse().find((p) => Math.hypot(p.x - x, p.y - y) < 12)?.q
    },
    dispose() {
      disposeNode(group)
      overlay.remove()
    },
  }
}
