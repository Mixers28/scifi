// Small-screen Page controls use the same force field, shooting solver and
// flight state as the full game. The marker is the fitted carrier portrait.
import { swingBodies, byId, parent } from './atlas.js'
import { gate } from './campaign.js'
import { plotOrbit } from './intercept.js'
import { OrbitRun, coastTrack, readyToFly } from './orbitRun.js'
import { art } from './media.js'
import { labelArt } from './miniature.js'
import { fleetCourse, FleetRun } from './fleetCourse.js'
import { toLocal } from './encounterFrame.js'
import { axis, deg, plus, times } from './orbitAxes.js'
import { lens, tip } from './navigationView.js'
import { radius } from './gravity.js'

const { cos, sin, atan2, abs, min, max, round, PI } = Math
const name = (id) => (id === 'sun' ? 'Sun' : byId[id].name)
const clock = (t) =>
  [Math.floor(round(t) / 3600), Math.floor(round(t) / 60) % 60, round(t) % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
const gain = (n) => (n > 0 ? '+' : '') + n.toFixed(2) + ' km/s'
const scenarios = [
  ['earth', 'l1', 'luna'],
  ['jupiter', 'europa', 'io'],
  ['earth', 'saturn', 'venus'],
  ['earth', 'mars'],
  ['earth', 'fleet'],
]
export function widgetOrbit(
  s,
  selected,
  ctx,
  draw,
  details,
  btn,
  row,
  note,
  commit,
  leave,
  intercept,
  engage,
) {
  const practice = !intercept && selected === s.here
  const state = practice
    ? {
        ...structuredClone(s),
        day: 0,
        here: 'earth',
        damage: undefined,
        airDamage: undefined,
        escort: null,
        tech: [],
      }
    : s
  let to = selected,
    via,
    altitude = 0.35,
    side = 1,
    delay = 0,
    example = 0,
    bank = 0,
    level = 1,
    stern = 1,
    edge = false,
    fleet = false,
    yaw = 0,
    tilt = 0,
    zoom = 1
  let p, g, swing, width, height, raf, stamp, fraction, status
  const carrier = labelArt(state, state.hull, true)
  const control = (action, label, main = false) => btn('nav:' + action, label, main)
  const choice = (action, title, items, value) =>
    '<label class="form-label">' +
    title +
    '<select class="form-select" data-nav="' +
    action +
    '">' +
    items
      .map(
        ([id, title]) =>
          '<option value="' + id + '" ' + (id === value ? 'selected' : '') + '>' + title + '</option>',
      )
      .join('') +
    '</select></label>'
  function plot(initial) {
    if (practice) {
      const [from, dest, defaultVia] = scenarios[example]
      state.here = from
      to = dest
      if (initial) via = defaultVia || ''
    }
    fleet = intercept || to === 'fleet'
    status = ''
    if (fleet) {
      p = fleetCourse(state, { side: level, stern: !!stern })
      g = p && new FleetRun(p, practice)
      return
    }
    swing = swingBodies(state.here, to).filter((id) => practice || !gate(state, id))
    if (initial && !practice) via = swing.includes('luna') ? 'luna' : ''
    p = plotOrbit(state, to, { via: via || null, altitude, side, bank, wait: delay })
    g = p && new OrbitRun(p, practice)
    status = ''
  }
  function paint(w = width, h = height) {
    width = w
    height = h
    if (!w) return
    const c = ctx
    c.fillStyle = '#040f20'
    c.fillRect(0, 0, w, h)
    draw('world_galaxy', w / 2, h / 2, max(w, h * 2))
    if (!g) return
    const { track, nodes, flip, pass, field } = p
    const start = track[0],
      mid = track[pass?.near ?? track.length - 1]
    const long = field.root === 'sun' && pass ? track.at(-1) : mid
    const angle = fleet ? 144 * deg : 0.23 - atan2(long.y - start.y, long.x - start.x)
    const cam = lens(
      yaw + (edge && fleet ? -80 * deg : -angle),
      tip(tilt + (edge ? 4 * deg : fleet ? 32 * deg : 51 * deg)),
    )
    const local = (q) => (fleet ? toLocal(p.frame, q) : q)
    const heading = (q) => cam.direction(local(axis(q.facing, q.pitch))).angle
    const bodies = fleet
      ? [field.root]
      : [
          ...new Set(
            [
              field.root,
              ...[p.from, p.to].map((id) => (field.root === 'sun' ? parent(id) : id)),
              p.via,
            ].filter((id) => id && id !== 'l1'),
          ),
        ]
    let l = Infinity,
      r = -Infinity,
      u = Infinity,
      d = -Infinity
    const rot = (q) => {
      const { x, y } = cam.project(local(q))
      return [x, y]
    }
    for (const q of [...track, ...bodies.flatMap((id) => [field.body(id, 0), field.body(id, p.total)])]) {
      const [x, y] = rot(q)
      l = min(l, x)
      r = max(r, x)
      u = min(u, y)
      d = max(d, y)
    }
    if (fleet) {
      r = d = p.R * 1.61
      l = u = -r
    }
    const scale = zoom * (fleet ? 0.9 : 0.76) * min(w / (r - l), (h - 24) / (d - u))
    const project = (q) => {
      const [x, y] = rot(q)
      return [w / 2 + scale * (x - (l + r) / 2), h / 2 + scale * (y - (u + d) / 2)]
    }
    const stroke = (path, color) => {
      c.beginPath()
      for (const q of path) c.lineTo(...project(q))
      c.strokeStyle = color
      c.lineWidth = 2
      c.stroke()
    }
    const cyan = '#72e6ff',
      amber = '#ffa25a',
      green = '#92ffbe'
    const mark = (q, text, color, offset) => {
      const [x, y] = project(q)
      c.fillStyle = color
      c.beginPath()
      c.arc(x, y, 4, 0, 2 * PI)
      c.fill()
      c.fillText(
        text,
        max(4, min(x - 12, w - c.measureText(text).width - 4)),
        max(15, min(y + offset, h - 5)),
      )
    }
    c.font = 'bold 12px sans-serif'
    if (fleet) {
      c.setLineDash([3, 4])
      stroke(
        Array.from({ length: 100 }, (_, i) => {
          const q = (2 * PI * i) / 99
          return plus(times(p.frame.ref, cos(q)), p.frame.x, p.R * 1.62 * sin(q))
        }),
        '#8aadd650',
      )
      c.setLineDash([])
    }
    for (const id of bodies) {
      const q = field.body(id, g.time)
      const size = fleet
        ? 2.04 * p.R * scale
        : min(w, h) * (id === field.root ? (id === 'sun' ? 0.12 : 0.17) : 0.088)
      draw(id === 'sun' ? 'world_sun' : art(id), ...project(q), size)
    }
    c.setLineDash([4, 6])
    if (!fleet || g.manual) stroke(coastTrack(p, g.i, g.p).track, '#c7a7ff')
    if (fleet) stroke(p.enemy, '#ff957f')
    c.setLineDash([])
    stroke(track.slice(0, flip + 1), cyan)
    stroke(track.slice(flip), amber)
    stroke(g.trail, 'white')
    if (fleet) {
      draw('foe4', ...project(g.objective), 38)
      mark(g.objective, g.hidden ? 'Masked' : 'Fleet', '#ffc1b9', -19)
    } else mark(p.target(g.time), '', green, 0)
    if (pass) mark(track[pass.near], name(p.via), green, 19)
    if (g.i < flip) mark(track[flip], 'Flip', amber, 18)
    if (!fleet || g.i < flip) mark(p.goal, 'Intercept', green, -12)
    c.save()
    c.translate(...project(g.p))
    c.rotate(heading(g))
    c.fillStyle = cyan
    c.fillRect(17, -2, 9, 4)
    c.rotate(0.3 - PI)
    draw(carrier, 0, 0, 37)
    c.restore()
    if (g.i >= flip && g.i <= p.fire && !g.manual) {
      const x = 44,
        y = h - 44
      c.fillStyle = '#091522'
      c.beginPath()
      c.arc(x, y, 39, 0, 2 * PI)
      c.fill()
      for (const [theta, color] of [
        [g, cyan],
        [nodes[p.fire], amber],
      ]) {
        c.save()
        c.translate(x, y)
        c.rotate(heading(theta))
        c.fillStyle = color
        c.fillRect(3, -2, 31, 4)
        c.restore()
      }
    }
  }
  function show() {
    const start = !g || g.status === 'plot'
    let text = '',
      commands = ''
    if (start) {
      text =
        '<div class="viz-controls">' +
        (practice
          ? choice(
              'case',
              'Route',
              scenarios.map(([from, dest], i) => [
                i,
                dest === 'fleet' ? 'Fleet intercept' : name(from) + ' → ' + name(dest),
              ]),
              example,
            )
          : '') +
        (fleet
          ? choice(
              'level',
              'Fleet plane',
              [
                [1, 'Above'],
                [0, 'Level'],
                [-1, 'Below'],
              ],
              level,
            ) +
            choice(
              'stern',
              'Approach',
              [
                [1, 'Stern sweep'],
                [0, 'Head-on'],
              ],
              stern,
            )
          : (swing.length
              ? choice('via', 'Flyby', [['', 'Direct'], ...swing.map((id) => [id, name(id)])], via)
              : '') +
            (via
              ? choice(
                  'side',
                  'Pass',
                  [
                    [1, 'Trailing'],
                    [-1, 'Leading'],
                  ],
                  side,
                ) +
                choice(
                  'bank',
                  'Flyby plane',
                  [
                    [0, 'In plane'],
                    [60, 'Above 60°'],
                    [-60, 'Below 60°'],
                  ],
                  bank,
                ) +
                choice(
                  'alt',
                  'Altitude',
                  [0.17, 0.35, 1.1].map((n) => [n, round(n * radius(via)) + ' km']),
                  altitude,
                )
              : '') +
            choice(
              'date',
              'Delay',
              [0, 1, 7, 30].map((n) => [n, n + ' d']),
              delay,
            )) +
        '</div>'
      if (p) {
        text += note(
          (fleet
            ? round(p.bend / deg) + '° turn · Masked ' + clock(p.shadow) + ' · '
            : p.pass
              ? gain(p.pass.gain) + ' · '
              : '') +
            'Flip at ' +
            clock(p.nodes[p.flip].t) +
            ' · Δv ' +
            p.dv.toFixed(2) +
            ' km/s' +
            (fleet ? '' : ' · ' + (p.flight.days + delay) + ' days'),
        )
        if (fleet || practice || readyToFly(s, p)) commands = control('go', 'Launch', true)
      } else text += note('Try a different date or pass.')
    } else if (g.done) {
      const matched = g.status === 'arrived'
      text = note(
        (matched
          ? fleet
            ? stern
              ? 'Behind the fleet'
              : 'Facing the fleet'
            : 'Velocity matched'
          : g.struck
            ? 'Impact at ' + name(g.struck)
            : 'Missed by ' + round(g.distance) + ' km') + (g.gain != null ? ' · ' + gain(g.gain) : ''),
      )
      if (fleet && matched) commands = control('engage', 'Engage fleet', true)
      else if (!practice && matched) commands = control('land', 'Dock', true)
    } else if (g.status === 'cue') {
      text = note(
        'Clock held · Turn ' + round((abs(p.yaw) * 180) / PI) + '° · Ignition in ' + clock(g.untilBurn),
      )
      commands = control('arm', 'Flip & burn', true) + control('cut', 'Coast instead')
    } else {
      commands = control('pause', g.active ? 'Pause' : 'Resume') + control('step', 'Next event')
      if (g.manual) {
        if (!fleet) commands += control('solve', 'Replot')
      } else {
        if (g.i < p.flip) commands += control('arm', g.armed ? 'Disarm' : 'Arm flip')
        commands += control('cut', g.cutoff ? 'Cut early' : 'Coast', !!g.cutoff)
      }
      text = '<span class="tabular-nums"></span>'
    }
    const tag = (practice ? 'Practice · ' : '') + name(state.here) + ' → ' + (fleet ? 'Fleet' : name(to))
    details.innerHTML =
      '<h3>' +
      tag +
      ' · Orbital flight</h3>' +
      text +
      row(
        commands +
          control('edge', edge ? 'Orbit view' : 'Edge on') +
          (start ? '' : control('reset', 'Restart')) +
          control('back', 'System'),
      )
  }
  function update() {
    if (!g) return
    const key = g.status + ' ' + g.armed + ' ' + g.manual + ' ' + (g.i >= p.flip) + !!g.cutoff
    if (key !== status) {
      show()
      status = key
    }
    const read = details.querySelector('.tabular-nums')
    if (read)
      read.textContent =
        (g.manual
          ? 'Coasting · Arrival in '
          : g.i < p.flip
            ? 'Flip in '
            : g.i < p.fire
              ? 'Turning · Burn in '
              : 'Intercept in ') +
        clock(
          g.manual ? g.remaining : g.i < p.flip ? g.untilFlip : g.i < p.fire ? g.untilBurn : g.remaining,
        ) +
        ' · ' +
        Math.hypot(g.p.vx, g.p.vy, g.p.vz).toFixed(2) +
        ' km/s · Z ' +
        round((fleet ? toLocal(p.frame, g.p) : g.p).z) +
        ' km'
    paint()
  }
  function frame(t) {
    const turning = g.i >= p.flip && g.i < p.fire
    fraction +=
      min(0.15, stamp ? (t - stamp) / 1000 : 0) * (g.cutoff ? 1.5 : turning ? 7 : p.pass ? 55 : 26)
    stamp = t
    const count = Math.floor(fraction)
    if (count) {
      g.advance(count)
      fraction -= count
      update()
    }
    if (g.active) raf = requestAnimationFrame(frame)
  }
  function command(action, value) {
    cancelAnimationFrame(raf)
    if (action === 'back' || (action === 'land' && g.land(s, commit))) return leave()
    if (action === 'edge') {
      edge = !edge
      yaw = tilt = 0
      zoom = 1
      show()
    }
    if (action === 'engage') {
      const entry = g.transfer(state)
      if (entry) return engage(entry, state)
    }
    if (action === 'bank') bank = +value
    if (action === 'level') level = +value
    if (action === 'stern') stern = +value
    if (action === 'case') example = +value
    if (action === 'via') via = value
    if (action === 'side') side = +value
    if (action === 'alt') altitude = +value
    if (action === 'date') delay = +value
    if (value !== undefined || action === 'reset') plot(action === 'case')
    if (action === 'go') g.launch()
    if (action === 'pause') g.pause()
    if (action === 'arm') g.arm()
    if (action === 'cut') g.cut()
    if (action === 'solve') {
      const ok = g.replot()
      if (ok) p = g.plan
      else {
        update()
        details.querySelector('.tabular-nums').textContent =
          'No safe correction. Restart or adjust the timing.'
        return
      }
    }
    if (action === 'step') {
      if (!g.active) g.pause()
      g.advance(
        [p.near, p.reveal, p.pass?.near, p.flip, p.fire, p.cutoff, p.nodes.length - 1].find(
          (i) => i > g.i,
        ) - g.i,
      )
      if (g.active) g.pause()
    }
    if (!g) show()
    else update()
    if (g?.active) {
      stamp = fraction = 0
      raf = requestAnimationFrame(frame)
    }
  }
  plot(true)
  show()
  return {
    command,
    paint,
    drag(x, y) {
      yaw -= x * 0.009
      tilt = tip(tilt + y * 0.009)
      paint()
    },
    dolly(k) {
      zoom = max(0.55, min(7, zoom * k))
      paint()
    },
    stop: () => cancelAnimationFrame(raf),
    pause: () => {
      if (g?.active) command('pause')
    },
  }
}
