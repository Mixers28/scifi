import { byId, parent } from './atlas.js'
import { art, picture } from './media.js'
import { orbitHull } from './orbitHull.js'
import { coastTrack } from './orbitRun.js'
import { axis, plus, dot, vectorAngle, mixAxes, north, deg } from './orbitAxes.js'
import { lens, tip, cameraGestures } from './navigationView.js'
import { length, radius } from './gravity.js'

const { sin, cos, min, max, abs, hypot, PI, atan2, round } = Math
const TAU = 2 * PI
const cyan = '#63e5ff',
  amber = '#ff9950',
  mint = '#76ffcd',
  white = '#f1f8ff',
  lilac = '#d5afff'
export const bodyName = (id) => (id === 'sun' ? 'Sun' : byId[id].name)
export const distLabel = (n) => {
  if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B km'
  if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M km'
  if (n > 0.999) return round(n).toLocaleString('en-US') + ' km'
  return round(n * 1000) + ' m'
}
export const signed = (n) => (n > 0 ? '+' : '') + n.toFixed(2)
export const timeLabel = (seconds) => {
  const t = round(max(0, seconds))
  const part = (n) => String(Math.floor(n) % 60).padStart(2, '0')
  return (
    (t >= 86400 ? Math.floor(t / 86400) + 'd ' : '') +
    String(Math.floor(t / 3600) % 24).padStart(2, '0') +
    ':' +
    part(t / 60) +
    ':' +
    part(t)
  )
}
const clip = (n, lo, hi) => max(lo, min(n, hi))
const bearing = (a, b) => atan2(b.y - a.y, b.x - a.x)

// Course view is in the primary frame. During an encounter, subtract the
// moving body's position at every sample, including the free-fall forecast.
function sceneFor(p, close, helm, w, h, yaw, elevation) {
  const { field, pass, via, track, nodes } = p
  const small = h < 325 || w < 565
  const t = pass?.near
  const near = pass ? field.body(via, nodes[t].t) : null
  const point = (i) => track[i]
  const primary = field.root
  const solar = primary === 'sun'
  const focus = (id) => (solar ? parent(id) : id)
  const ids = [...new Set([primary, focus(p.from), focus(p.to), via].filter(Boolean))]
  const end = point(track.length - 1)
  // The first leg can be only a sliver of a long solar transfer. Orient
  // by the larger displacement so the long axis uses the display width.
  const far = pass && (!solar || length(point(0), point(t)) > length(point(0), end)) ? point(t) : end
  const v = close ? atan2(track[t].vy - near.vy, track[t].vx - near.vx) : bearing(point(0), far)
  const vTurn = point(p.flip)
  const rotation = helm ? 0.22 - atan2(vTurn.vy, vTurn.vx) : -v + (close ? 0.22 : pass ? 0.21 : 0.31)
  const camera = lens(yaw - rotation, elevation)
  const rotate = (x, y, z) => camera.project({ x, y, z })
  let midX = 0,
    midY = 0,
    ratio
  const top = small ? 42 : 62,
    bottom = small ? 24 : 46
  const spanH = h - top - bottom
  if (helm) {
    ratio = (min(w, h) * 0.34) / max(5, length(point(p.flip), point(p.fire)) * 4)
  } else if (close) {
    ratio = min(w * 0.17, spanH * 0.265) / (radius(via) + p.alt)
    midY = p.side * spanH * 0.052
  } else {
    const points = track.slice()
    for (const f of [0, 0.25, 0.5, 0.75, 1]) {
      const t = nodes[0].t + (p.total - nodes[0].t) * f
      points.push(p.target(t))
      if (!nodes[0].t) for (const id of ids) if (!solar || id !== primary) points.push(field.body(id, t))
    }
    let left = Infinity,
      right = -Infinity,
      up = Infinity,
      down = -Infinity
    for (const q of points) {
      const { x, y } = rotate(q.x, q.y, q.z)
      left = min(left, x)
      right = max(right, x)
      up = min(up, y)
      down = max(down, y)
    }
    ratio = min(
      (w * (small ? 0.76 : 0.79)) / max(1, right - left),
      (spanH * (small ? 0.76 : 0.73)) / max(1, down - up),
    )
    midX = (ratio * (left + right)) / 2
    midY = (ratio * (up + down)) / 2
  }
  const cx = w / 2,
    cy = top + spanH / 2
  const bodies = close ? [via] : field.ids.filter((id) => id !== 'l1')
  const traces = []
  if (!close && !helm) {
    for (const id of ids)
      if (id !== primary && id !== 'l1') {
        const orbit = field.orbits[id]
        if (!orbit) continue
        const dt = min(p.total, TAU / abs(orbit.w))
        const arc = []
        for (let k = 0; k <= 120; k++) arc.push(field.body(id, (dt * k) / 120))
        traces.push({ id, arc, orbit })
      }
    const arc = []
    for (let k = 0; k <= 120; k++) arc.push(p.target(nodes[0].t + ((p.total - nodes[0].t) * k) / 120))
    traces.push({ id: 'target', arc })
  }
  return {
    rotate,
    camera,
    ratio,
    cx: cx - midX,
    cy: cy - midY,
    bodies,
    ids,
    solar,
    traces,
    small,
  }
}

