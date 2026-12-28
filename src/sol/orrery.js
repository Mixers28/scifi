// A second view on the same campaign. Neither camera controls nor preview
// positions advance the game. Project the markers, guides and ship through
// the same orthographic view as the lit world geometry.
import * as T from 'three'
import { portrait } from './blueprint.js'
import { q } from '../intro.js'
import { sites, byId, body } from './atlas.js'
import { route, raid } from './campaign.js'
import { orbitRadius, localOrbits, position, size, arc } from './ephemeris.js'
import { picture, random, art } from './media.js'
import { planet, texture } from './orbitSky.js'
import { stone, relay } from './bodies.js'
import { clamp } from './flight.js'
const { min, max, abs, cos, sin, PI, hypot } = Math
const TAU = PI * 2
const primary = [
  'mercury',
  'venus',
  'earth',
  'mars',
  'jupiter',
  'saturn',
  'uranus',
  'neptune',
  'pluto',
  'ceres',
]
const sunCenter = { x: 0, y: 0, z: 0 }

function globeModels(canvas, request, fail) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' })
  if (!gl) return null
  const renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true })
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 12000)
  const textures = {},
    models = {}
  const tex = (name) => (textures[name] ||= texture(name, request))
  const light = new T.DirectionalLight(0xfffcf8, 3.8)
  light.position.set(-180, 130, 0)
  scene.add(light, new T.HemisphereLight(0xe6eaff, 0x596887, 1.3))
  const shape = (id) => {
    if (body(id) === 'station') {
      const globe = relay()
      scene.add(globe)
      return { globe, radius: 36 }
    }
    if (['bennu', 'vesta', 'psyche', 'phobos'].includes(id)) {
      const geo = stone(+body(id).slice(-1), 5)
      const model = new T.Mesh(geo, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.93 }))
      scene.add(model)
      return { globe: model, radius: 1 }
    }
    return planet(scene, { site: byId[id] }, tex, true)
  }
  const tilts = { earth: -0.409, mars: 0.44, saturn: -0.466, uranus: -1.71, jupiter: 0.054, neptune: 0.5 }
  canvas.addEventListener('webglcontextlost', fail)
  function draw(points, day, yaw, pitch, center, k, w, h, cy, dpr) {
    const width = Math.floor(w * dpr),
      height = Math.floor(h * dpr)
    if (width !== canvas.width || height !== canvas.height) renderer.setSize(width, height, false)
    const offset = new T.Vector3(sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch))
    camera.position.copy(offset).multiplyScalar(7500).add(center)
    camera.lookAt(center.x, center.y, center.z)
    camera.top = cy / k
    camera.bottom = -(h - cy) / k
    camera.left = -w / (2 * k)
    camera.right = w / (2 * k)
    camera.updateProjectionMatrix()
    for (const entry of Object.values(models)) entry.globe.visible = false
    for (const p of points) {
      if (!p.visible) continue
      const { id, loc } = p
      const { globe, sun, radius } = (models[id] ||= shape(id))
      globe.visible = true
      globe.position.set(loc.x, loc.y, loc.z)
      globe.scale.setScalar(p.r / (radius * k))
      globe.rotation.set(
        id === 'saturn' ? 0.173 : 0.11,
        day * 0.047 + (orbitRadius[id] || 0) * 0.019,
        tilts[id] || -0.18,
        'ZXY',
      )
      if (sun) {
        sun.set(-loc.x, 0, -loc.z).normalize()
        // The navigation overlay adds a soft fill from above the disk.
        sun.y += 0.46
        sun.addScaledVector(offset, 0.36).normalize()
      }
    }
    renderer.render(scene, camera)
  }
  return { draw }
}

