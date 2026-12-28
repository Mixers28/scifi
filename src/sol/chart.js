import { portrait } from './blueprint.js'
import { sites, byId, body } from './atlas.js'
import { gate, hostile, raid, availableSalvage, clear } from './campaign.js'
import { icon } from '../icons.js'
import { q } from '../intro.js'

const { min, max, hypot, sin, cos, PI } = Math
export const clamp = (a, b, c) => max(b, min(c, a))
import { art, fillArt, picture, images, random } from './media.js'
export { art, fillArt, picture, random }
// x / y in the chart window, visual radius relative to chart width,
// then the magnification needed to reveal secondary bodies.
const layout = {
  mercury: [0.122, 0.38, 0.015],
  venus: [0.191, 0.685, 0.025],
  earth: [0.31, 0.418, 0.041],
  luna: [0.375, 0.178, 0.0117],
  l1: [0.257, 0.203, 0.013, 1.52],
  bennu: [0.301, 0.859, 0.009, 1.23],
  mars: [0.417, 0.705, 0.0225],
  phobos: [0.449, 0.514, 0.009, 1.48],
  ceres: [0.501, 0.306, 0.013],
  vesta: [0.501, 0.595, 0.011, 1.32],
  psyche: [0.471, 0.846, 0.012, 1.26],
  jupiter: [0.609, 0.36, 0.056],
  europa: [0.563, 0.8, 0.011, 1.28],
  io: [0.682, 0.24, 0.011, 1.67],
  saturn: [0.737, 0.69, 0.038],
  titan: [0.765, 0.364, 0.014, 1.6],
  uranus: [0.817, 0.202, 0.026],
  miranda: [0.856, 0.447, 0.009, 1.63],
  neptune: [0.921, 0.506, 0.029],
  triton: [0.941, 0.219, 0.009, 1.6],
  pluto: [0.939, 0.861, 0.01, 1.23],
}
const bigBodies = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']
export const markerStatus = (s, id) => {
  if (raid(s, id)) return ['enemy', 'Raid', 'danger']
  if (gate(s, id)) return ['lock', 'Locked', 'muted']
  if (hostile(s, id)) return ['enemy', 'Hostile', 'danger']
  if (availableSalvage(s, id)) return ['salvage', 'Salvage', 'violet']
  if (s.bases.includes(id)) return ['base', 'Outpost', 'good']
  if (byId[id].ore) return ['mine', 'Mining', 'gold']
  if (clear(s, id)) return ['check', 'Secured', 'good']
  return ['orbit', 'Orbit', '']
}
export const chartView = `<div id="chart" role="region" aria-label="Solar system chart. Drag to pan, scroll to zoom, or use Destinations.">
  <canvas id="orbits"></canvas><div id="bodies"></div><canvas id="transfer"></canvas>
</div>`

