import { flightSpeed, flightDistance, lengthUnit } from './flightUnits.js'
import { EdgeMarkers } from './edgeMarkers.js'
import { DriftRun } from './drift.js'
import { navigation, navDeck, exercisePanel } from './navConsole.js'
import { approachOrders } from './rescueTraining.js'
import { airConsole, wingDisplay } from './airConsole.js'
import { canLaunch, flightRange } from './airOps.js'
import { tail } from './airCondition.js'
import { decks } from './departure.js'
import { isFighterDeck } from './grid.js'
import { Flight, STEP, orderIcons, statusNames, systems, speed, dist, clamp } from './flight.js'
import { Plane } from './tactical.js'
import { fireControl } from './fireControl.js'
import { patches, casualties } from './damage.js'
import { createVolume } from './volume.js'
import { LiteCamera } from './lite.js'
import { icon } from '../icons.js'
import { fleet, pad, number } from '../fleet.js'
import { portrait } from './blueprint.js'
import { picture } from './media.js'
import { gunName } from './yard.js'
import { q } from '../intro.js'
import { music, sound } from '../sound.js'
import { control, cmd, audioIcons } from './dashboard.js'
import { byId } from './atlas.js'
import { yieldFor } from './campaign.js'

const cameras = ['3D orbit', 'Follow', 'Tactical']
let preferred = 0
const hotkeys = ['1', '2', '3', '4', '5', '6', 'F', 'R']
const abilities = [
  'Guided missiles',
  'Deploy strike drones',
  'Repair damaged ships',
  'Jam enemy sensors and interrupt their beams',
  'Mark targets to amplify damage',
  'Fire particle lance',
  'Fire flak toward incoming missiles',
  'Charge and fire railgun',
]
const palette = ['#ffae65', '#ffd082', '#79ecb5', '#b895ff', '#6ad9ff', '#a3eaff', '#ffd082', '#84dbff']
const formations = ['Guard', 'Screen', 'Flank']
const stop = () => cmd('brake', 'Brake', 'reset', 'helmButton', 'title="Flip and burn to a stop [X]"')
const boost = () => cmd('boost', 'Boost', 'speed', 'helmButton', 'title="Toggle boost [Shift]"')
function bar(id, col) {
  return `<span class="meter" style="--tint:${col}"><i id="${id}"></i></span>`
}
function produce(g) {
  const a = g.ship
  const custom = !!g.air?.carriers.includes(a)
  const fighters = decks(a).some((b) => isFighterDeck(b.k))
  const title = (i) =>
    i === 1 && custom
      ? 'Launch assigned craft'
      : i === 1 && fighters
        ? 'Launch fighters and strike wing'
        : abilities[i]
  let available = [0, 6, 1, 2, 3, 4]
  if (g.tech.coil) available.push(7)
  if (g.tech.beam) available.push(5)
  let buttons = available
    .map(
      (
        i,
      ) => `<button class="weapon" data-cmd="weapon:${i}" id="cmd${i}" style="--tint:${palette[i]}" title="${title(i)} [${hotkeys[i]}]" aria-label="${title(i)}">
    <i class="reload"></i><kbd>${hotkeys[i]}</kbd>${icon(orderIcons[i], 25)}<span>${i === 1 && custom ? 'Launch' : i === 1 && fighters ? 'Fighters' : statusNames[i]}<small>Ready</small></span></button>`,
    )
    .join('')
  return `<canvas id="battlePlane" aria-label="Tap a contact to target it or a point in space to maneuver"></canvas>
  <span id="cinemaNote" hidden>Tap or press H to restore controls</span>
  <div id="flightHeader">
    <div class="condition">
      <div class="vessel">${icon('shield', 18)}<strong>${a.name}</strong><output id="flightHp"></output></div>
      ${bar('hpTrack', '#78daff')}
      <div class="underBar"><span id="shieldState"></span><span id="wingState"></span></div>
    </div>
    <div id="engagement"><small>${g.site.name} · ${g.mode === 'drift' ? 'Training' : g.test ? 'Simulation' : g.combat ? 'Orbit' : g.mine ? 'Mining' : g.wreck ? 'Recovery' : 'Training'}</small>
      <strong>${g.info?.title || (g.mine ? 'Extract ore' : g.wreck ? 'Reach the wreck' : 'Free flight')}</strong>
      <span id="contactCount"></span>
    </div>
    <div class="flightControls">
      <span id="timer"></span>
      ${control('audio', 'Sound (M)', 'sound')}
      <button id="rate" data-cmd="rate" title="Simulation speed [Tab]">1×</button>
      ${control('plan', 'Pause to plan [Space]', 'pause', 'plan') + control('interrupt', 'Flight menu [Esc]', 'menu')}
    </div>
  </div>
  <div id="viewModes">
    ${cmd('camera', '3D orbit', 'orbit', 'helmButton', 'id="cameraSwitch" title="Change camera [V]"') + control('homeCam', 'Reset camera [Home]', 'locate', 'resetView')}
    ${g.combat ? cmd('watch', 'Track', 'target', 'helmButton', 'id="trackTarget" aria-pressed="false" title="Track the target [J]" aria-label="Track the target"') : ''}
    <small id="viewHint">Drag to orbit · Scroll to zoom</small>
  </div>
  ${g.combat ? `<button id="damageBoard" data-cmd="inspectSystems" title="Fire control and module damage [I]" aria-label="Fire control and module damage"><b>${icon('crosshair', 18)}Fire control<kbd>I</kbd></b><small id="scopeState"></small></button>` : ''}
  ${wingDisplay(g)}
  <div id="levels">
     ${control('raise', 'Ascend one level [E]', 'plus')}
     <button id="altitude" data-cmd="zero" title="Return to orbital plane [Z]"><span>${g.orbit ? 'Alt ' + lengthUnit(g) : 'Alt'}</span><strong id="heightRead">0</strong>${g.orbit ? '<small id="planeRate" title="Vertical speed relative to the fleet plane"></small>' : ''}<small id="desiredHeight"></small></button>
     ${control('lower', 'Descend one level [Q]', 'minus')}
  </div>
  <div id="signal" role="status"></div>
  <div id="ordersPaused" hidden>${icon('pause', 14)} Tactical pause · Orders enabled</div>
  <div id="flightBottom">
   ${navDeck(g)}
   <div id="maneuvers">
    <div class="telemetry"><span id="flightMotion"></span><span id="burnFuel"></span></div>
    <div class="helms">${stop() + boost()}${g.wing ? cmd('formation', 'Guard', 'ship', 'helmButton', 'id="formation" title="Change escort formation [G]"') : ''}</div>
    ${g.combat ? `<div class="thermal"><span id="heatReadout">Gun heat</span>${bar('heatTrack', '#ff994c')}<span id="flightHeat">0%</span></div>` : ''}
    ${
      g.combat
        ? `<div class="focusList">${cmd('cycle', 'Target', 'target', 'helmButton', 'id="cycle" title="Next target [T]"')}${cmd('system', 'Hull', 'crosshair', 'helmButton', 'id="subTarget" title="Target subsystem [C]"')}</div>`
        : `<div id="extractRange"></div>`
    }
   </div>
   ${
     g.combat
       ? `<div class="weapons" style="--n:${available.length}">${buttons}</div>`
       : g.mode === 'drift'
         ? exercisePanel()
         : `<div class="taskPanel"><div class="jobDisplay"><div id="workInfo"></div>${bar('workMeter', '#76ecc0')}</div>
       ${g.job ? control('cycle', 'Next deposit [T]', 'right', 'jobCycle') + cmd('approach', 'Approach', 'locate', 'primary approach', 'id="approach"') : cmd('leave', 'End flight', 'go', 'primary approach')}</div>`
   }
  </div>`
}
const txt = (id, text) => {
  const el = q(id)
  if (el && el.textContent !== text) el.textContent = text
}
const meter = (id, ratio) => {
  const bar = q(id)
  const value = 'scaleX(' + clamp(ratio, 0, 1).toFixed(3) + ')'
  if (bar.style.transform !== value) bar.style.transform = value
}
const minutes = (t) => pad(Math.floor(t / 60)) + ':' + pad(Math.floor(t) % 60)
export function sortie(
  s,
  mode,
  { range, finish, menu, settle, guide = false, insertion = mode === 'fight' },
) {
  const g = mode === 'drift' ? new DriftRun(s) : new Flight(s, mode, insertion)
  if (g.test && range && g.air) flightRange(g)
  for (const a of g.humans) if (a.fit) a.sprite = picture(portrait(s, a.fleetId, 'unit'))
  const weaponLabel = gunName(s)
  const root = q('sortie')
  root.hidden = false
  root.classList.toggle('manualHelm', g.direct)
  root.dataset.gravity = g.orbit?.frame.field.root || ''
  root.dataset.approach = g.orbit?.entry ? (g.orbit.entry.position.x < 0 ? 'aft' : 'front') : ''
  root.classList.toggle('driftRun', mode === 'drift')
  root.innerHTML = produce(g)
  const canvas = q('battlePlane')
  const plane = new Plane(canvas, g, new EdgeMarkers())
  let volume =
    createVolume(plane, () => {
      volume?.dispose()
      volume = new LiteCamera(plane)
      camera(0)
      flash('Graphics reset · Compact 3D active', 3)
    }) || new LiteCamera(plane)
  let coached = 0,
    awaitingPickup = false
  let inspecting,
    raf,
    stopped = false,
    planning = false,
    initial = performance.now(),
    acc = 0,
    delay = 0,
    time = 1,
    now = 0
  let info = '',
    until = 0,
    signalClass = '',
    forceBoost = false
  let driveReady = 0
  const keys = new Set(),
    pending = new Set()
  const armory = []
  const cycleOrder = [1, 2, 0.5]
  const buttonList = [...root.querySelectorAll('.weapon')]
  for (const el of buttonList) {
    const i = +el.id.slice(3)
    armory.push({ el, i, ready: el.querySelector('small'), reload: el.querySelector('i') })
  }
  audioIcons()
  function flash(message, t = 2.4, style = '') {
    info = message
    until = now + t
    signalClass = style
  }
  function camera(index) {
    const el = q('cameraSwitch'),
      help = q('viewHint')
    const reset = root.querySelector('[data-cmd=homeCam]')
    const available = !!volume
    if (!available) index = 2
    if (volume) {
      volume.flier = null
      volume.watch = false
      volume.subject = null
      volume.linger = null
      volume.setMode(index)
    }
    if (g.combat) q('trackTarget').setAttribute('aria-pressed', 'false')
    reset.hidden = index === 2
    help.hidden = index === 2
    help.textContent = matchMedia('(pointer:coarse)').matches
      ? 'Drag to orbit · Pinch to zoom'
      : 'Drag to orbit · Scroll to zoom'
    el.querySelector('span').textContent = index === 0 && volume?.light ? '3D lite' : cameras[index]
    el.disabled = !available
    el.title = available ? 'Change camera [V]' : '3D requires WebGL 2'
    el.setAttribute('aria-label', el.title + ' · ' + cameras[index])
    if (available) preferred = index
    plane.trails.clear()
  }
  function track() {
    if (!volume || !g.combat) return
    const active = !volume.watch
    if (active && !g.target) return
    const prev = volume.watch ? volume.priorMode : volume.mode
    camera(active ? 0 : prev)
    if (active) {
      volume.watch = true
      volume.priorMode = prev
      preferred = prev
      q('trackTarget').setAttribute('aria-pressed', 'true')
      q('viewHint').textContent = 'Tracking target · J to exit'
    }
    return active
  }
  camera(g.mode === 'drift' || g.orbit?.entry ? 0 : preferred)
  const consoleWing =
    g.air &&
    airConsole(g, root, {
      paused: () => planning,
      volume: () => volume,
      camera(d, chase) {
        if (!volume) return
        const prev = volume.watch || volume.flier ? volume.priorMode : volume.mode
        camera(d ? 0 : prev)
        if (d) {
          volume.flier = d
          volume.chase = chase
          volume.priorMode = prev
          preferred = prev
          q('viewHint').textContent = 'Following ' + d.name + ' · Home to exit'
        }
      },
    })
  function resize() {
    let top = plane.clean ? 0 : q('flightHeader').getBoundingClientRect().bottom + 3
    const bottom = plane.clean ? root.clientHeight : q('flightBottom').getBoundingClientRect().top - 3
    root.style.setProperty('--flightTop', Math.ceil(top) + 'px')
    root.style.setProperty('--flightBase', Math.ceil(root.clientHeight - bottom) + 'px')
    const controls = [q('viewModes'), q('damageBoard')]
      .filter(Boolean)
      .map((el) => el.getBoundingClientRect())
    // Keep the controls anchored to the header. In a short viewport
    // frame the formation below them so the wingmen remain selectable.
    if (!plane.clean && g.orbit?.entry) {
      const occluded = Math.max(top, ...controls.map((el) => el.bottom - 10)) - top
      top += clamp(420 - (bottom - top), 0, occluded)
    }
    plane.trails.clear()
    plane.resize(top, bottom)
    plane.markers.resize(plane, controls, q('levels').getBoundingClientRect())
    if (g.air && volume) {
      const panel = q('wingDisplay')
      // Portrait phones dock the flight controls below the action.
      volume.wingPanel =
        panel.offsetWidth > root.clientWidth * 0.48 && !plane.clean ? panel.offsetHeight : 0
    }
    volume?.resize()
    plane.draw(0)
  }
  const events = new AbortController()
  const nav = navigation(g, root, plane, events.signal)
  window.addEventListener('blur', release, { signal: events.signal })
  const watcher = new ResizeObserver(resize)
  watcher.observe(root)
  watcher.observe(q('flightHeader'))
  watcher.observe(q('flightBottom'))
  if (g.air) watcher.observe(q('wingDisplay'))
  resize()
  let hintTimer
  function cinema(on) {
    if (on && !plane.volume) camera(0)
    plane.clean = on
    root.classList.toggle('cinema', on)
    clearTimeout(hintTimer)
    q('cinemaNote').hidden = !on
    if (on)
      hintTimer = setTimeout(() => {
        if (!stopped) q('cinemaNote').hidden = true
      }, 1680)
    resize()
  }
  function release() {
    nav.release()
    keys.clear()
    forceBoost = false
  }
  function plan(flag) {
    if (stopped || g.phase !== 'active') return
    if (planning === flag) return
    planning = flag
    if (!flag) awaitingPickup = false
    release()
    q('ordersPaused').hidden = !flag
    if (guide && flag) q('ordersPaused').textContent = 'Tactical pause · Orders enabled'
    const b = root.querySelector('[data-cmd=plan]')
    b.innerHTML = icon(flag ? 'play' : 'pause', 21)
    b.title = flag ? 'Resume [Space]' : 'Pause to plan [Space]'
    b.setAttribute('aria-label', b.title)
    if (!flag) {
      consoleWing?.commit()
      for (const i of pending) g.command(i)
      pending.clear()
      initial = performance.now()
    }
    sound('click')
  }
  function gear() {
    if (stopped || g.phase !== 'active') return
    if (plane.clean) cinema(false)
    const resume = !planning
    plan(true)
    menu(resume)
  }
  function steer() {
    const pressed = (...codes) => Number(codes.some((code) => keys.has(code)))
    const x = pressed('KeyD', 'ArrowRight') - pressed('KeyA', 'ArrowLeft')
    const y = pressed('KeyS', 'ArrowDown') - pressed('KeyW', 'ArrowUp')
    const axis = plane.volume
      ? plane.volume.relative(x, y)
      : { x: plane.rotate ? -y : x, y: plane.rotate ? x : y }
    g.steering = {
      ...(g.direct ? nav.input(pressed) : axis),
      brake: !!pressed('KeyX'),
      boost: forceBoost || !!pressed('ShiftLeft', 'ShiftRight'),
    }
    if (g.boost <= 0) forceBoost = false
  }
  function handle(kind, arg) {
    if (g.phase !== 'active' || stopped || inspecting) return
    if (kind === 'wing') {
      consoleWing?.handle(arg)
      if (awaitingPickup && arg === 'rescue' && g.air.pods.some((p) => p.drone)) {
        awaitingPickup = false
        if (planning) plan(false)
      }
      return
    }
    if (kind === 'inspectSystems' && g.combat && g.target) {
      if (plane.clean) cinema(false)
      const resume = !planning
      plan(true)
      inspecting = fireControl(
        root,
        g,
        resume,
        pending,
        () => {
          inspecting = null
          if (!stopped) {
            if (resume) plan(false)
            if (volume) volume.dirty = true
            update()
          }
        },
        track,
        volume?.watch,
      )
      return
    }
    if (kind === 'cinema') {
      cinema(!plane.clean)
      return
    }
    if (kind === 'watch' && g.combat && volume) {
      track()
      sound('click')
      return
    }
    if (kind === 'camera' && volume) {
      camera((volume.mode + 1) % (plane.clean ? 2 : 3))
      sound('click')
      return
    }
    if (kind === 'homeCam' && volume) {
      if (volume.watch) track()
      else if (volume.flier) camera(volume.priorMode)
      else volume.reset()
      sound('click')
      return
    }
    if (kind === 'raise' || kind === 'lower' || kind === 'zero') {
      g.level(kind === 'zero' ? 0 : kind === 'raise' ? 1 : -1)
      return
    }
    if (kind === 'interrupt') {
      gear()
      return
    }
    if (kind === 'plan') {
      plan(!planning)
      return
    }
    if (kind === 'rate') {
      time = cycleOrder[(cycleOrder.indexOf(time) + 1) % cycleOrder.length]
      txt('rate', time + '×')
      sound('click')
    }
    if (kind === 'boost') {
      forceBoost = !forceBoost
      sound('click')
    }
    if (kind === 'helm') {
      release()
      nav.toggle()
      flash(
        g.direct ? 'Direct helm · Turn and burn independently' : 'Assisted helm · Camera-relative thrust',
        2,
      )
      resize()
    }
    if (kind === 'cut') {
      release()
      g.cut()
      flash('Drive cut · Inertial drift', 1.32)
      sound('click')
    }
    if (kind === 'brake') {
      for (const key of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'])
        keys.delete(key)
      nav.release()
      g.brake()
    }
    if (kind === 'formation' && g.wing) {
      g.form = (g.form + 1) % 3
      txtInner('formation', formations[g.form])
      flash('Escort · ' + formations[g.form])
      sound('select')
    }
    if (kind === 'weapon') {
      const i = +arg
      if (!q('cmd' + i) || g.offline(i)) return
      if (i === 1 && g.air?.carriers.includes(g.ship)) {
        if (!g.air.for(g.ship).some(canLaunch)) {
          if (q('awDrawer').hidden) consoleWing.handle('toggle')
          flash('No aircraft ready · Check Air wing', 1.5)
          return
        }
        if (planning) return consoleWing.flagship()
      }
      if (planning) {
        if (pending.has(i)) pending.delete(i)
        else if (g.cds[i] <= 0) pending.add(i)
        sound('click')
      } else g.command(i)
    }
    if (kind === 'system' && g.combat) {
      g.subsystem()
      flash(
        [
          'Aim for the hull',
          'Disable weapons to stop gunfire',
          'Disable engines to stop burns',
          'Disable radar to break missile guidance',
          'Destroy the bay to stop drone launches',
          'Cut the spine to free the drive and bay',
        ][g.part],
      )
    }
    if (kind === 'cycle') g.cycle()
    if (kind === 'approach' && g.job) g.approach()
  }
  const txtInner = (id, t) => {
    const v = q(id)?.querySelector('span')
    if (v && v.textContent !== t) v.textContent = t
  }
  function input(e) {
    if (inspecting || stopped || e.ctrlKey || e.altKey || e.metaKey) return
    const binding = {
      Escape: 'interrupt',
      KeyP: 'interrupt',
      Space: 'plan',
      Tab: 'rate',
      KeyT: 'cycle',
      KeyC: 'system',
      KeyI: 'inspectSystems',
      KeyJ: 'watch',
      KeyG: 'formation',
      KeyY: 'helm',
      KeyN: 'cut',
      KeyX: 'brake',
      KeyV: 'camera',
      KeyH: 'cinema',
      KeyQ: 'lower',
      KeyE: 'raise',
      KeyZ: 'zero',
      Home: 'homeCam',
      Enter: 'approach',
    }
    if (e.code === 'Enter' && document.activeElement?.tagName === 'BUTTON') return
    if (e.code === 'Tab' && e.shiftKey) return
    if (['Space', 'Enter', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'ArrowRight'].includes(e.code))
      e.preventDefault()
    if (['Equal', 'NumpadAdd', 'NumpadSubtract', 'Minus'].includes(e.code)) {
      plane.volume?.dolly(e.key === '+' || e.key === '=' ? 1.18 : 1 / 1.18)
      return
    }
    if (e.repeat) return
    keys.add(e.code)
    if (binding[e.code]) {
      if (e.code === 'Tab' && e.target.tagName === 'BUTTON') return
      e.preventDefault()
      handle(binding[e.code])
    }
    if (consoleWing && e.code === 'KeyB') handle('wing', 'rescue')
    if (consoleWing && e.code === 'KeyK') handle('wing', 'toggle')
    if (consoleWing && e.code === 'KeyL') handle('wing', 'recall')
    const i = hotkeys.indexOf(e.key.toUpperCase())
    if (i !== -1) handle('weapon', i)
  }
  window.addEventListener('keyup', (e) => keys.delete(e.code), { signal: events.signal })
  const pointers = new Map()
  const spread = () => {
    const [a, b] = pointers.values()
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
  canvas.onpointerdown = (e) => {
    if (g.phase !== 'active') return
    if (e.button === 2) {
      g.brake()
      return
    }
    if (e.button !== 0) return
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, moved: false })
    if (pointers.size > 1) for (const p of pointers.values()) p.moved = true
  }
  canvas.onpointermove = (e) => {
    if (e.pointerType === 'mouse') plane.cursor = { x: e.clientX, y: e.clientY }
    const p = pointers.get(e.pointerId)
    if (!p) return
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y
    if (!p.moved && Math.hypot(dx, dy) < 5) return
    const pair = pointers.size === 2
    const old = pair ? spread() : 1
    p.moved = true
    p.x = e.clientX
    p.y = e.clientY
    if (!plane.volume) return
    if (pair && old > 5) plane.volume.dolly(spread() / old)
    else if (!pair) plane.volume.drag(dx, dy)
    plane.cursor = null
  }
  canvas.onpointerup = (e) => {
    const p = pointers.get(e.pointerId)
    if (p && !p.moved && g.phase === 'active') {
      if (plane.clean) cinema(false)
      else plane.pick(e.clientX, e.clientY)
    }
    pointers.delete(e.pointerId)
  }
  canvas.onpointercancel = canvas.onlostpointercapture = (e) => pointers.delete(e.pointerId)
  canvas.onpointerleave = () => (plane.cursor = null)
  canvas.oncontextmenu = (e) => e.preventDefault()
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!plane.volume) return
      e.preventDefault()
      plane.volume.dolly(Math.exp(-clamp(e.deltaY, -180, 180) * 0.0015))
    },
    { passive: false, signal: events.signal },
  )
  function drain() {
    for (const e of g.drain()) {
      plane.fx(e)
      switch (e.type) {
        case 'entry':
          sound('wave')
          break
        case 'sortie':
          if (!e.craft.index) sound('launch')
          break
        case 'docked':
          if (g.air.units.length <= 4 || volume?.flier === e.craft)
            flash(tail(e.craft) + ' docked · Servicing', 1.38, 'ok')
          break
        case 'serviced':
          if (g.air.units.length <= 4 || volume?.flier === e.craft)
            flash(
              tail(e.craft) +
                (e.craft.phase === 'grounded' ? ' grounded · Needs repair' : ' ready to launch'),
              1.38,
              e.craft.phase === 'grounded' ? 'warn' : 'ok',
            )
          sound('refit')
          break
        case 'ejected':
          if (guide && g.phase === 'active') {
            if (plane.clean) cinema(false)
            plan(true)
            awaitingPickup = true
            if (volume?.flier !== e.pod) consoleWing?.follow(e.pod)
            q('ordersPaused').textContent = e.pod.name + ' ejected · Tap Rescue or press B'
          }
          sound('beacon')
          flash(e.pod.name + ' ejected · Rescue [B]', 2.62, 'warn')
          break
        case 'rescueLaunch':
          flash('Drone dispatched · ' + e.pod.name, 1.67)
          break
        case 'secured':
          sound('secured')
          flash(e.pod.name + ' secured · Returning', 1.8, 'ok')
          break
        case 'rescued':
          flash(e.pod.name + ' aboard ' + e.pod.home.name, 1.8, 'ok')
          break
        case 'craftLost':
          if (!e.craft.pod) flash(tail(e.craft) + ' lost', 1.62, 'warn')
          break
        case 'gun':
          if (e.human) sound('gun')
          else if (g.elapsed % 1 < 0.27) sound('shot')
          break
        case 'impact':
          if (e.human && !e.shield && g.ship.hp / g.ship.max < 0.23)
            flash('Hull critical · Deploy repairs', 1.65, 'warn')
          break
        case 'blocked':
          flash('Beam interrupted', 1.7, 'ok')
          sound('blocked')
          break
        case 'disabled':
          flash(
            (e.human ? e.owner + ' · ' : '') +
              e.name +
              (e.n > 1 ? ' · ' + e.n + ' severed' : ' disabled') +
              (e.clean ? ' · ' + e.clean + ' intact' : ''),
            2.1,
            e.human ? 'warn' : 'ok',
          )
          sound('blocked')
          break
        case 'swarm':
          flash('Enemy drones · Flak or jam', 1.67, 'warn')
          break
        case 'capture':
          flash('Ship captured · Extra salvage', 1.9, 'ok')
          sound('refit')
          break
        case 'full':
          flash('Hull at full strength', 1.3)
          sound('full')
          break
        case 'hot':
          flash('Weapon hot · Let the barrel cool', 1.7, 'warn')
          sound('hot')
          break
        case 'extract':
          if (e.amount) flash('Recovered ' + e.amount + ' alloy  ·  Select another deposit', 2, 'ok')
          sound('launch')
          break
        case 'intercept':
          sound('pd')
          break
        case 'shrapnel':
          sound('fragment')
          break
        case 'step':
          sound('select')
          break
        case 'contact':
          sound('impact')
          flash((e.part || 'Hull') + ' · Impact at ' + flightSpeed(g, e.speed), 1.4, 'warn')
          break
        case 'missed':
          delay = 0.6
          release()
          sound('blocked')
          break
        case 'defeat':
        case 'victory':
          delay = 1.19
          release()
          sound(e.type)
          break
        case 'launch':
          sound('launch', e.n % 4)
          if (e.n === 1 && g.ship.stats.grid?.bays.some((b) => b.inset)) {
            const wing = g.drones.filter((d) => d.source === g.ship && d.kind === 1 && d.age < 0.1)
            const fighters = wing.filter((d) => d.fighter).length
            const drones = wing.length - fighters
            flash(
              [fighters && fighters + ' fighters', drones && drones + ' strike drones']
                .filter(Boolean)
                .join(' · ') + ' launching',
              1.64,
            )
          }
          break
        default:
          sound(e.type)
      }
    }
  }
  function update() {
    consoleWing?.update()
    const hp = g.ship.hp / g.ship.max
    txt('flightHp', number(Math.ceil(g.ship.hp)) + ' / ' + number(g.ship.max))
    meter('hpTrack', hp)
    q('hpTrack').parentElement.style.setProperty('--tint', hp < 0.28 ? '#ff6044' : '#78daff')
    const wing = g.wing
    txt('shieldState', g.ship.maxShield ? 'Shield ' + Math.ceil(g.ship.shield) : weaponLabel)
    txt('wingState', wing ? 'Escort ' + Math.ceil((wing.hp / wing.max) * 100) + '%' : '')
    txt('timer', minutes(g.elapsed))
    const altitude = flightDistance(g, g.ship.z)
    txt('heightRead', (altitude > 0 ? '+' : '') + altitude)
    if (g.orbit) {
      const vz = g.ship.vz
      const rate = flightSpeed(g, Math.abs(vz))
      txt('planeRate', (parseFloat(rate) ? (vz < 0 ? '↓' : '↑') : '') + rate)
    }
    const pitch = Math.round(((g.ship.pitch || 0) * 180) / Math.PI)
    txt(
      'desiredHeight',
      g.direct && pitch
        ? (pitch > 0 ? '↗ ' : '↘ ') + Math.abs(pitch) + '°'
        : g.altHold && Math.abs(g.altitude - g.ship.z) > 2
          ? '→ ' + flightDistance(g, g.altitude)
          : '',
    )
    q('viewHint').classList.toggle('quiet', g.elapsed > 7 && !planning)
    txt(
      'flightMotion',
      g.dest?.safe
        ? 'Returning'
        : g.flip
          ? 'Flipping'
          : g.dest?.brake
            ? 'Braking'
            : g.dest
              ? 'Autopilot'
              : g.boosting
                ? 'Boosting'
                : g.ship.main > 1
                  ? 'Main burn'
                  : g.ship.main < -1 || Math.abs(g.ship.lateral) > 1
                    ? 'RCS jets'
                    : Math.abs(g.ship.pitchRate) > 0.03
                      ? 'Pitching'
                      : Math.abs(g.ship.omega) > 0.03
                        ? 'Turning'
                        : Math.abs(g.ship.vz) > 2
                          ? g.ship.vz > 0
                            ? 'Climbing'
                            : 'Descending'
                          : g.steering.x || g.steering.y
                            ? 'Thrust'
                            : speed(g.ship) > 1
                              ? 'Coasting'
                              : 'Holding',
    )
    txt('burnFuel', 'Boost ' + Math.round(g.boost) + '%')
    root.querySelector('[data-cmd=boost]').classList.toggle('on', g.boosting || forceBoost)
    let signal = now < until ? info : '',
      style = now < until ? signalClass : ''
    if (g.combat) {
      const threats = g.alive
      const lost = casualties(g.ship).length,
        hurt = patches(g.ship).length
      const status = lost + ' lost · ' + hurt + ' damaged'
      txt('scopeState', lost || hurt ? status : 'All modules online')
      q('damageBoard').classList.toggle('danger', !!lost || !!hurt)
      const charge = threats.filter((e) => e.charge > 0).sort((a, b) => a.charge - b.charge)[0]
      const inbound = g.missiles.filter((m) => !m.human && m.wait <= 0 && dist(m, g.ship) < 525)
      const count = threats.length
      txt('contactCount', count + ' hostile' + (count === 1 ? '' : 's') + (g.marked > 0 ? ' · Marked' : ''))
      txt(
        'heatReadout',
        g.rail ? 'Rail charging' : g.hot ? 'Cooling' : g.orbit?.alert ? 'Auto fire held' : 'Heat',
      )
      txt('flightHeat', Math.round(g.heat) + '%')
      meter('heatTrack', g.heat / 100)
      const target = g.target
      if (target) {
        txtInner('cycle', target.name)
        const loss = target.disabled[g.part]
        txtInner(
          'subTarget',
          systems[g.part] +
            (loss
              ? ' down'
              : g.part
                ? ' ' + Math.ceil((100 * target.sections[g.part].hp) / target.sections[g.part].max) + '%'
                : ''),
        )
        q('subTarget').classList.toggle('on', g.part > 0)
      }
      if (charge) {
        signal = 'Beam lock · Change altitude or jam'
        style = 'warn'
      } else if (inbound.length >= 2 && g.cds[6] <= 0) {
        signal = 'Missiles closing · Fire flak'
        style = 'warn'
      } else if (!signal && g.obstruction) signal = 'Asteroid cover · Change altitude to fire'
      else if (!signal && g.elapsed < 8.5 && (!g.orbit?.entry || g.elapsed >= 7))
        signal = g.part ? 'Focus fire · ' + systems[g.part] : 'Fire control · Choose an enemy system'
      for (const { el, i, ready, reload } of armory) {
        const left = g.cds[i],
          full = i === 2 && g.humans.every((a) => (a.hp === a.max && !patches(a).length) || !a.hp)
        const hot = (i === 5 && g.heat > 100 - g.ship.stats.lanceHeat) || (i === 7 && g.heat > 74)
        const queued = pending.has(i) || (i === 1 && consoleWing?.queued())
        let status = queued
          ? 'Queued'
          : left > 0.01
            ? Math.ceil(left) + 's'
            : full
              ? 'Full'
              : hot
                ? 'Hot'
                : 'Ready'
        if (i === 1 && g.air?.carriers.includes(g.ship) && !queued) {
          const list = g.air.for(g.ship)
          const count = list.filter(canLaunch).length
          status = count
            ? count + ' ready'
            : list.some((d) => d.airborne)
              ? 'Away'
              : list.some((d) => d.phase === 'queued')
                ? 'Queued'
                : list.some((d) => d.phase === 'service' && !d.reserve)
                  ? 'Service'
                  : list.some((d) => d.phase === 'grounded')
                    ? 'Grounded'
                    : list.some((d) => d.hp)
                      ? 'Reserve'
                      : 'Lost'
        }
        if (i === 4 && g.marked > 0) status = 'Active'
        if (i === 3 && g.jammed > 0) status = 'Active'
        if (g.offline(i)) {
          status = 'Lost'
          el.disabled = true
        }
        if (ready.textContent !== status) ready.textContent = status
        el.classList.toggle('waiting', left > 0 || full || hot)
        el.classList.toggle('queued', !!queued)
        el.classList.toggle(
          'urgent',
          (i === 3 && !!charge && !left) || (i === 6 && inbound.length >= 2 && !left),
        )
        reload.style.transform = 'scaleX(' + clamp(1 - left / g.timeouts[i], 0, 1).toFixed(3) + ')'
      }
    } else if (g.mode === 'drift') {
      nav.exercise()
    } else if (g.job) {
      txt(
        'contactCount',
        g.mine ? g.collected.length + ' / 3 deposits  ·  ' + g.cargo + ' alloy' : 'Dock for extra cargo',
      )
      const range = maxDistance(g)
      txt('extractRange', 'Cargo mass +' + Math.round((g.mass - 1) * 100) + '%')
      const working = ['Docking', 'Mining'].includes(g.status)
      if (!signal && !working)
        signal = g.dest
          ? 'Approaching · Auto-brake engaged'
          : g.mine
            ? 'Select a deposit · Approach and stop to mine'
            : 'Select the wreck · Approach and stop to dock'
      txt(
        'workInfo',
        working
          ? g.status + ' · ' + Math.round(g.job.progress * 100) + '%'
          : g.mine
            ? 'Deposit · +' + (yieldFor(g.site.id, g.job.quality) + g.ship.stats.mining) + ' alloy'
            : 'Derelict · ' + range,
      )
      meter('workMeter', g.job.progress)
      txtInner('approach', working ? 'In range' : g.dest?.target ? 'Closing' : 'Approach')
    } else {
      txt('extractRange', 'Training')
      txt('workInfo', 'Speed · ' + Math.round(speed(g.ship)) + ' units/s')
      meter('workMeter', speed(g.ship) / 345)
      if (!signal && g.elapsed < 7)
        signal = g.direct
          ? 'Hold Burn · Release to coast · X to brake'
          : 'Tap space to plot a burn · Y for direct helm'
    }
    const danger = plane.prediction?.threat
    if (!signal && danger?.closing > 30 && danger.seconds < 2.5 && !plane.clean) {
      signal = 'Impact in ' + danger.seconds.toFixed(1) + ' s · Evade'
      style = 'warn'
    }
    if (g.airRange && g.elapsed < 8.5 && now >= until) signal = 'Air wing trial · No campaign losses'
    if (g.dest?.safe) {
      signal = 'Sector edge · Return burn active'
      style = 'warn'
    }
    if (g.orbit?.entry && g.elapsed < 7 && !signal) {
      const sector = altitude > 0 ? 'Above' : altitude < 0 ? 'Below' : 'Level'
      const distance = altitude ? ' ' + Math.abs(altitude) + ' ' + lengthUnit(g) : ''
      signal =
        (g.orbit.alert ? 'Hidden aft · ' + g.orbit.alert.toFixed(1) + 's' : 'Tracked') +
        ' · ' +
        sector +
        distance
      style = g.orbit.alert ? 'ok' : ''
    }
    if (g.phase !== 'active') signal = ''
    if (planning) signal = ''
    txt('signal', signal)
    q('signal').className = style
  }
  function maxDistance(g) {
    const left = g.clearance
    return left <= g.range ? 'In range' : Math.ceil(left - g.range) + ' to go'
  }
  function frame(t) {
    if (stopped) return
    if (inspecting) {
      initial = t
      raf = requestAnimationFrame(frame)
      return
    }
    const real = clamp((t - initial) * 0.001, 0, 0.1)
    initial = t
    const dt = planning ? 0 : real * (g.phase === 'active' ? time * 0.84 : 1)
    now += dt
    if (g.phase === 'active' && !planning) {
      acc += dt
      steer()
      while (acc >= STEP) {
        if (guide) {
          approachOrders(g, coached)
          if (coached === 263 && !plane.clean && !volume?.watch && !volume?.flier) {
            const d = g.air.units[2]
            if (d?.airborne) consoleWing.follow(d)
          }
          coached++
        }
        g.tick()
        acc -= STEP
      }
      music(dt, g.combat ? Math.min(2, Math.floor(g.grade / 3)) : 0)
    }
    if (g.phase !== 'active' && g.mode === 'fight' && !g.resolved) g.receipt = settle?.(g)
    drain()
    if (g.ship.main > 18 && !planning && now >= driveReady) {
      sound('mainDrive')
      driveReady = now + 0.55
    }
    nav.predict()
    plane.draw(dt)
    update()
    if (g.phase !== 'active') {
      if (plane.clean) cinema(false)
      delay -= dt
      if (delay <= 0) {
        stopped = true
        finish(g)
        return
      }
    }
    raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)
  return {
    g,
    input,
    handle,
    plan,
    gear,
    autoPause: () => {
      if (plane.clean && !stopped) cinema(false)
      if (!planning) plan(true)
      release()
    },
    destroy() {
      stopped = true
      inspecting?.close()
      watcher.disconnect()
      events.abort()
      delete root.dataset.gravity
      delete root.dataset.approach
      root.classList.remove('cinema', 'manualHelm', 'driftRun')
      clearTimeout(hintTimer)
      volume?.dispose()
      plane.volume = null
      cancelAnimationFrame(raf)
      root.hidden = true
      root.replaceChildren()
    },
  }
}
