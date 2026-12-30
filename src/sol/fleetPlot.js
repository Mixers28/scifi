import { approachModels } from './approachModels.js'
import { lens, contactView, contactLens, portraitOrbit, cameraGestures, tip } from './navigationView.js'
import { battleSpace } from './battleOrbit.js'
import { toLocal, masked, toTactical } from './encounterFrame.js'
import { vel, axis, deg, mag, plus, times } from './orbitAxes.js'
import { picture, random } from './media.js'
import { byId } from './atlas.js'
import { coastTrack } from './orbitRun.js'
import { distLabel } from './orbitPlot.js'
const { min, max, cos, sin, PI, round, hypot, abs } = Math
const tau = PI * 2
const ice = '#65e4ff',
  red = '#ff8876',
  gold = '#ffad63',
  green = '#81f4bf',
  light = '#deefff',
  hint = '#92aec9'
const clamp = (n, a, b) => max(a, min(b, n))
const zero = { x: 0, y: 0, z: 0 }
const home = -144 * deg,
  raised = 32 * deg
export function fleetPlot(canvas, state, grade) {
  const c = canvas.getContext('2d')
  const stars = picture('world_galaxy'),
    rand = random(912)
  const sky = Array.from({ length: 470 }, () => [rand(), rand(), rand()])
  let w,
    h,
    dirty = true,
    prior,
    scene,
    plan,
    panX = 0,
    panY = 0,
    zoom = 1,
    yaw = home,
    elevation = raised,
    mode = 'orbit'
  let shipForecast = null,
    forecastNode
  const invalidate = () => {
    dirty = true
  }
  const art = approachModels(state, invalidate, grade)
  stars.addEventListener('load', invalidate)
  const watcher = new ResizeObserver(invalidate)
  watcher.observe(canvas)
  const portrait = () => portraitOrbit(innerWidth, innerHeight)
  function view(id) {
    mode = id
    zoom = 1
    panX = panY = 0
    const close = contactView(portrait())
    yaw = id === 'orbit' ? home : id === 'side' ? -80 * deg : close.yaw
    elevation = id === 'side' ? 5 * deg : id === 'pair' ? close.elevation : raised
    invalidate()
  }
  function scale(by) {
    zoom = clamp(zoom * by, 0.48, 10)
    invalidate()
  }
  function rotate(dx, dy, pan = false) {
    if (pan) {
      panX += dx
      panY += dy
    } else {
      if (mode === 'pair' && portrait()) [dx, dy] = [dy, -dx]
      yaw += dx * (mode === 'pair' ? 0.007 : -0.007)
      elevation = tip(elevation + dy * 0.007)
    }
    invalidate()
  }
  const release = cameraGestures(canvas, scale, rotate)
  function line(points, color, width = 1, dash = []) {
    if (points.length < 2) return
    c.strokeStyle = color
    c.lineWidth = width
    c.setLineDash(dash)
    c.beginPath()
    for (const p of points) c.lineTo(p.x, p.y)
    c.stroke()
    c.setLineDash([])
  }
  function circle(p, r, color, fill = false, width = 1) {
    c.beginPath()
    c.arc(p.x, p.y, r, 0, tau)
    if (fill) {
      c.fillStyle = color
      c.fill()
    } else {
      c.lineWidth = width
      c.strokeStyle = color
      c.stroke()
    }
  }
  function halo(p, r, tint) {
    const grad = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, r)
    grad.addColorStop(0, tint)
    grad.addColorStop(1, 'transparent')
    circle(p, r, grad, true)
  }
  function label(txt, x, y, color, sz, bold = false, align = 'left') {
    c.font = (bold ? '700 ' : '500 ') + sz + 'px ' + (bold ? 'Oxanium, sans-serif' : 'Plex, monospace')
    c.textAlign = align
    c.textBaseline = 'middle'
    c.lineJoin = 'round'
    c.lineWidth = 3
    c.strokeStyle = '#030a16da'
    c.strokeText(txt, x, y)
    c.fillStyle = color
    c.fillText(txt, x, y)
  }
  function mark(p, r, col, shape) {
    c.save()
    c.translate(p.x, p.y)
    c.strokeStyle = col
    c.lineWidth = 1.6
    if (shape === 'flip') c.rotate(PI / 4)
    if (shape === 'aim') {
      c.beginPath()
      c.arc(0, 0, r, 0, tau)
      c.stroke()
    } else if (shape === 'flip') c.strokeRect(-r * 0.63, -r * 0.63, 1.26 * r, 1.26 * r)
    for (let i = 0; i < 4; i++) {
      c.rotate(PI / 2)
      c.beginPath()
      if (shape === 'ship') {
        c.moveTo(-r, -r * 0.57)
        c.lineTo(-r, -r)
        c.lineTo(-r * 0.57, -r)
      } else if (shape === 'aim') {
        c.moveTo(r - 3, 0)
        c.lineTo(r + 5, 0)
      }
      c.stroke()
    }
    c.restore()
  }
  function arrow(q, d, len, col) {
    const a = d.angle
    const n = { x: q.x + cos(a) * len, y: q.y + sin(a) * len }
    line([q, n], col, 1.4)
    line(
      [
        { x: n.x - 7 * cos(a + 0.45), y: n.y - 7 * sin(a + 0.45) },
        n,
        { x: n.x - 7 * cos(a - 0.45), y: n.y - 7 * sin(a - 0.45) },
      ],
      col,
      1.7,
    )
  }
  function draw(run, preview) {
    const p = run.plan,
      before = run.status === 'plot',
      i = before ? preview : run.i
    const body = byId[p.field.root]
    if (!dirty && prior === i && p === plan && run.status === scene) return
    dirty = false
    plan = p
    prior = i
    scene = run.status
    w = canvas.clientWidth
    h = canvas.clientHeight
    if (w < 1 || h < 1) return
    const dpr = min(2, devicePixelRatio || 1)
    if (canvas.width !== round(w * dpr) || canvas.height !== round(h * dpr)) {
      canvas.width = round(w * dpr)
      canvas.height = round(h * dpr)
    }
    c.setTransform(dpr, 0, 0, dpr, 0, 0)
    const small = w < 585 || h < 365
    const head = small ? 42 : 58,
      foot = small ? 22 : 36
    const usable = h - head - foot
    c.fillStyle = '#020a14'
    c.fillRect(0, 0, w, h)
    if (stars.naturalWidth) {
      const s = max(w / stars.naturalWidth, h / stars.naturalHeight)
      c.globalAlpha = 0.58
      c.drawImage(
        stars,
        (w - stars.naturalWidth * s) / 2,
        (h - stars.naturalHeight * s) / 2,
        s * stars.naturalWidth,
        s * stars.naturalHeight,
      )
      c.globalAlpha = 1
    }
    const skyFill = c.createLinearGradient(0, 0, w, h)
    skyFill.addColorStop(0, '#03152960')
    skyFill.addColorStop(0.58, '#030a1659')
    skyFill.addColorStop(1, '#06132367')
    c.fillStyle = skyFill
    c.fillRect(0, 0, w, h)
    for (const [x, y, s] of sky) {
      c.globalAlpha = 0.14 + s ** 4 * 0.64
      c.fillStyle = '#c0e1fe'
      c.fillRect(((x - yaw * 0.04 + 100) % 1) * w, ((y + elevation * 0.05 + 1) % 1) * h, 0.55 + s, 0.55 + s)
    }
    c.globalAlpha = 1
    const pair = mode === 'pair'
    const rolled = pair && portrait()
    const cam = pair ? contactLens(yaw, elevation, rolled) : lens(yaw, elevation)
    const local = (q) => toLocal(p.frame, q)
    const carrier = before ? p.track[i] : run.p,
      foe = p.enemy[i]
    const homecraft = local(carrier),
      moving = local(foe)
    const span = mag(plus(carrier, foe, -1))
    const center = pair ? times(plus(homecraft, moving), 0.5) : zero
    const ratio =
      zoom *
      (pair ? min(w * 0.59, usable * 0.63) / max(0.095 * p.R, span) : min(w * 0.222, usable * 0.337) / p.R)
    const middle = { x: w * (pair ? 0.5 : 0.485) + panX, y: head + usable * 0.51 + panY }
    const loc = (v) => {
      const q = cam.project(plus(v, center, -1))
      return { x: middle.x + q.x * ratio, y: middle.y + q.y * ratio, z: q.depth * ratio }
    }
    const plot = (q) => loc(local(q))
    const player = loc(homecraft),
      enemy = loc(moving),
      planet = loc(zero)
    const R = p.R * ratio
    const visible = (p, pad = 0) => p.x + pad >= 0 && p.x - pad <= w && p.y + pad >= 0 && p.y - pad <= h
    const behind = (a) => a.z < planet.z && hypot(a.x - planet.x, a.y - planet.y) < R
    const shipSize = clamp(min(w, h) * (pair ? 0.265 : 0.154), small ? 41 : 66, pair ? 203 : 150)
    const enemySize = shipSize * 0.61
    const d = small ? 10 : clamp(round(w * 0.014), 12, 16)
    const fs = small ? 9 : max(10, d - 2)
    // Plane reference. The back half, orbital shadow and stems are hidden by
    // the sphere. A second pass over the foreground keeps depth when rotated.
    const drawOrbit = (points, col, width, dash, front) => {
      const paths = []
      let segment = []
      for (const q of points) {
        if (behind(q) === front) {
          if (segment.length > 1) paths.push(segment)
          segment = []
        } else segment.push(q)
      }
      if (segment.length > 1) paths.push(segment)
      for (const path of paths) line(path, col, width, dash)
    }
    const plane = (r, t) => loc({ x: r * cos(t), y: r * sin(t), z: 0 })
    const rim = (r) => Array.from({ length: 181 }, (_, i) => plane(r, (tau * i) / 180))
    const grid = [1.15, 1.39, 1.62, 1.86].map((r) => rim(p.R * r))
    const screen = p.track.map(plot),
      bad = p.enemy.map(plot),
      flip = screen[p.flip]
    const contact = bad.at(-1)
    const shadow = p.track.filter((_, k) => k % 5 === 0).map((v) => loc({ ...local(v), z: 0 }))
    // A translucent curtain joins the path to its projection on the fleet plane.
    const veil = screen.filter((_, k) => k % 5 === 0)
    const color = p.side < 0 ? '#bcafff' : ice
    function curves(front) {
      const route = (pts, col, width = 1, dash = []) => drawOrbit(pts, col, width, dash, front)
      for (let j = 0; j < grid.length; j++)
        route(grid[j], j === 2 ? '#b7cee553' : '#86bdd427', 1, j === 2 ? [] : [4, 5])
      for (let j = 0; j < 24; j++) {
        const theta = (tau * j) / 24
        route([plane(p.R * 1.06, theta), plane(p.R * 1.86, theta)], '#80b3cf21')
        route([plane(p.R * 1.83, theta), plane(p.R * 1.89, theta)], '#97d1ec66')
      }
      if (p.side) {
        for (let j = 1; j < veil.length; j++) {
          if (behind(veil[j]) === front) continue
          c.fillStyle = color + '11'
          c.beginPath()
          for (const point of [veil[j - 1], veil[j], shadow[j], shadow[j - 1]]) c.lineTo(point.x, point.y)
          c.fill()
          if (j % 8 === 0 && j < 88) {
            line([shadow[j], veil[j]], color + '66', 0.85, [3, 4])
            circle(shadow[j], 1.6, color + 'aa', true)
          }
        }
        route(shadow, color + '6e', 1, [3, 5])
      }
      route(bad, red + '42', 5)
      route(bad, red, 1.65, [7, 4])
      route(screen.slice(0, p.fire + 1), ice + '23', 6)
      route(screen.slice(0, p.fire + 1), ice, small ? 1.8 : 2.4)
      route(screen.slice(p.fire), gold, 3)
      for (let j = 0; j < screen.length; j += 22) {
        if (behind(screen[j]) !== front) circle(screen[j], small ? 1.55 : 2, light, true)
      }
      if (i > 0) route((before ? p.track.slice(0, i + 1) : run.trail).map(plot), light, 1.7)
    }
    const planeFill = grid[3]
    c.fillStyle = '#307fba0d'
    c.beginPath()
    for (const q of planeFill) c.lineTo(q.x, q.y)
    c.fill()
    curves(false)
    if (visible(planet, R * 2.5)) {
      halo(planet, R * 1.34, '#3c93ec88')
      art.globe(c, body.id, yaw, elevation, planet.x, planet.y, R, w, h)
    }
    curves(true)
    // Through-body predictions are ghosted. The dotted segment is a sight
    // line and changes state only on a true three-dimensional limb crossing.
    for (const [pts, col] of [
      [screen, ice],
      [bad, red],
    ]) {
      drawOrbit(pts, '#02101cd0', 4, [3, 4], false)
      drawOrbit(pts, col + 'ee', 1.7, [3, 4], false)
    }
    const occulted = masked(carrier, foe, p.R)
    if (!pair && i < p.flip) {
      line([player, enemy], occulted ? '#8497b861' : '#ff998cad', 1, [3, 6])
    }
    if (run.manual && !run.done) {
      if (forecastNode !== run.node) {
        forecastNode = run.node
        shipForecast = coastTrack(p, i, carrier)
      }
      line(shipForecast.track.map(plot), '#d5acff', 1.8, [4, 5])
    }
    const pins = []
    const pin = (pt, title, note, col, r = 12) => {
      if (visible(pt)) pins.push({ pt, title, note, col, r })
    }
    if (!pair && i < p.fire) {
      mark(flip, small ? 7 : 10, gold, 'flip')
      pin(flip, 'FLIP', small ? '' : Math.round(p.yaw / deg) + '° turn', gold)
    }
    if (!pair && i < p.flip && hypot(enemy.x - contact.x, enemy.y - contact.y) > 70) {
      mark(contact, small ? 7 : 11, green, 'aim')
      pin(contact, 'CONTACT', small ? '' : p.stern ? 'Aft quarter' : 'Head-on', green, 17)
    }
    if (!pair && !small && p.stern && i < p.near - 24) {
      const q = screen[p.near]
      mark(q, 5, ice, 'flip')
      pin(q, 'LOW PASS', distLabel(p.alt) + ' altitude', ice, 10)
    }
    if (!pair && p.reveal && i < p.reveal - 12 && !small) {
      const q = screen[p.reveal]
      mark(q, 6, green, 'aim')
      pin(q, 'SIGHT', 'Cover ends', green, 11)
    }
    if (visible(player, shipSize)) {
      const f = before ? p.nodes[i] : run
      const face = cam.direction(local(axis(f.facing, f.pitch)))
      const heading = cam.direction(local(pair ? plus(vel(carrier), vel(foe), -1) : vel(carrier)))
      if (run.power && !before) {
        c.save()
        c.translate(player.x, player.y)
        c.rotate(face.angle + (run.power < 0 ? PI : 0))
        const x = -shipSize * 0.22,
          ex = -shipSize * 0.9
        const plasma = c.createLinearGradient(x, 0, ex, 0)
        plasma.addColorStop(0, '#fff')
        plasma.addColorStop(0.52, ice)
        plasma.addColorStop(1, '#257efa00')
        c.fillStyle = plasma
        c.beginPath()
        c.moveTo(x, -shipSize * 0.085)
        c.lineTo(ex, 0)
        c.lineTo(x, shipSize * 0.085)
        c.fill()
        c.restore()
      }
      const level = loc({ ...homecraft, z: 0 })
      if (p.side || run.manual) {
        line([level, player], color + 'dd', 1.3, [3, 4])
        mark(level, 5, color, 'aim')
      }
      if (pair && i === p.nodes.length - 1 && (before || run.status === 'arrived')) {
        // Forecast the first eight seconds in the moving fleet frame.
        const position = toTactical(p.frame, carrier)
        const well = battleSpace(state, { position, frame: p.frame })
        const trace = well
          .coast({ ...position, x: position.x + well.offset })
          .map((v) => loc(plus(moving, { ...v, x: v.x - well.offset }, p.frame.km)))
        line(trace, ice, 1.7, [6, 6])
        for (let k = 6; k < trace.length; k += 6) circle(trace[k], small ? 2 : 3, ice, true)
      } else if (!before || pair) arrow(player, heading, shipSize * 0.76, light)
      halo(player, shipSize * 0.77, '#188cf580')
      art.carrier.draw(c, player.x, player.y, face.angle, shipSize, face.pitch)
      mark(player, shipSize * 0.45, ice, 'ship')
      pin(
        player,
        small ? 'YOU' : art.carrier.name.toUpperCase(),
        abs(homecraft.z) >= 0.0005
          ? (homecraft.z > 0 ? '+' : '−') + distLabel(abs(homecraft.z))
          : 'In plane',
        ice,
        shipSize * 0.5,
      )
    }
    if (visible(enemy, enemySize)) {
      const bearing = cam.direction(local(vel(foe)))
      halo(enemy, enemySize, '#ff422a66')
      arrow(enemy, bearing, enemySize * 0.93, red)
      art.formation(c, enemy.x, enemy.y, bearing.angle, bearing.pitch, enemySize, p.stern)
      mark(enemy, enemySize * 0.53, red, 'ship')
      pin(enemy, 'HOSTILES', occulted ? 'Masked by ' + body.name : 'Line of sight', red, enemySize * 0.59)
    }
    const taken = [
      {
        x: player.x - shipSize * 0.45,
        y: player.y - shipSize * 0.45,
        w: shipSize * 0.9,
        h: shipSize * 0.9,
      },
      {
        x: enemy.x - enemySize * 0.61,
        y: enemy.y - enemySize * 0.6,
        w: enemySize * 1.22,
        h: enemySize * 1.2,
      },
    ]
    const dirs = [
      [0, -1],
      [0, 1],
      [1, 0],
      [-1, 0],
      [-1, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
    ]
    pins.sort((a, b) => b.r - a.r)
    for (const { pt, title, note, col, r } of pins) {
      c.font = '700 ' + d + 'px Oxanium'
      const sub = small ? '' : note
      const width = max(c.measureText(title).width, sub.length * fs * 0.61) + 9,
        height = d + (sub ? fs + 9 : 5)
      outer: for (const gap of [7, 21, 38, 54])
        for (const [sx, sy] of dirs) {
          const x = pt.x + sx * (r + gap + width / 2) - width / 2,
            y = pt.y + sy * (r + gap + height / 2) - height / 2
          if (
            x < 2 ||
            x + width > w - 2 ||
            y < head - 1 ||
            y + height > h - foot + 2 ||
            taken.some((t) => x < t.x + t.w && x + width > t.x && y < t.y + t.h && y + height > t.y)
          )
            continue
          if (gap >= 21) line([pt, { x: x + width / 2, y: y + height / 2 }], col + '91', 1)
          label(title, x + width / 2, y + d / 2 + 1, col, d, true, 'center')
          if (sub) label(sub, x + width / 2, y + d + fs / 2 + 5, light, fs, false, 'center')
          taken.push({ x, y, w: width, h: height })
          break outer
        }
    }
    const bottom = h - (small ? 11 : 21)
    const widget = occulted ? 'MASKED' : 'IN SIGHT'
    label(widget, small ? 10 : 20, bottom, occulted ? green : red, fs + 1, true)
    if (!small)
      label(
        '·   ' +
          body.name.toUpperCase() +
          '  /  ' +
          round(elevation / deg) +
          '°  ·  ' +
          zoom.toFixed(1) +
          '×',
        w - 20,
        bottom,
        hint,
        fs,
        false,
        'right',
      )
    else
      label(
        round(elevation / deg) + '°  ·  ' + zoom.toFixed(1) + '×',
        w - 10,
        bottom,
        hint,
        fs,
        false,
        'right',
      )
    if (!small && !pair) {
      const q = { x: w - 68, y: head + 64 }
      circle(q, 37, '#83c9f036')
      for (const [v, name, col] of [
        [{ x: 1, y: 0, z: 0 }, 'T', red],
        [{ x: 0, y: 1, z: 0 }, 'R', hint],
        [{ x: 0, y: 0, z: 1 }, 'N', ice],
      ]) {
        const u = cam.project(v)
        line([q, { x: q.x + u.x * 29, y: q.y + u.y * 29 }], col, 1.4)
        label(name, q.x + u.x * 40, q.y + u.y * 40, col, 11, false, 'center')
      }
    }
    canvas.setAttribute(
      'aria-label',
      body.name +
        ' intercept, elevation ' +
        round(elevation / deg) +
        ' degrees, zoom ' +
        zoom.toFixed(1) +
        ', ' +
        widget.toLowerCase() +
        ', ' +
        (abs(homecraft.z) < 0.0005 ? 'on' : homecraft.z > 0 ? 'above' : 'below') +
        ' fleet plane',
    )
  }
  return {
    name: art.carrier.name,
    draw,
    view,
    scale,
    rotate,
    get mode() {
      return mode
    },
    dispose() {
      watcher.disconnect()
      stars.removeEventListener('load', invalidate)
      release()
      art.dispose()
    },
  }
}