export function chart(onPick) {
  const root = q('chart'),
    canvas = q('orbits'),
    fx = q('transfer')
  const reduced = matchMedia('(prefers-reduced-motion:reduce)')
  const markers = {}
  const rng = random(5372)
  const belt = Array.from({ length: 2350 }, (_, i) => ({
    t: (rng() - 0.5) * 2.65,
    d: (rng() + rng() + rng() - 1.5) * 0.043,
    r: 0.38 + Math.pow(rng(), 5) * (i % 9 ? 2.1 : 5.7),
    a: 0.16 + rng() * 0.73,
    turn: rng() * PI * 2,
    rock: 'world_rock' + (i % 4),
  }))
  const pebbles = Array.from({ length: 4 }, (_, i) => picture('world_rock' + i))
  let w,
    h,
    top,
    bottom,
    W,
    H,
    pixel,
    base,
    srcY,
    panX = 0,
    panY = 0,
    scale = 1,
    dirty = false,
    slim = false
  let state,
    current,
    travel = null,
    transit = null
  const pointers = new Map()
  let dragging = false,
    origin,
    prev
  const xy = (id) => {
    const a = layout[id]
    const x = (a[0] - 0.31) * W * scale + base + panX
    const y = (a[1] - 0.5) * H * scale + srcY + panY
    return { x, y, r: max(7, a[2] * min(W, H * 4.04) * scale) }
  }
  const limits = () => {
    panX = clamp(panX, w * 0.53 - base - W * 0.629 * scale, w * 0.47 - base + W * 0.188 * scale)
    if (W * scale < w * 1.03) panX = (w - W * scale) / 2 + 0.31 * W * scale - base
    panY = clamp(panY, -H * 0.36 * scale, H * 0.36 * scale)
  }
  function resize() {
    if (!state || !root.offsetWidth) return
    const oldW = W,
      oldH = H
    w = root.clientWidth
    h = root.clientHeight
    pixel = Math.min(2, window.devicePixelRatio || 1)
    for (const c of [canvas, fx]) {
      c.width = w * pixel
      c.height = h * pixel
    }
    top = q('chartBar').getBoundingClientRect().bottom + 4
    bottom = q('commandDeck').getBoundingClientRect().top - 2
    H = max(95, bottom - top)
    srcY = (bottom + top) / 2
    slim = w < 675 && h > w
    W = slim ? max(w, min(925, w * 1.94)) : w
    base = w < W - 5 ? w * (slim ? 0.489 : 0.35) : 0.31 * w
    if (oldW && oldH) {
      panX *= W / oldW
      panY *= H / oldH
    }
    limits()
    if (!travel && current) reveal(current, false)
    redraw()
  }
  function orbit(c, cx, cy, rx, ry, line, width = 1) {
    c.strokeStyle = line
    c.lineWidth = width
    c.beginPath()
    c.ellipse(cx, cy, rx, ry, 0, 0, 2 * PI)
    c.stroke()
  }
  function radial(c, x, y, r, colors) {
    const g = c.createRadialGradient(x, y, 0, x, y, r)
    for (const [p, col] of colors) g.addColorStop(p, col)
    c.fillStyle = g
    c.fillRect(x - r, y - r, 2 * r, 2 * r)
  }
  function renderChart() {
    const c = canvas.getContext('2d')
    c.setTransform(pixel, 0, 0, pixel, 0, 0)
    c.clearRect(0, 0, w, h)
    const sunX = base + panX - 0.349 * W * scale
    const sunY = srcY + panY + 0.055 * H * scale
    const r = min(W * 0.115, H * 0.455) * scale
    if (sunX + r * 4 > 0) {
      radial(c, sunX, sunY, r * 3.86, [
        [0, '#ffec82'],
        [0.249, '#ff8b29ec'],
        [0.3, '#ec581ead'],
        [0.46, '#ff6a1548'],
        [0.73, '#ff853811'],
        [1, '#ff813000'],
      ])
    }
    const ratio = clamp((H / W) * 1.95, 0.49, 0.79)
    const radius = ({ x, y }) => hypot(x - sunX, (y - sunY) / ratio)
    for (const id of bigBodies) {
      const a = radius(xy(id)),
        chosen = id === current
      orbit(c, sunX, sunY, a, a * ratio, chosen ? '#ffb16985' : '#99b3ce49', chosen ? 1.26 : 1)
      if (chosen) {
        c.setLineDash([2, 10])
        orbit(c, sunX, sunY, a + 3, a * ratio + 3, '#ffb16b50', 1.8)
        c.setLineDash([])
      }
    }
    const a = radius(xy('ceres'))
    for (const p of belt) {
      const b = a + W * p.d * scale
      const x = sunX + b * cos(p.t),
        y = sunY + b * ratio * sin(p.t)
      if (x < -15 || x > w + 15 || y < 0 || y > h) continue
      const r = p.r * clamp(W / 1160, 0.74, 2) * scale
      c.globalAlpha = p.a
      if (r < 1.6 || !images[p.rock].naturalWidth) {
        c.fillStyle = '#b8c2ce'
        c.fillRect(x, y, r, r * 0.75)
      } else {
        c.save()
        c.translate(x, y)
        c.rotate(p.turn * 0.24 - 0.63)
        c.drawImage(images[p.rock], -r, -r, r * 2, r * 2)
        c.restore()
      }
    }
    c.globalAlpha = 1
    if (sunX + r * 1.6 > 0 && picture('world_sun').naturalWidth) {
      const d = r * 3.091
      c.drawImage(images.world_sun, sunX - d / 2, sunY - d / 2, d, d)
      c.globalCompositeOperation = 'lighter'
      radial(c, sunX, sunY, r * 1.98, [
        [0, '#ffe284b0'],
        [0.48, '#ff8f4363'],
        [1, '#e3470000'],
      ])
      c.globalCompositeOperation = 'source-over'
    }
    const m = xy('earth'),
      l = xy('luna')
    c.setLineDash([2, 5])
    const moonRadius = hypot(l.x - m.x, l.y - m.y)
    orbit(c, m.x, m.y, moonRadius, moonRadius, '#90b4d04d', 1)
    c.setLineDash([])
    const start = travel?.from || state.here
    const end = travel?.to || current
    transit = null
    if (start !== end) {
      const A = xy(start),
        B = xy(end),
        locked = !!gate(state, end)
      const dx = B.x - A.x,
        dy = B.y - A.y,
        dist = hypot(dx, dy)
      const bend = clamp(dist * 0.235, 28, H * 0.32)
      const C = {
        x: (A.x + B.x) / 2 + (dy / dist) * bend,
        y: (A.y + B.y) / 2 - (Math.abs(dx) / dist) * bend,
      }
      if (C.y < top) C.y += bend * 2
      transit = { A, B, C }
      c.beginPath()
      c.moveTo(A.x, A.y)
      c.quadraticCurveTo(C.x, C.y, B.x, B.y)
      c.strokeStyle = '#010811c9'
      c.lineWidth = 4
      c.stroke()
      c.strokeStyle = locked ? '#8f9daa99' : '#ffb66c'
      c.setLineDash(locked ? [3, 8] : [7, 6])
      c.lineWidth = 1.65
      c.stroke()
      c.setLineDash([])
    }
    for (const n of sites) {
      const id = n.id,
        el = markers[id],
        { x, y, r } = xy(id)
      const selected = id === current,
        here = id === state.here
      const dismiss = x < -r - 68 || x > w + r + 68 || y < top - r - 31 || y > bottom + r + 28
      el.hidden =
        dismiss ||
        (!selected && !here && id !== travel?.from && (layout[id][3] || 0) > scale && !raid(state, id))
      if (el.hidden) continue
      el.style.cssText = `--d:${2 * r}px;left:${x}px;top:${y}px;--gap:${Math.round(clamp(8 + (2 * r) / 14, 9, 24))}px`
      el.classList.toggle('dimLabel', (y < top + 2 || y + r > bottom - 14) && !selected && !here)
      el.classList.toggle('compact', scale < 0.76 && !selected && !here)
    }
    if (!travel) fx.getContext('2d').clearRect(0, 0, fx.width, fx.height)
  }
  function redraw() {
    if (!dirty)
      requestAnimationFrame(() => {
        dirty = false
        if (state && root.offsetWidth) renderChart()
      })
    dirty = true
  }
  function reveal(id, center = true) {
    if (!W) return
    const { x, y, r } = xy(id)
    let targetY = srcY
    if (!center) {
      if (x - r > 32 && x + r < w - 32 && y - r > top - 14 && y + r < bottom - 19) return
      targetY = clamp(y, top + r + 25, bottom - r - 53)
    }
    panX += center || x - r < 32 || x + r > w - 32 ? w / 2 - x : 0
    panY += targetY - y
    limits()
    redraw()
  }
  function zoom(next, x = w / 2, y = srcY) {
    const z = clamp(next, min(1, w / W), 3.1)
    // Keep the vertical spacing of the inner system at phone overview scale.
    panX = ((panX + base - x) * z) / scale + x - base
    panY = ((panY + srcY - y) * z) / scale + y - srcY
    scale = z
    limits()
    redraw()
  }
  function reset() {
    panX = 0
    panY = 0
    scale = 1
    reveal(current, false)
    redraw()
  }
  function select(s, id, center = false) {
    state = s
    current = id
    for (const n of sites) {
      const el = markers[n.id]
      const isPrimary = bigBodies.includes(n.id)
      const [symbol, status, color] = markerStatus(s, n.id)
      const isCurrent = n.id === id
      const here = n.id === s.here
      el.className =
        'bodyMark' +
        (isPrimary ? ' primaryBody' : '') +
        (isCurrent ? ' selected' : '') +
        (here ? ' here' : '') +
        (n.id === 'saturn' ? ' ringed' : '')
      el.setAttribute('aria-pressed', String(isCurrent))
      el.setAttribute('aria-label', n.name + ' · ' + status + (here ? ' · Fleet location' : ''))
      const tag =
        (['lock', 'mine'].includes(symbol) && (!isCurrent || !isPrimary)) || symbol === 'orbit'
          ? ''
          : icon(symbol, 15)
      el.querySelector('.markLabel').innerHTML = `<span class="${color}">${tag}</span>${n.name}`
    }
    if (!W) resize()
    if (center) reveal(id)
    else reveal(id, false)
    redraw()
  }
  function crossing(info, t) {
    if (!travel) {
      travel = info
      root.classList.add('inTransit')
      // Always show both ends of a plotted course.
      const ax = layout[info.from],
        bx = layout[info.to]
      scale = min(scale, (w * 0.78) / max(1, abs(ax[0] - bx[0]) * W), 0.75 / max(0.001, abs(ax[1] - bx[1])))
      panX = w / 2 - base - ((ax[0] + bx[0]) / 2 - 0.31) * W * scale
      panY = -((ax[1] + bx[1]) / 2 - 0.5) * H * scale
      limits()
      renderChart()
    }
    const c = fx.getContext('2d')
    c.setTransform(pixel, 0, 0, pixel, 0, 0)
    c.clearRect(0, 0, w, h)
    if (!transit) return
    const { A, B, C } = transit
    const path = (key, u) => (1 - u) * (1 - u) * A[key] + 2 * (1 - u) * u * C[key] + u * u * B[key]
    const x = path('x', t),
      y = path('y', t)
    c.beginPath()
    c.moveTo(A.x, A.y)
    c.quadraticCurveTo((1 - t) * A.x + t * C.x, (1 - t) * A.y + t * C.y, x, y)
    c.strokeStyle = '#ff9f4f'
    c.lineWidth = 2
    c.stroke()
    c.save()
    c.translate(x, y)
    c.rotate(Math.atan2(path('y', t + 0.001) - y, path('x', t + 0.001) - x))
    const r = clamp(w * 0.051, 36, 86)
    const g = c.createLinearGradient(-r * 1.4, 0, -r * 0.26, 0)
    g.addColorStop(0, '#37bdff00')
    g.addColorStop(0.85, '#42ceffb7')
    g.addColorStop(1, '#fbffff')
    c.fillStyle = g
    c.fillRect(-r * 1.42, -r * 0.055, r * 1.15, r * 0.11)
    const img = picture(portrait(state, state.hull, 'unit'))
    c.rotate(PI)
    if (img.naturalWidth) c.drawImage(img, -r / 2, -r * 0.4255, r, r * 0.851)
    c.restore()
  }
  function landed() {
    travel = null
    root.classList.remove('inTransit')
    reset()
    redraw()
  }
  const { abs } = Math
  for (const n of sites) {
    const el = document.createElement('button')
    el.dataset.place = n.id
    el.innerHTML = `<i class="ring"></i><img alt="" draggable="false"><span class="fleetFlag">${icon('ship', 16)}</span><i class="markLabel"></i>`
    el.querySelector('img').src = picture(art(n.id)).src
    q('bodies').append(el)
    markers[n.id] = el
  }
  root.addEventListener('click', (e) => {
    if (travel || (dragging && e.detail)) return
    const id = e.target.closest('[data-place]')?.dataset.place
    if (id) onPick(id)
  })
  function fingers() {
    const [a, b] = [...pointers.values()]
    return b ? [hypot(a[0] - b[0], a[1] - b[1]), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : [0, ...a]
  }
  root.onpointerdown = (e) => {
    if (travel || e.button !== 0) return
    const target = e.target.closest('button') || root
    target.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, [e.clientX, e.clientY])
    if (pointers.size === 1) {
      dragging = false
      origin = [e.clientX, e.clientY]
    }
    prev = fingers()
  }
  root.onpointermove = (e) => {
    if (!pointers.has(e.pointerId) || travel) return
    pointers.set(e.pointerId, [e.clientX, e.clientY])
    const f = fingers()
    if (!dragging && pointers.size < 2 && hypot(e.clientX - origin[0], e.clientY - origin[1]) < 6) return
    dragging = true
    root.classList.add('dragging')
    panX += f[1] - prev[1]
    panY += f[2] - prev[2]
    if (f[0] && prev[0]) zoom((scale * f[0]) / prev[0], f[1], f[2])
    limits()
    redraw()
    prev = f
  }
  root.onlostpointercapture = (e) => {
    pointers.delete(e.pointerId)
    if (pointers.size) prev = fingers()
    else root.classList.remove('dragging')
  }
  root.onwheel = (e) => {
    e.preventDefault()
    if (!travel) zoom(scale * (e.deltaY > 0 ? 0.87 : 1.15), e.clientX, e.clientY)
  }
  for (const img of [...pebbles, picture('world_sun')]) img.addEventListener('load', redraw)
  for (const i of [0, 1, 2, 3]) picture('unit' + i)
  new ResizeObserver(resize).observe(root)
  return {
    select,
    reveal,
    reset,
    resize,
    crossing,
    landed,
    zoom: (dir) => zoom(scale * (dir > 0 ? 1.36 : 0.735)),
    reduced,
  }
}