export function orbitPlot(canvas, state, change) {
  const ctx = canvas.getContext('2d')
  const hull = orbitHull(state)
  const events = new AbortController()
  let w,
    h,
    scene,
    plan,
    helm = false,
    close = false,
    zoom = 1,
    dx = 0,
    dy = 0,
    lastForecast
  const defaultTilt = 55 * deg
  let yaw = 0,
    elevation = defaultTilt
  const label = canvas.getAttribute('aria-label')
  let dirty = true
  const galaxy = picture('world_galaxy')
  const artwork = (id) => picture(id === 'sun' ? 'world_sun' : art(id))
  const invalidate = () => {
    dirty = true
  }
  const resize = new ResizeObserver(() => {
    scene = null
    invalidate()
  })
  resize.observe(canvas)
  for (const image of [
    galaxy,
    artwork('sun'),
    ...Object.keys(byId)
      .filter((id) => id !== 'l1')
      .map(artwork),
  ])
    if (!image.complete) image.addEventListener('load', invalidate, { signal: events.signal })
  function reset() {
    zoom = 1
    dx = dy = 0
    yaw = 0
    elevation = defaultTilt
    scene = null
    invalidate()
  }
  function scale(f, x = w / 2, y = h / 2) {
    if (!scene) return
    if (helm) {
      zoom = clip(zoom * f, 0.5, 64)
      invalidate()
      return
    }
    const k = clip(zoom * f, 0.5, 64) / zoom
    dx = (dx + scene.cx - x) * k - scene.cx + x
    dy = (dy + scene.cy - y) * k - scene.cy + y
    zoom *= k
    invalidate()
  }
  const disposeGestures = cameraGestures(canvas, scale, (x, y, pan) => {
    if (pan) {
      if (helm) return
      dx += x
      dy += y
    } else {
      yaw -= x * 0.007
      elevation = tip(elevation + y * 0.007)
      scene = null
    }
    invalidate()
  })
  canvas.ondblclick = reset
  function line(points, color, width = 1, dash = []) {
    ctx.beginPath()
    for (const p of points) ctx.lineTo(p.x, p.y)
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.setLineDash(dash)
    ctx.stroke()
    ctx.setLineDash([])
  }
  function circle(x, y, r, color, width = 1, solid = false) {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, TAU)
    ctx.lineWidth = width
    if (solid) {
      ctx.fillStyle = color
      ctx.fill()
    } else {
      ctx.strokeStyle = color
      ctx.stroke()
    }
  }
  function glow(x, y, r, tint, opacity = '.45') {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, tint)
    g.addColorStop(1, tint + '00')
    ctx.save()
    ctx.fillStyle = g
    ctx.globalAlpha = +opacity
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r)
    ctx.restore()
  }
  function text(x, y, str, color, size, bold = false) {
    ctx.font = (bold ? '700 ' : '500 ') + size + 'px ' + (bold ? 'Oxanium, sans-serif' : 'Plex, monospace')
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    ctx.lineWidth = 4
    ctx.strokeStyle = '#020915df'
    ctx.strokeText(str, x, y)
    ctx.fillStyle = color
    ctx.fillText(str, x, y)
  }
  function back() {
    ctx.fillStyle = '#030914'
    ctx.fillRect(0, 0, w, h)
    if (galaxy.naturalWidth) {
      const r = max(w / galaxy.naturalWidth, h / galaxy.naturalHeight)
      const x = galaxy.naturalWidth * r,
        y = galaxy.naturalHeight * r
      ctx.globalAlpha = 0.83
      ctx.drawImage(galaxy, (w - x) / 2, (h - y) / 2, x, y)
      ctx.globalAlpha = 1
    }
    const vignette = ctx.createLinearGradient(0, 0, 0, h)
    vignette.addColorStop(0, '#02101eca')
    vignette.addColorStop(0.5, '#0c243510')
    vignette.addColorStop(1, '#000a14bc')
    ctx.fillStyle = vignette
    ctx.fillRect(0, 0, w, h)
  }
  function arrow(p, angle, len, color, width = 1.5) {
    const vec = (r, a = 0) => ({ x: p.x + r * cos(angle + a), y: p.y + r * sin(angle + a) })
    const end = vec(len)
    line([vec(len * 0.51), end], color, width)
    line([vec(len - 6, -4 / len), end, vec(len - 6, 4 / len)], color, width)
  }
  function reticle({ x, y }, color, r, diamond = false) {
    if (diamond) {
      const points = [
        { x, y: y - r },
        { x: x + r, y },
        { x, y: y + r },
        { x: x - r, y },
        { x, y: y - r },
      ]
      line(points, '#0d1522', 5)
      line(points, color, 1.7)
    } else {
      circle(x, y, r, '#061023', 4)
      circle(x, y, r, color, 1.7)
      for (const s of [-1, 1]) {
        line(
          [
            { x: x + s * (r - 3), y },
            { x: x + s * (r + 4), y },
          ],
          color,
          1.5,
        )
        line(
          [
            { x, y: y + s * (r - 3) },
            { x, y: y + s * (r + 4) },
          ],
          color,
          1.5,
        )
      }
    }
    circle(x, y, 2.4, color, 1, true)
  }
  function draw(frame, force) {
    const { run, index: i, point: ship, power, facing, pitch, focus } = frame
    const p = run?.plan
    if (p !== plan || focus !== close || helm !== frame.helm) {
      plan = p
      close = focus
      helm = frame.helm
      reset()
      scene = null
    }
    if (!dirty && !force) return
    dirty = false
    if (!scene) {
      const dpr = min(devicePixelRatio || 1, 2)
      w = canvas.clientWidth
      h = canvas.clientHeight
      if (!w || !h) return
      if (canvas.width !== round(w * dpr)) canvas.width = round(w * dpr)
      if (canvas.height !== round(h * dpr)) canvas.height = round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      if (p) scene = sceneFor(p, close, helm, w, h, yaw, elevation)
    }
    back()
    if (!p) return
    const { via, pass, track, nodes, field, flip } = p
    const { small, solar, ids, bodies, ratio, rotate, camera } = scene
    const t = nodes[i].t,
      k = ratio * zoom
    const visible = (q, r = 2) => q.x >= -r && q.y >= -r && q.x <= w + r && q.y <= h + r
    const screen = (q, at = t) => {
      const ref = helm ? ship : close ? field.body(via, at) : null
      const b = ref ? rotate(q.x - ref.x, q.y - ref.y, q.z - ref.z) : rotate(q.x, q.y, q.z)
      return { x: scene.cx + dx + k * b.x, y: scene.cy + dy + k * b.y, depth: k * b.depth }
    }
    const T = (index) => screen(track[index], nodes[index].t)
    const marker = screen(ship)
    const focusPt = screen(field.body(close ? via : field.root, t))
    // Constant spacing in world units keeps the scale meaningful under zoom.
    const order = Math.pow(10, Math.floor(Math.log10(120 / k)))
    const unit = (order * k >= 55 ? 1 : order * k >= 26 ? 2 : 5) * order
    const step = unit * k
    for (let x = focusPt.x % step; x < w; x += step) {
      for (let y = focusPt.y % step; y < h; y += step) {
        ctx.fillStyle = '#92c4ef42'
        ctx.fillRect(x - 2.5, y, 5, 1)
        ctx.fillRect(x, y - 2.5, 1, 5)
      }
    }
    for (const { id, arc, orbit } of scene.traces) {
      if (orbit && orbit.r * k < 4500) {
        const center = field.body(solar && parent(id) !== id ? parent(id) : field.root, t)
        const { u, v } = orbit.plane
        line(
          Array.from({ length: 151 }, (_, j) =>
            screen(plus(center, mixAxes(u, v, (TAU * j) / 150), orbit.r)),
          ),
          '#9bc2ed34',
        )
      }
      line(
        arc.map((q) => screen(q)),
        id === 'target' ? mint + 'b3' : '#8caed797',
        id === 'target' ? 1.6 : 1,
        id === 'target' ? [3, 5] : [2, 5],
      )
    }
    const size = helm
      ? clip(min(h - 48, w) * 0.39, 47, 292)
      : clip(min(w, h) * (small ? 0.18 : 0.146), 34, 117)
    const boxes = []
    const reserve = (x, y, a, b) => boxes.push({ x, y, a, b })
    reserve(0, 0, w, small ? 37 : 54)
    reserve(0, h - (small ? 18 : 38), w, small ? 18 : 38)
    const labels = []
    const pin = (q, r, title, color, detail = '', priority = 5) =>
      labels.push({ q, r, title, color, detail, priority })
    const block = (q, r) => reserve(q.x - r, q.y - r, 2 * r, 2 * r)
    const before = run.status === 'plot'
    const current = screen(p.target(t))
    const goal = T(track.length - 1)
    for (const id of bodies) {
      const a = field.body(id, t),
        q = screen(a)
      const main = ids.includes(id)
      const home = id === field.root
      const physical = k * radius(id)
      let r =
        close || helm
          ? physical
          : max(physical, min(w, h) * (small ? 0.68 : 1) * (home ? 0.109 : main ? 0.054 : 0.019))
      if (!close && !helm) {
        // Keep exaggerated chart disks distinct when a solar leg puts
        // several planets close together. Never hide the true surface.
        if (main && solar) {
          const nearest = min(
            ...ids.filter((key) => key !== id).map((key) => length(q, screen(field.body(key, t)))),
          )
          r = min(r, max(physical, nearest * (home ? 0.32 : id === 'saturn' ? 0.27 : 0.415)))
        }
        if (!main && solar && length(q, focusPt) < 0.127 * min(w, h)) continue
        if (length(q, marker) < size * 0.33 && !before) r = max(physical, r * 0.56)
      }
      if (r < 1.5) continue
      if (!visible(q, r * 1.4) || r > max(w, h) * 4) continue
      if (
        !main &&
        ((parent(id) !== id && solar) || ids.some((key) => length(q, screen(field.body(key, t))) < r * 4))
      )
        continue
      const color = home ? '#629bfc' : id === via ? '#4aeaff' : '#598fcc'
      glow(q.x, q.y, 2.1 * r, color, home ? 0.37 : 0.23)
      const img = artwork(id)
      if (img.naturalWidth) {
        const rr = r * (id === 'saturn' ? 1.9 : id === 'sun' ? 1.65 : 1.046)
        ctx.drawImage(img, q.x - rr, q.y - rr, 2 * rr, 2 * rr)
      } else circle(q.x, q.y, r, '#2c4a65', 1, true)
      if (!main || helm) continue
      block(q, r)
      if (close) {
        for (const f of [1.5, 2.5, 4, 6]) circle(q.x, q.y, r * f, '#91cfff37')
        const near = T(pass.near)
        const limb = {
          x: q.x + ((near.x - q.x) * radius(via)) / (radius(via) + p.alt),
          y: q.y + ((near.y - q.y) * radius(via)) / (radius(via) + p.alt),
        }
        line([near, limb], white, 1.4, [2, 2])
        pin(near, 10, distLabel(p.alt) + ' ALT', white, '', 0)
      }
      if (id !== p.to || length(q, current) > r * 1.65)
        pin(q, r, bodyName(id).toUpperCase(), white, home && !small ? 'PRIMARY' : '', home ? 4 : 5)
    }
    const path = (list, start = 0) => list.map((q, j) => screen(q, nodes[start + j].t))
    const trail = path(track)
    // A true orthogonal drop to the ecliptic (or the moving flyby
    // plane) makes a tilted trajectory legible even in an edge view.
    const normal = close ? field.orbits[via].plane.normal : north
    const foot = (q, t) => {
      const home = close ? field.body(via, t) : field.body(field.root, t)
      const h = dot(q, normal) - dot(home, normal)
      return { q: screen(plus(q, normal, -h), t), h }
    }
    const level = foot(ship, t)
    if (!helm) {
      const drop = track.map((q, i) => foot(q, nodes[i].t).q)
      const stride = max(1, Math.floor(track.length / 30))
      if (trail.some((q, i) => length(q, drop[i]) > 4)) {
        line(drop, cyan + '68', 1, [3, 6])
        for (let j = 0; j < track.length - 1; j += stride) {
          const m = min(track.length - 1, j + stride)
          ctx.beginPath()
          for (const q of [trail[j], trail[m], drop[m], drop[j]]) ctx.lineTo(q.x, q.y)
          ctx.fillStyle = cyan + '0b'
          ctx.fill()
          line([trail[j], drop[j]], cyan + '36', 1)
        }
      }
      if (length(marker, level.q) > 8) {
        line([marker, level.q], cyan, 1.2, [4, 3])
        reticle(level.q, cyan, 4, true)
      }
    }
    const forecastKey = before ? i : run.i
    if (
      !lastForecast ||
      lastForecast.plan !== p ||
      lastForecast.i !== forecastKey ||
      lastForecast.p !== ship
    ) {
      lastForecast = { plan: p, i: forecastKey, p: ship, ...coastTrack(p, i, ship) }
    }
    const forecast = path(lastForecast.track, i)
    // Dashes continue the current velocity under gravity with engines off.
    line(forecast, lilac + 'd7', small ? 1.4 : 1.7, [5, 7])
    if (!helm && (run.manual || lastForecast.hit)) {
      const end = forecast.at(-1)
      if (visible(end)) {
        reticle(end, lilac, 6, true)
        pin(end, 8, lastForecast.hit ? 'COAST HIT' : 'DRIFT', lilac, '', 4)
      }
    }
    change(lastForecast)
    const thin = small ? 1.9 : 2.55
    for (const [from, to, color] of [
      [0, flip, cyan],
      [flip, track.length - 1, amber],
    ]) {
      const arr = trail.slice(from, to + 1)
      line(arr, color + '26', thin * 3.8)
      line(arr, color, thin, run.manual ? [3, 4] : [])
    }
    if (pass) {
      line(trail.slice(pass.entry, pass.exit + 1), mint, thin + 1)
      if (!close && !helm) {
        const near = T(pass.near)
        reticle(near, mint, small ? 5 : 7)
        block(near, 8)
        pin(near, 9, bodyName(via).toUpperCase() + ' PASS', mint, signed(pass.gain) + ' km/s', 3)
      }
    }
    const traversed = before
      ? trail.slice(0, i + 1)
      : close
        ? run.trail.slice(-i - 1).map((q, j) => screen(q, nodes[j].t))
        : run.trail.map((q) => screen(q))
    if (i || run.corrections) line(traversed, white, thin + 0.3)
    // Equal time tick marks also show where the ship is accelerating.
    let tick = p.nodes[0].t,
      prev = null
    const spacing = (p.total - tick) / 30
    for (let j = 0; j < nodes.length - 1; j++)
      if (nodes[j].t >= tick) {
        const a = trail[j]
        if (!prev || length(prev, a) > 14) {
          const heading = bearing(a, trail[j + 1])
          const off = small ? 3.2 : 4
          const dx = sin(heading) * off,
            dy = cos(heading) * off
          line(
            [
              { x: a.x - dx, y: a.y + dy },
              { x: a.x + dx, y: a.y - dy },
            ],
            white + 'c5',
            1.1,
          )
          prev = a
        }
        tick += spacing
      }
    if (!close && !helm) {
      const cue = T(flip)
      const place = T(0)
      reticle(place, cyan, 4)
      reticle(cue, amber, small ? 7 : 10, true)
      block(cue, 10)
      pin(cue, 11, run.manual ? 'OLD FLIP' : 'FLIP', amber, !small ? timeLabel(nodes[flip].t) : '', 1)
      if (length(current, goal) > (small ? 23 : 38)) {
        reticle(current, mint, small ? 4 : 6, true)
        block(current, 7)
        pin(current, 8, bodyName(p.to).toUpperCase() + ' NOW', mint, '', 2)
      }
      reticle(goal, mint, small ? 8 : 12)
      block(goal, 12)
      pin(goal, 13, 'INTERCEPT', mint, !small ? bodyName(p.to) : '', 0)
    }
    if (visible(marker, size / 2)) {
      const { x, y } = marker
      const d = close ? min(size, 0.15 * h) : size
      const nose = axis(facing, pitch)
      const { angle, pitch: tilt } = camera.direction(nose)
      const a = field.body(close ? via : field.root, t)
      const heading = camera.direction({ x: ship.vx - a.vx, y: ship.vy - a.vy, z: ship.vz - a.vz }).angle
      if (helm) {
        const r = d * 0.93
        circle(x, y, r, '#010815c2', 1, true)
        circle(x, y, r, '#92dbff70')
        circle(x, y, 0.81 * r, '#8ac6ff37')
        for (let j = 0; j < 72; j++) {
          const a = (j * TAU) / 72,
            b = j % 9 === 0 ? 12 : j % 3 === 0 ? 7 : 3
          line(
            [
              { x: x + cos(a) * r, y: y + sin(a) * r },
              { x: x + cos(a) * (r - b), y: y + sin(a) * (r - b) },
            ],
            '#a4d9fb89',
          )
        }
        const target = axis(nodes[p.fire].facing, nodes[p.fire].pitch)
        const burn = camera.direction(target).angle
        const vector = (a, name, color, len = 1) => {
          const z = { x: x + cos(a) * r * len, y: y + sin(a) * r * len }
          line([{ x: x + cos(a) * r * 0.38, y: y + sin(a) * r * 0.38 }, z], color, 1.65, [3, 4])
          reticle(z, color, small ? 4 : 7, true)
          pin(z, 10, name, color, '', 0)
        }
        vector(heading, 'VELOCITY', white)
        vector(burn, run.manual ? 'OLD BRAKE' : 'BRAKE', amber)
        if (!small) {
          const err = atan2(sin(burn - angle), cos(burn - angle))
          if (abs(err) > 0.04) {
            ctx.beginPath()
            ctx.arc(x, y, r * 0.77, angle, angle + err, err < 0)
            ctx.lineWidth = 3
            ctx.strokeStyle = amber
            ctx.stroke()
          }
          const str = run.manual ? 'MANUAL' : round(vectorAngle(nose, target) / deg) + '° TO ALIGN'
          text(x - str.length * 3.7, y + r + 23, str, amber, 13)
        }
      }
      glow(x, y, d * 0.78, '#339bf8', 0.32)
      if (power) {
        ctx.save()
        ctx.translate(x, y)
        ctx.rotate(angle + (power < 0 ? PI : 0))
        const L = d * (0.25 + 0.27 * min(1, abs(power) / p.peak))
        const plume = ctx.createLinearGradient(-0.33 * d, 0, -0.33 * d - L, 0)
        plume.addColorStop(0, white)
        plume.addColorStop(0.35, cyan)
        plume.addColorStop(1, '#1c64ff00')
        ctx.fillStyle = plume
        ctx.beginPath()
        ctx.moveTo(-d * 0.32, -d * 0.082)
        ctx.lineTo(-d * 0.34 - L, 0)
        ctx.lineTo(-d * 0.32, d * 0.082)
        ctx.fill()
        glow(-d * 0.38, 0, d * 0.22, cyan, 0.62)
        ctx.restore()
      }
      arrow(marker, heading, d * 0.76, white)
      hull.draw(ctx, x, y, angle, d, tilt)
      const u = d * 0.59
      line(
        [-0.135, 0, 0.135].map((a, j) => ({
          x: x + cos(a + angle) * (j === 1 ? u : u - 7),
          y: y + sin(a + angle) * (j === 1 ? u : u - 7),
        })),
        cyan,
        2.5,
      )
      block(marker, 0.48 * d)
      if (!small && !close && !helm) pin(marker, d * 0.47, hull.name.toUpperCase(), cyan, '', 1)
    }
    if (!visible(marker, size / 2)) {
      // Keep a direction cue when the close view or a manual pan places
      // the carrier outside the plot.
      const vx = marker.x - w / 2,
        vy = marker.y - h / 2
      const f = min((w / 2 - 24) / (abs(vx) || 1), (h / 2 - (small ? 49 : 72)) / (abs(vy) || 1))
      const edge = { x: w / 2 + f * vx, y: h / 2 + f * vy }
      const heading = atan2(vy, vx)
      arrow({ x: edge.x - 21 * cos(heading), y: edge.y - 21 * sin(heading) }, heading, 21, cyan, 2)
      pin(edge, 10, 'SHIP', cyan, '', 0)
    }
    for (const { q, r, title, color, detail } of labels.sort((a, b) => a.priority - b.priority)) {
      if (!visible(q)) continue
      const fs = small ? 10 : clip(w * 0.0155, 12, 17)
      ctx.font = '700 ' + fs + 'px Oxanium, sans-serif'
      const sub = small ? '' : detail
      const width = max(ctx.measureText(title).width, sub.length * 7.05) + 9
      const height = fs + (sub ? 21 : 8)
      const dirs = [
        [0, -1],
        [0, 1],
        [1, 0],
        [-1, 0],
        [1, -1],
        [-1, 1],
        [1, 1],
        [-1, -1],
      ]
      let done = false
      for (const margin of [small ? 5 : 10, small ? 15 : 29, small ? 30 : 54]) {
        for (const [a, b] of dirs) {
          const x = q.x + a * (r + margin + width / 2) - width / 2
          const y = q.y + b * (r + margin + height / 2) - height / 2
          if (
            x < 2 ||
            x + width > w - 2 ||
            boxes.some((m) => x < m.x + m.a && x + width > m.x && y < m.y + m.b && y + height > m.y) ||
            y < 1 ||
            y + height > h - 1
          )
            continue
          if (margin >= 15 || a * b) {
            const end = { x: clip(q.x, x + 4, x + width - 4), y: clip(q.y, y, y + height) }
            const l = length(q, end)
            line(
              [{ x: q.x + ((end.x - q.x) * r) / l, y: q.y + ((end.y - q.y) * r) / l }, end],
              color + 'b7',
              1,
            )
          }
          text(x + 4, y + fs / 2 + 5, title, color, fs, true)
          if (sub) text(x + 4, y + height - 6, sub, '#cddded', 11)
          reserve(x, y, width, height)
          done = true
          break
        }
        if (done) break
      }
    }
    const sy = h - (small ? 9 : 19),
      sx = small ? 12 : 23
    const edge = sx + step
    line(
      [
        { x: sx, y: sy - 4 },
        { x: sx, y: sy },
        { x: edge, y: sy },
        { x: edge, y: sy - 4 },
      ],
      '#aec3da',
      1.3,
    )
    text(edge + 9, sy - 2, distLabel(unit), '#b2cbde', small ? 10 : 12)
    const scaleLabel = '×' + zoom.toFixed(1)
    const axisName = close ? 'ORBIT' : 'ECLIPTIC'
    const height = (level.h < -0.001 ? '−' : '+') + distLabel(abs(level.h))
    const readout = helm ? 'Pitch ' + (pitch / deg).toFixed(1) + '°' : height
    const summary =
      label +
      ' Zoom ' +
      scaleLabel +
      '. ' +
      axisName +
      ' ' +
      readout +
      '. Camera ' +
      round(elevation / deg) +
      ' degrees.'
    if (canvas.getAttribute('aria-label') !== summary) canvas.setAttribute('aria-label', summary)
    if (small) {
      const corner = zoom !== 1 ? scaleLabel : readout
      text(w - 12 - 6.1 * corner.length, sy - 2, corner, cyan, 10)
    } else {
      const status = (helm ? '' : axisName + ' ') + readout + '  /  ' + round(elevation / deg) + '°'
      text(w / 2 - 3.4 * status.length, sy - 2, status, cyan, 11)
    }
    if (!small)
      text(
        w - 180,
        sy - 2,
        (close ? bodyName(via) + ' FRAME' : bodyName(field.root) + ' FRAME').toUpperCase() +
          '  /  ' +
          scaleLabel,
        '#b2cbde',
        11,
      )
  }
  return {
    draw,
    reset,
    get edgeOn() {
      return elevation === 0
    },
    edge() {
      const restore = elevation === 0
      reset()
      if (!restore) elevation = 0
    },
    scale,
    name: hull.name,
    dispose() {
      resize.disconnect()
      events.abort()
      hull.dispose()
      disposeGestures()
      canvas.ondblclick = null
    },
  }
}
