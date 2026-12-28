// The same hull generator supplies the fleet viewer, flight and the original hangar.
import { renderer } from '../showroom.js'
import { profile, frameOf, shipIds, shipName, hardware, hullSize } from './yard.js'
import { fleet, number, pad } from '../fleet.js'
import { hullPlans } from './atlas.js'
import { icon } from '../icons.js'
import { cmd, control } from './dashboard.js'
import { clamp } from './flight.js'
import { LiteCamera } from './lite.js'

const stage = document.createElement('canvas')
let studio
export function inspection(s, id) {
  const frame = frameOf(s, id),
    parts = shipIds(s),
    which = parts.indexOf(id)
  const kit = s.yard?.ships[id],
    stats = profile(s, kit ?? { frame })
  const f = {
    ...fleet[frame],
    ...(stats.grid ? { length: hullSize(kit), type: 'Custom hull', capacity: stats.fighters } : {}),
    name: shipName(s, id),
    hull: stats.hull,
  }
  const active =
    s.hull === id
      ? 'Flagship'
      : s.escort === id
        ? 'Escort'
        : s.owned.includes(id)
          ? 'In reserve'
          : 'Blueprint'
  return `<header class="dialogHead">
   <div><div class="eyebrow bars">Carrier ${pad(id + 1)} / ${active}</div>
   <h2 id="modalHeading">${f.name}</h2></div>
   <div class="modelOrder">${control('inspect:' + parts[(which + parts.length - 1) % parts.length], 'Previous carrier', 'left') + control('inspect:' + parts[(which + 1) % parts.length], 'Next carrier', 'right') + control('close', 'Close', 'close')}</div>
  </header>
  <div class="viewer" id="viewer" role="group" aria-label="Inspect ${f.name}">
   <img id="hangarPhoto" alt="${f.name} carrier" data-art="hero${frame}">
   <div id="viewPort" tabindex="0" role="application" aria-label="3D model. Drag or use arrow keys to rotate. Scroll or pinch to zoom."></div>
   <span id="partPin" hidden></span>
   <div class="modelTools">${control('model:out', 'Zoom out', 'minus') + control('model:in', 'Zoom in', 'plus') + control('model:reset', 'Reset model', 'locate')}</div>
   <div class="gesture" id="modelHint">${icon('orbit', 17)} Drag to rotate</div>
  </div>
  <section id="assemblyPanel" hidden>
    <div class="partBar">${control('model:prev', 'Previous module [', 'left')}<div><small id="partCount"></small><b id="partLabel"></b></div>${control('model:next', 'Next module ]', 'right') + cmd('model:focus', 'Isolate', 'target', 'smallButton', 'id="partFocus" aria-pressed="false"')}</div>
    <p class="panelText" id="partCaption" aria-live="polite"></p>
  </section>
  <div id="hullSpecs"><div class="shipSpecs"><b>${f.type}</b><span>${f.length} m</span><span>${number(f.capacity)} ${stats.grid ? 'per launch' : 'drones'}</span><span>${number(f.hull)} hull</span></div>
  <p class="panelText">${stats.grid ? stats.grid.cells.length + ' modules · ' + stats.grid.guns.length + ' weapons · ' + stats.grid.engines.length + ' engines · ' + stats.grid.bays.length + ' bays · ' + stats.draw + ' / ' + stats.supply + ' power' : hullPlans[frame].trait}</p>
  </div>
  <footer class="buttons modelFooter">${cmd('fleet', 'Fleet', 'left', 'smallButton') + (s.owned.includes(id) ? cmd('yard:' + id, 'Refit', 'yard', 'smallButton') : '') + cmd('model:split', 'Exploded view', 'expand', 'smallButton', 'id="modelSplit" aria-pressed="false" disabled') + cmd('model:top', 'Top view', 'orbit', 'smallButton', 'id="modelTop"') + (s.hull === id ? cmd('free', 'Free flight', 'ship', 'smallButton') : s.owned.includes(id) ? cmd('flag:' + id, 'Take command', 'ship', 'smallButton') : '')}</footer>`
}
export function attachModel(content, s, key) {
  const id = frameOf(s, key)
  const fit = s.yard?.ships[key] ? hardware(s, s.yard.ships[key]) : null
  const q = (x) => content.querySelector('#' + x)
  const panel = q('viewPort'),
    photo = q('hangarPhoto')
  let portable, software
  let want = 0,
    settle = 0,
    x = 0,
    y = 0,
    z = 1,
    top = false,
    available = true
  let exploded = false,
    isolate = false,
    selected = 0,
    split = 0,
    from = 0,
    start = 0,
    pick = null,
    ready = false
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const pin = q('partPin')
  const hands = new Map()
  const events = new AbortController()
  q('viewer').style.backgroundImage =
    'radial-gradient(ellipse,#0611211c,#01071374),url("' + assets.world_galaxy + '")'
  stage.hidden = true
  panel.append(stage)
  function fallback() {
    available = false
    q('modelSplit').hidden = pin.hidden = q('assemblyPanel').hidden = true
    q('hullSpecs').hidden = false
    stage.hidden = true
    photo.hidden = true
    if (!portable) {
      q('modelHint').textContent = '3D lite · Drag to rotate'
      portable = document.createElement('canvas')
      software = new LiteCamera(null)
      panel.append(portable)
    }
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    const w = (portable.width = Math.round(Math.max(panel.offsetWidth, 1) * ratio))
    const h = (portable.height = Math.round(Math.max(panel.offsetHeight, 1) * ratio))
    software.twist = (top ? 0.59 : 0) + x
    software.tilt = (top ? 0.957 : 0) + y
    software.zoom = z
    software.inspect(portable.getContext('2d'), fit || id, w, h)
  }
  function paint(quality) {
    if (!available || !panel.isConnected) return
    if (!studio) {
      const gl = stage.getContext('webgl2', {
        alpha: true,
        antialias: true,
        preserveDrawingBuffer: true,
        powerPreference: 'low-power',
      })
      if (!gl) return fallback()
      studio = renderer(stage, false, true)
    }
    const active = (exploded && split < 1) || (!exploded && split > 0)
    const max = quality ? 1640 : active ? 634 : 878
    const w = Math.min(max, Math.round(panel.offsetWidth * (quality ? 1.87 : 1.04)))
    const h = Math.max(216, Math.round((w * panel.offsetHeight) / panel.offsetWidth))
    studio.render(
      id,
      top ? 'unit' : 'hero',
      x,
      y,
      z * (isolate ? 0.79 : 0.947),
      w,
      h,
      quality,
      split,
      selected,
      isolate,
      fit,
    )
    if (!ready) {
      q('modelSplit').disabled = false
      const kinds = studio.assembly.parts.map((p) => p.kind)
      selected = Math.max(
        0,
        kinds.indexOf(['Pressure module', 'Habitat ring', 'Photovoltaic wings', 'Command deck'][id]),
      )
      ready = true
    }
    pin.hidden = !exploded || isolate
    if (!pin.hidden) {
      const spot = studio.assembly.pin()
      pin.style.left = spot.x * 100 + '%'
      pin.style.top = spot.y * 100 + '%'
    }
    stage.hidden = false
    photo.hidden = true
  }
  function request() {
    if (!available) return fallback()
    clearTimeout(settle)
    if (want) return
    want = requestAnimationFrame((t) => {
      want = 0
      const target = exploded ? 1 : 0
      const a = motion.matches ? 1 : clamp((t - start) / 570, 0, 1)
      split = from + (target - from) * (a * a * (3 - 2 * a))
      try {
        paint(false)
      } catch {
        return fallback()
      }
      if (split !== target) request()
      else
        settle = setTimeout(() => {
          try {
            paint(true)
          } catch {
            paint(false)
          }
        }, 210)
    })
  }
  function explain() {
    const parts = studio.assembly.parts
    const p = parts[selected]
    q('assemblyPanel').hidden = !exploded
    q('hullSpecs').hidden = exploded
    q('partCount').textContent = 'Module ' + pad(selected + 1) + ' / ' + pad(parts.length)
    q('partLabel').textContent = p.label
    q('partCaption').textContent = p.caption
    q('modelSplit').querySelector('span').textContent = exploded ? 'Assemble' : 'Exploded view'
    q('modelSplit').setAttribute('aria-pressed', String(exploded))
    q('partFocus').setAttribute('aria-pressed', String(isolate))
    q('partFocus').querySelector('span').textContent = isolate ? 'Show all' : 'Isolate'
    q('modelHint').innerHTML =
      icon('orbit', 17) + (exploded && !isolate ? ' Select a module' : ' Drag to rotate')
  }
  function model(action) {
    if (action === 'split' && ready && available) {
      exploded = !exploded
      isolate = false
      from = split
      start = performance.now()
      z = 1
      explain()
    } else if (['prev', 'next', 'focus'].includes(action)) {
      if (!exploded || !ready || !available) return
      const n = studio.assembly.parts.length
      if (action === 'focus') isolate = !isolate
      else selected = (selected + (action === 'next' ? 1 : -1) + n) % n
      z = 1
      explain()
    } else if (action === 'in' || action === 'out')
      z = clamp(z * (action === 'in' ? 1.18 : 0.85), 0.68, 2.4)
    else {
      top = action === 'top' ? !top : false
      x = y = 0
      z = 1
    }
    q('modelTop').querySelector('span').textContent = top ? 'Side view' : 'Top view'
    request()
  }
  function orbit(dx, dy) {
    x -= dx
    y = clamp(y + dy, top ? -2.68 : -1.84, top ? 0.29 : 0.96)
    request()
  }
  const gap = () => {
    const [a, b] = hands.values()
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
  panel.onpointerdown = (e) => {
    if (e.button) return
    pick = hands.size ? null : { x: e.clientX, y: e.clientY }
    hands.set(e.pointerId, { x: e.clientX, y: e.clientY })
    panel.setPointerCapture(e.pointerId)
  }
  panel.onpointermove = (e) => {
    const hand = hands.get(e.pointerId)
    if (!hand) return
    if (pick && Math.hypot(e.clientX - pick.x, e.clientY - pick.y) > 4) pick = null
    const ratio = 5 / panel.clientWidth,
      multi = hands.size === 2
    const span = multi ? gap() : 0
    const dx = e.clientX - hand.x,
      dy = e.clientY - hand.y
    hand.x = e.clientX
    hand.y = e.clientY
    if (multi && span > 3) {
      z = clamp((z * gap()) / span, 0.68, 2.4)
      request()
    } else orbit(dx * ratio, dy * ratio)
  }
  panel.onpointerup = (e) => {
    if (pick && exploded && !isolate && available && ready) {
      const rect = panel.getBoundingClientRect()
      const hit = studio.assembly.pick(
        (e.clientX - rect.x) / rect.width,
        (e.clientY - rect.y) / rect.height,
      )
      if (hit >= 0) {
        selected = hit
        explain()
        request()
      }
    }
    hands.delete(e.pointerId)
    pick = null
  }
  panel.onlostpointercapture = panel.onpointercancel = (e) => {
    hands.delete(e.pointerId)
    pick = null
  }
  panel.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      z = clamp(z * Math.exp(-0.0016 * e.deltaY), 0.68, 2.4)
      request()
    },
    { passive: false, signal: events.signal },
  )
  panel.ondblclick = () => model('reset')
  content.addEventListener(
    'keydown',
    (e) => {
      if (['[', ']'].includes(e.key)) model(e.key === '[' ? 'prev' : 'next')
      if (e.key.startsWith('Arrow')) {
        e.preventDefault()
        orbit(
          e.key === 'ArrowRight' ? 0.2 : e.key === 'ArrowLeft' ? -0.2 : 0,
          e.key === 'ArrowDown' ? 0.17 : e.key === 'ArrowUp' ? -0.17 : 0,
        )
      }
      if (['+', '=', '-', 'Home'].includes(e.key))
        model(e.key === 'Home' ? 'reset' : e.key === '-' ? 'out' : 'in')
    },
    { signal: events.signal },
  )
  stage.addEventListener('webglcontextlost', fallback, { signal: events.signal })
  const watcher = new ResizeObserver(request)
  watcher.observe(panel)
  request()
  return {
    model,
    dispose() {
      watcher.disconnect()
      events.abort()
      cancelAnimationFrame(want)
      clearTimeout(settle)
      stage.remove()
      studio?.dispose()
      studio = null
    },
  }
}