function orrery(host, pick) {
  const layers = ['disk', 'globes', 'labels'].map((id) => {
    const canvas = document.createElement('canvas')
    canvas.id = 'orbit-' + id
    host.append(canvas)
    return canvas
  })
  const [base, model, top] = layers
  const c = base.getContext('2d'),
    hud = top.getContext('2d')
  const rand = random(73257)
  const belt = Array.from({ length: 2100 }, () => {
    const r = 157 + (rand() + rand() - 0.97) * 19
    const a = rand() * TAU
    return { x: r * cos(a), y: (rand() - 0.5) * 8, z: r * sin(a), grain: 0.34 + rand() ** 3 * 1.35 }
  })
  let s,
    current,
    travel = null,
    fraction = 0,
    w,
    h,
    cy,
    inner,
    upper,
    lower,
    dpr,
    solar
  let zoom = 1,
    pitchOffset = 0,
    turn = 0.115,
    tilt = 0.32,
    pending = false,
    fast = false
  let hits = []
  const redraw = () => {
    if (!pending) {
      pending = true
      requestAnimationFrame(() => {
        pending = false
        draw()
      })
    }
  }
  function lowerDetail() {
    model.hidden = true
    solar = null
    redraw()
  }
  try {
    solar = globeModels(model, redraw, lowerDetail)
  } catch {
    lowerDetail()
  }
  function resize() {
    if (host.hidden || !host.offsetWidth) return
    w = host.clientWidth
    h = host.clientHeight
    dpr = min(window.devicePixelRatio || 1, 2)
    for (const el of [base, top]) {
      el.width = w * dpr
      el.height = h * dpr
    }
    upper = q('chartBar').getBoundingClientRect().bottom + 4
    lower = q('commandDeck').getBoundingClientRect().top - 1
    inner = max(94, lower - upper)
    cy = (lower + upper) / 2
    tilt = Math.asin(clamp(((inner - 32) / w) * 1.1, 0.19, 0.91))
    redraw()
  }
  function paintImage(g, name, x, y, width) {
    const img = picture(name)
    if (!img.naturalWidth) return
    const height = (width * img.naturalHeight) / img.naturalWidth
    g.drawImage(img, x - width * 0.5, y - height * 0.5, width, height)
  }
  let rot, sy, py, cp, k, cx, center
  function project(loc) {
    const x = loc.x - center.x,
      z = loc.z - center.z,
      y = loc.y - center.y
    const v = z * rot + x * sy
    return { x: cx + (x * rot - z * sy) * k, y: cy + (v * py - y * cp) * k, depth: v * cp + y * py }
  }
  function draw() {
    if (host.hidden || !w || !s || !host.offsetWidth) return
    const today = s.day - (travel ? travel.days * (1 - fraction) : 0)
    const start = travel?.from || s.here
    const dest = travel?.to || current
    const nav = route(s, dest)
    const startDay = travel ? s.day - travel.days : s.day
    const finishDay = travel ? s.day : s.day + (fast ? nav.quick : nav.days)
    const curve = arc(start, dest, startDay, finishDay)
    const heading = position(dest, today)
    const blend = clamp((zoom - 1) / 1.35, 0, 1)
    center = travel ? curve(fraction) : heading
    center = { x: center.x * blend, y: center.y * blend, z: center.z * blend }
    cx = w / 2
    rot = cos(turn)
    sy = sin(turn)
    const pitch = clamp(tilt + blend * max(0, 0.64 - tilt) + pitchOffset, 0.107, 1.52)
    py = sin(pitch)
    cp = cos(pitch)
    const fit = min(
      max(190, w - min(92, w * 0.123)) / 647,
      max(110, inner - 22) / (647 * sin(clamp(tilt + pitchOffset, 0.107, 1.52))),
    )
    k = fit * zoom
    for (const g of [c, hud]) {
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, w, h)
    }
    const sun = project(sunCenter)
    const path = (p, r, color, lw = 1) => {
      c.beginPath()
      c.ellipse(p.x, p.y, r * k, r * k * py, 0, 0, TAU)
      c.lineWidth = lw
      c.strokeStyle = color
      c.stroke()
    }
    const focusId = localOrbits[dest] ? byId[dest].group : dest
    for (const id of Object.keys(orbitRadius)) {
      const focus = focusId === id
      const color = focus
        ? '#ff9b547d'
        : id === start
          ? '#63c5ef96'
          : primary.includes(id)
            ? '#9ac4ff49'
            : '#7ba1c52e'
      path(sun, orbitRadius[id], color, focus ? 1.5 : 1)
    }
    c.fillStyle = '#becee678'
    for (const b of belt) {
      const u = project(b)
      if (u.x < 0 || u.x > w || u.y < 0 || u.y > h) continue
      const width = clamp(k * 0.8, 0.62, 2.1) * b.grain
      c.fillRect(u.x, u.y, width, width)
    }
    const glow = max(11, 17.4 * k)
    const glowMap = c.createRadialGradient(sun.x, sun.y, 0.3 * glow, sun.x, sun.y, glow * 4.8)
    glowMap.addColorStop(0, '#ff9941b9')
    glowMap.addColorStop(0.31, '#ff702944')
    glowMap.addColorStop(1, '#ff7b0900')
    c.fillStyle = glowMap
    c.fillRect(0, 0, w, h)
    paintImage(c, 'world_sun', sun.x, sun.y, glow * 2.9)
    const points = []
    for (const site of sites) {
      const id = site.id,
        local = localOrbits[id],
        isActor = id === dest || id === start
      if (local && !isActor && zoom < 1.6) continue
      const loc = position(id, today)
      const p = project(loc),
        r = max(isActor ? 5 : 3, k * size[id])
      const margin = r * (id === 'saturn' ? 2.5 : 1) + 24
      const visible =
        p.x > -margin && p.x < w + margin && p.y > upper - margin - 30 && p.y < lower + margin + 20
      if (local && visible)
        path(project(position(site.group, today)), local[0], id === dest ? '#f68d4496' : '#9aa3b545')
      points.push({
        ...p,
        r,
        id,
        loc,
        visible,
        priority: id === dest ? 5 : id === start ? 4 : raid(s, id) ? 3 : primary.includes(id) ? 2 : 1,
      })
    }
    if (start !== dest) {
      c.beginPath()
      for (let i = 0; i < 50; i++) {
        const p = project(curve(i / 49))
        if (!i) c.moveTo(p.x, p.y)
        else c.lineTo(p.x, p.y)
      }
      c.lineWidth = 1.55
      c.strokeStyle = '#ffae75d0'
      c.setLineDash([6, 6])
      c.stroke()
      c.setLineDash([])
      const end = project(curve(1))
      c.beginPath()
      c.arc(end.x, end.y, 4.4, 0, TAU)
      c.strokeStyle = '#ffa057'
      c.stroke()
    }
    if (solar) solar.draw(points, today, turn, pitch, center, k, w, h, cy, min(dpr, 1.6))
    const sorted = points.filter((p) => p.visible).sort((a, b) => a.depth - b.depth)
    for (const p of sorted)
      if (!solar)
        paintImage(hud, art(p.id), p.x, p.y, p.r * (p.id === 'saturn' ? 4.75 : p.id === 'l1' ? 3.57 : 2.26))
    labels(sorted, dest, start, sun, glow)
    if (travel) {
      const p = project(curve(fraction))
      const q = project(curve(fraction + 0.001))
      hud.save()
      hud.translate(p.x, p.y)
      hud.rotate(Math.atan2(q.y - p.y, q.x - p.x) + PI)
      paintImage(hud, portrait(s, s.hull, 'unit'), 0, 0, clamp(w * 0.051, 38, 86))
      hud.restore()
    }
  }

  function labels(points, dest, start, sun, glow) {
    const c = hud
    const font = clamp(w * 0.0098, 10, 19)
    c.font = '650 ' + font + 'px Oxanium,sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.lineJoin = 'round'
    const box = (x, y, w, h) => ({ left: x - w, top: y - h, right: x + w, bottom: y + h })
    const blocks = points.map((p) => box(p.x, p.y, p.r + 3, p.r + 3))
    blocks.push(box(sun.x, sun.y, glow + 3, glow + 3))
    const available = (b) =>
      !blocks.some((p) => b.left < p.right && b.top < p.bottom && b.right > p.left && b.bottom > p.top)
    hits = []
    for (const p of points.sort((a, b) => b.priority - a.priority)) {
      const { x, y, id, r } = p
      if (y < upper - 2 || y > lower || x < 0 || x > w) continue
      const record = { id, x, y, r }
      hits.push(record)
      const focus = id === dest,
        here = id === start
      const color = focus ? '#ff9b4b' : here ? '#90dfff' : raid(s, id) ? '#ff655e' : '#d7e5f6'
      const radius = r + 5
      if (focus || here || raid(s, id)) {
        c.strokeStyle = color
        c.lineWidth = 1.5
        c.beginPath()
        c.arc(x, y, radius, 0, TAU)
        c.stroke()
        if (focus) {
          c.lineWidth = 2.3
          for (let i = 0; i < 4; i++) {
            c.beginPath()
            c.arc(x, y, radius + 4, (i * PI) / 2 - 0.16, (i * PI) / 2 + 0.16)
            c.stroke()
          }
        }
      }
      if (!focus && !here && p.priority === 1 && zoom < 1.6) continue
      const name = byId[id].name.toUpperCase()
      const a = c.measureText(name).width * 0.5 + 4
      const b = font * 0.5 + 3
      const gap = r + (focus ? 14 : here ? 10 : 4)
      let best
      for (const [u, v] of [
        [0, gap + b],
        [0, -gap - b],
        [a + gap, 0],
        [-a - gap, 0],
        [a + gap * 0.78, gap * 0.78],
        [-a - gap * 0.78, -gap * 0.78],
        [0, gap + b * 3.3],
        [0, -gap - b * 3.3],
      ]) {
        const B = box(x + u, y + v, a, b)
        if (B.left < 2 || B.right > w - 2 || B.top < upper + 2 || B.bottom > lower - 1) continue
        if (available(B)) {
          best = { u, v, B }
          break
        }
      }
      if (!best && !focus && !here) continue
      const u = best?.u ?? clamp(x, a + 3, w - a - 3) - x
      const v = best?.v ?? clamp(y + gap + b, upper + b + 4, lower - b - 3) - y
      record.rect = best?.B || box(x + u, y + v, a, b)
      blocks.push(record.rect)
      if (abs(v) > gap + b + 1) {
        c.beginPath()
        c.moveTo(x, y + Math.sign(v) * radius)
        c.lineTo(x + u, y + v)
        c.strokeStyle = '#7fa0bd99'
        c.lineWidth = 1
        c.stroke()
      }
      c.strokeStyle = '#020710ea'
      c.lineWidth = 4
      c.fillStyle = color
      c.strokeText(name, x + u, y + v)
      c.fillText(name, x + u, y + v)
    }
  }
  function select(state, id, centered = false, quick = false) {
    s = state
    current = id
    fast = quick
    if (centered) zoom = max(zoom, 2.4)
    if (!w) resize()
    redraw()
  }
  const fingers = new Map()
  // The target bracket can shift a label by a few pixels. A rapid
  // second tap on the same label should still center the selected body.
  let previousTap
  const span = () => {
    const [a, b] = fingers.values()
    return hypot(b.x - a.x, b.y - a.y)
  }
  function dolly(ratio) {
    zoom = clamp(zoom * ratio, 0.7, 14)
    redraw()
  }
  host.addEventListener(
    'wheel',
    (e) => {
      if (travel) return
      e.preventDefault()
      dolly(Math.exp(-clamp(e.deltaY, -150, 150) * 0.002))
    },
    { passive: false },
  )
  host.onpointerdown = (e) => {
    if (e.button || travel) return
    host.setPointerCapture(e.pointerId)
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, moved: false })
    if (fingers.size > 1) for (const p of fingers.values()) p.moved = true
  }
  host.onpointermove = (e) => {
    const f = fingers.get(e.pointerId)
    if (!f || travel) return
    const dx = e.clientX - f.x,
      dy = e.clientY - f.y
    if (!f.moved && hypot(dx, dy) < 5) return
    const multi = fingers.size === 2
    const d = multi ? span() : 0
    f.x = e.clientX
    f.y = e.clientY
    f.moved = true
    if (multi && d > 5) dolly(span() / d)
    else {
      turn += dx * 0.0058
      const auto = tilt + clamp((zoom - 1) / 1.35, 0, 1) * max(0, 0.64 - tilt)
      pitchOffset = clamp(pitchOffset + dy * 0.004, 0.107 - auto, 1.52 - auto)
      redraw()
    }
  }
  host.onpointerup = (e) => {
    const f = fingers.get(e.pointerId)
    fingers.delete(e.pointerId)
    if (!f || f.moved || travel) return
    const rect = host.getBoundingClientRect()
    const x = e.clientX - rect.x,
      y = e.clientY - rect.y
    const distance = (p) => hypot(p.x - x, p.y - y)
    const repeated =
      previousTap?.id === current && e.timeStamp - previousTap.time < 700 && distance(previousTap) < 14
    const hit =
      hits.find(({ rect: r }) => r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) ||
      hits.filter((p) => distance(p) <= max(16, p.r + 3)).sort((a, b) => distance(a) - distance(b))[0] ||
      (repeated ? previousTap : null)
    previousTap = null
    if (hit) {
      if (hit.id === current) zoom = zoom > 3 ? 1 : 4.7
      else previousTap = { id: hit.id, time: e.timeStamp, x, y }
      pick(hit.id)
    }
  }
  host.onpointercancel = host.onlostpointercapture = (e) => fingers.delete(e.pointerId)
  function reset() {
    previousTap = null
    zoom = 1
    pitchOffset = 0
    turn = 0.115
    resize()
  }
  new ResizeObserver(resize).observe(host)
  for (const name of new Set(['world_sun', ...sites.map((n) => art(n.id))])) {
    const img = picture(name)
    if (!img.complete) img.addEventListener('load', redraw, { once: true })
  }
  return {
    select,
    resize,
    reset,
    zoom: (dir) => dolly(dir > 0 ? 1.54 : 1 / 1.54),
    crossing(info, t) {
      travel = info
      fraction = t
      draw()
    },
    landed() {
      travel = null
      redraw()
    },
  }
}

export function mapLayers(normal, pick) {
  const flat = q('chart'),
    host = q('orrery'),
    toggle = q('orbitToggle')
  let active = normal,
    model,
    state,
    selected,
    quick
  let enabled = false
  const select = (s, id, center = false, fast = false) => {
    state = s
    selected = id
    quick = fast
    active.select(s, id, center, fast)
  }
  function change() {
    enabled = !enabled
    flat.hidden = enabled
    host.hidden = !enabled
    if (enabled && !model) model = orrery(host, pick)
    toggle.setAttribute('aria-pressed', String(enabled))
    toggle.title = enabled ? 'Return to flat chart [O]' : 'Show 3D orbits [O]'
    toggle.setAttribute('aria-label', toggle.title)
    toggle.querySelector('span').textContent = enabled ? '2D' : '3D'
    active = enabled ? model : normal
    select(state, selected, false, quick)
    active.resize()
    return enabled
  }
  return {
    select,
    change,
    reduced: normal.reduced,
    reset: () => active.reset(),
    zoom: (n) => active.zoom(n),
    resize: () => active.resize(),
    crossing: (info, t) => active.crossing(info, t),
    landed: () => active.landed(),
  }
}
