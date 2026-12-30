import { icon } from '../icons.js'
import { encounter } from './campaign.js'
import { sound } from '../sound.js'
import { byId } from './atlas.js'
import { fleetCourse, FleetRun, interceptSites } from './fleetCourse.js'
import { fleetPlot } from './fleetPlot.js'
import { timeLabel, distLabel } from './orbitPlot.js'
import { length, slip } from './gravity.js'
import { dot, vel, deg } from './orbitAxes.js'
import {
  button,
  option,
  select,
  metric,
  controls,
  keymap,
  stickInput,
  speed as kmSpeed,
  g,
} from './orbitControls.js'

const { max, min, round, abs } = Math
const inclination = (t) => round(t / deg) + '°'
const speed = (n) => (n < 0.005 ? Number((n * 1000).toPrecision(2)) + ' m/s' : kmSpeed(n))
const value = (n, format) =>
  abs(n) < (format === speed ? 1e-8 : 0.0005)
    ? format === speed
      ? '0 m/s'
      : 'In plane'
    : (n < 0 ? '−' : '+') + format(abs(n))
const row = (key, val, cls = '') => `<div><span>${key}</span><b class="${cls}">${val}</b></div>`
const switcher = (name, title, options, selected) =>
  `<div class="vf-group"><small>${title}</small><div role="group" aria-label="${title}">${options.map(([k, label]) => `<button type="button" data-choice="${name}" data-value="${k}" aria-pressed="${k === selected}">${label}</button>`).join('')}</div></div>`
const labels = { orbit: 'Orbit', side: 'Edge on', pair: 'Close' }
const keysFor = {
  Space: 'pause',
  KeyX: 'arm',
  KeyN: 'cut',
  Period: 'next',
  KeyT: 'rate',
  KeyC: 'orbit',
  KeyV: 'pair',
  KeyF: 'side',
  Home: 'orbit',
  Equal: 'plus',
  Minus: 'minus',
  KeyR: 'reset',
  KeyH: 'help',
  Escape: 'exit',
}
function shell(practice) {
  return `<header class="ov-top">
  <div class="ov-brand">${icon('orbit', 38)}<div><small>${practice ? 'Flight school' : 'Campaign'} <i>/</i> Fleet intercept</small><h1 class="ov-title"></h1></div></div>
  <div>${button('help', 'Guide', 'help', '', 'Intercept guide')}${button('exit', 'System map', 'system', '', 'Return to map')}</div>
 </header>
 <div class="ov-space"><canvas aria-label="Enemy orbit"></canvas>
   <div class="ov-view"><div>${button('orbit', 'Orbit', 'orbit')}${button('side', 'Edge on', 'cube')}${button('pair', 'Close', 'locate')}</div>
   <div>${button('minus', '', 'minus', '', 'Zoom out')}${button('plus', '', 'plus', '', 'Zoom in')}</div></div>
 </div>
 <div class="ov-track">
   <div class="ov-rail"><strong class="ov-time"></strong><div class="ov-legend"><span>Carrier</span><span>Hostiles</span><span>Brake</span></div><span class="ov-total"></span></div>
   <div class="ov-scrub"><div class="ov-ticks"></div><div class="ov-trackline"></div><input type="range" min="0" max="536" step="1" value="0" aria-label="Preview approach"></div>
   <div class="ov-stages"></div>
 </div>
 <aside class="ov-panel">
  <div class="ov-scroll">
   <div class="ov-phase"><strong aria-live="polite"></strong><span></span></div>
   <div class="ov-plan"></div>
   <div class="ov-live" hidden>
    <div class="ov-clock"><small></small><strong></strong><p></p></div>
    ${controls}
    <div class="ov-livegrid">
     ${metric('Plane height', 'height')}${metric('Vertical speed', 'vz')}${metric('Fleet range', 'range')}${metric('Relative speed', 'slip')}
     ${metric('Drive', 'power')}${metric('Gravity', 'gravity')}${metric('Cover time', 'cover')}${metric('Flight time', 'time')}
    </div>
   </div>
   <div class="ov-report" hidden></div>
   <div class="ov-note"></div>
  </div>
  <footer class="ov-actions"></footer>
 </aside>
 <dialog class="ov-help" aria-labelledby="vf-help"><div>
 <header><h2 id="vf-help">Fleet intercept</h2>${button('closeHelp', '', 'close', '', 'Close guide')}</header>
 <h3>Find a way behind the fleet</h3><p>The red ships follow their orbital plane. Select <b>Above</b> or <b>Below</b>, then drag to rotate or choose <b>Edge on</b>. The shaded ribbon shows your separation from that plane. Pinch or scroll to zoom. The dial marks the enemy’s direction of travel (T), the inward radius (R) and north (N).</p>
 <h3>Use the planet</h3><p>A stern sweep starts on a longer coasting arc. The planet blocks sensors when it crosses the line of sight. A lower pass generally turns you further. A head-on attack starts closer. Compare the two before launching. The chart enlarges ships so you can see them.</p>
 <h3>Time the flip</h3><p>Launch, then use <b>Next event</b> (.) to advance. The green timeline ends at <b>Sight</b>, where you emerge from cover. Tap <b>Flip &amp; burn</b> or press X at the hold. Arm it early to fly continuously. Space pauses, T changes speed. Near contact the clock slows for a final choice. Finish braking for the planned entry, or select <b>Cut early</b> (N) to coast into battle with the displayed velocity. Cutting too soon can miss the fleet. Use A/D for yaw, E/Q for pitch and W/S for thrust. R retries the approach.</p>
 <h3>Engage</h3><p>Close view shows the final separation. Your speed and altitude carry into battle. A hidden stern approach holds your turrets for a few seconds. Use Salvo to open fire or wait for the sensor sweep. The blue and red dashes predict eight seconds of free fall with each dot two seconds apart. Crossing into view, boosting or hitting an enemy can end your surprise. Press Space to plan orders. E/Q change flight level and Z returns to the fleet plane.</p>
 <p>${practice ? 'This exercise uses a fresh copy of your flagship and leaves the campaign untouched.' : 'Engaging starts a real battle. Campaign damage and losses apply on withdrawal or resolution.'}</p>
 ${button('closeHelp', 'Back to intercept', 'left', 'ov-wide')}
 </div></dialog>`
}
export function fleetDeck(host, state, { practice, exit, engage, preset }) {
  host.hidden = false
  host.classList.add('vf-fleet')
  host.innerHTML = shell(practice)
  const find = (selector) => host.querySelector(selector)
  const dom = (id) => find('.ov-' + id)
  const control = (id) => find('[data-orbit="' + id + '"]')
  const slider = find('input'),
    panel = dom('plan'),
    live = dom('live'),
    report = dom('report'),
    actions = dom('actions'),
    help = dom('help')
  const chart = fleetPlot(find('canvas'), state, practice ? 1 : encounter(state).grade)
  const settings = { side: 1, stern: true, angle: 38, altitude: 0.18, ...preset }
  const held = new Set(),
    touch = new Map()
  const events = new AbortController()
  let run,
    course,
    hud = '',
    preview = 0,
    previous = 0,
    clock = 0,
    rate = 1,
    frameId,
    disposed = false,
    nextStops,
    view = 'auto'
  const set = (el, t) => {
    if (el.textContent !== t) el.textContent = t
  }
  const read = (k, v) => set(find('[data-reading="' + k + '"]'), v)
  const clear = () => {
    held.clear()
    touch.clear()
    for (const el of host.querySelectorAll('.isDown')) el.classList.remove('isDown')
  }
  function plan() {
    course = fleetCourse(state, settings)
    if (!course) {
      panel.innerHTML = '<p>There is no safe crossing here. Pick another approach.</p>'
      actions.innerHTML = button('reset', 'Reset route', 'reset', 'ov-main')
      return
    }
    run = new FleetRun(course, practice)
    preview = 0
    clock = 0
    hud = ''
    const name = byId[state.here].name,
      p = course,
      polarity = settings.side
    dom('title').innerHTML = name + ' ' + icon('right', 20) + ' Hostile fleet'
    set(dom('phase').lastElementChild, chart.name)
    const world = practice
      ? select(
          'body',
          'Gravity well',
          interceptSites.map((id) => option(id, byId[id].name, state.here)).join(''),
        )
      : ''
    const angle = polarity
      ? select(
          'angle',
          'Approach angle',
          [18, 38, 60].map((a) => option(a, a + '°', settings.angle)).join(''),
        )
      : ''
    const pass = p.stern
      ? select(
          'altitude',
          'Pass altitude',
          [0.09, 0.18, 0.3].map((a, i) => option(a, distLabel(p.R * a), settings.altitude)).join(''),
        )
      : ''
    panel.innerHTML = `${switcher(
      'side',
      'Fleet plane',
      [
        [1, '↗ Above'],
        [0, 'Level'],
        [-1, '↘ Below'],
      ],
      polarity,
    )}
    ${switcher(
      'stern',
      'Approach',
      [
        [true, 'Stern sweep'],
        [false, 'Head-on'],
      ],
      settings.stern,
    )}
    <div class="ov-fields">${world + angle + pass}</div>
    <div class="vf-predict">
    <small>Gravity turn</small><b>${inclination(p.bend)}</b><span>${p.stern ? 'Aft entry' : 'Frontal entry'}</span></div>
    <div class="ov-lines">
     ${row('Planetary cover', p.shadow ? timeLabel(p.shadow) : 'None', p.shadow ? 'good' : '')}
     ${row('Entry height', value(p.entry.z * p.frame.km, distLabel))}
     ${row('Relative speed', speed(slip(p.goal, p.enemy.at(-1))))}
     ${row('Braking Δv', speed(p.dv))}
     ${row('Flip · ' + inclination(p.yaw), 'T+ ' + timeLabel(p.nodes[p.flip].t), 'ov-orange')}
    </div>`
    const n = p.nodes.length - 1
    slider.max = n
    set(dom('total'), 'Contact ' + timeLabel(p.total))
    const stages = [
      [0, 'Start'],
      ...(p.stern
        ? [
            [p.near, 'Pass'],
            [p.reveal, 'Sight'],
          ]
        : []),
      [p.flip, 'Flip'],
      [n, 'Contact'],
    ]
    nextStops = [p.near, p.reveal, p.flip, p.fire, p.cutoff, n]
      .filter((v, i, list) => v > 0 && list.indexOf(v) === i)
      .sort((a, b) => a - b)
    dom('stages').innerHTML = stages
      .map(
        ([i, name]) =>
          `<button ${name === 'Sight' ? 'class="vf-sight"' : ''} style="left:${(100 * i) / n}%" data-seek="${i}">${name}</button>`,
      )
      .join('')
    const sight = (100 * p.reveal) / n,
      turn = (100 * p.flip) / n
    dom('trackline').style.background =
      `linear-gradient(to right,#76ffcd 0 ${sight}%,#6be6ff ${sight}% ${turn}%,#ffa762 ${turn}% 100%)`
    render()
  }
  function show(mode) {
    if (chart.mode !== mode) chart.view(mode)
    for (const id of Object.keys(labels)) control(id).setAttribute('aria-pressed', String(id === mode))
  }
  function refresh() {
    const p = course,
      r = run,
      phase = r.status,
      before = phase === 'plot',
      paused = phase === 'paused',
      cue = phase === 'cue'
    const signature = [phase, r.armed, r.manual, r.i > p.flip, !!r.cutoff, rate].join('/')
    if (hud === signature) return
    hud = signature
    host.dataset.phase = phase
    const caption = dom('phase').firstElementChild
    panel.hidden = !before
    report.hidden = !r.done
    live.hidden = before || r.done
    slider.disabled = !before
    for (const b of dom('stages').children) b.disabled = !before
    dom('helm').hidden = !r.manual
    dom('controls').hidden = cue
    let message = '',
      buttons = '',
      title = ''
    if (before) {
      title = 'Plan intercept'
      message = practice ? 'Flight school · No campaign losses' : 'Campaign · Damage applies once engaged'
      buttons = button('launch', 'Launch intercept', 'launch', 'ov-main')
    } else if (r.done) {
      const won = phase === 'arrived'
      title = won ? 'In position' : r.struck ? 'Surface impact' : 'Missed intercept'
      const height = dot(r.p, p.frame.z)
      const at = won
        ? p.stern
          ? 'Behind the fleet'
          : 'Facing the fleet'
        : r.struck
          ? byId[r.struck].name
          : distLabel(r.distance) + ' off course'
      report.innerHTML = `<h2>${at}</h2><p>${won ? (p.stern ? 'Your guns hold fire while hidden. Order a salvo to strike first. Boost or a hit can reveal you.' : 'Enemy sensors can already track your bow.') : 'The fleet continued along its orbit. Arm the flip before the amber cue to match the crossing.'}</p>
      <div class="ov-lines">${row('Entry height', value(height, distLabel))}${row('Vertical speed', value(dot(vel(r.p), p.frame.z), speed))}${row('Fleet range', distLabel(length(r.p, r.objective)))}${row('Relative speed', speed(slip(r.p, r.objective)))}${row('Time in cover', timeLabel(r.cover))}${row('Drive Δv', speed(r.spent))}</div>`
      message = practice
        ? 'Exercise · Damage and pilot losses reset on exit.'
        : 'Engage to commit your fleet. Damage and losses persist.'
      buttons = won
        ? button('engage', 'Engage fleet', 'battle', 'ov-main') + button('reset', 'Replot', 'reset')
        : button('reset', 'Try again', 'reset', 'ov-main')
    } else {
      title = cue
        ? 'Flip now'
        : r.cutoff
          ? 'Cutoff window'
          : paused
            ? 'Paused'
            : r.manual
              ? 'Manual flight'
              : 'In flight'
      control('pause').innerHTML =
        icon(paused ? 'play' : 'pause', 17) + '<span>' + (paused ? 'Resume' : 'Pause') + '</span>'
      set(control('rate').lastElementChild, rate + '×')
      if (r.manual) {
        buttons = button('reset', 'Retry approach', 'reset', 'ov-main')
        message = 'A/D turn · E/Q pitch · W/S thrust'
      } else if (r.cutoff) {
        buttons =
          button('cut', 'Cut early', 'pause', 'ov-armed', 'Cut the drive now and coast into battle (N)') +
          button('finish', 'Finish burn', 'go', 'ov-main')
        message = 'Finish braking for the planned entry. Cut now to carry a different velocity into battle.'
      } else {
        if (r.i <= p.flip)
          buttons += button(
            'arm',
            cue ? 'Flip & burn' : r.armed ? 'Flip armed' : 'Arm flip',
            'reset',
            r.armed ? 'ov-armed' : 'ov-main',
          )
        buttons += button('cut', cue ? 'Coast instead' : 'Cut guidance', 'pause')
        message = cue
          ? 'Time held. Turn now to brake onto the intercept.'
          : r.armed
            ? 'Guidance will execute the flip and burn.'
            : r.i > p.flip
              ? 'The carrier keeps its velocity while turning.'
              : 'Time will hold before the braking turn.'
      }
    }
    set(caption, title)
    set(dom('note'), message)
    actions.innerHTML = buttons
  }
  function render() {
    if (!course || disposed) return
    const r = run,
      p = course,
      before = r.status === 'plot',
      i = before ? preview : r.i
    const node = p.nodes[i]
    refresh()
    show(
      view === 'auto'
        ? i >= p.fire + 34 && (!r.manual || r.status === 'arrived')
          ? 'pair'
          : 'orbit'
        : view,
    )
    slider.value = i
    dom('scrub').style.setProperty('--travel', (100 * i) / (p.nodes.length - 1) + '%')
    set(dom('time'), (before ? 'Preview ' : 'T+ ') + timeLabel(node.t))
    if (!before && !r.done) {
      const cue = r.status === 'cue',
        turning = i >= p.flip && i < p.fire
      const label = cue
        ? 'Ignition in'
        : r.manual
          ? 'Manual thrust'
          : turning
            ? 'Turning'
            : i >= p.fire
              ? 'Braking burn'
              : r.hidden
                ? 'Masked by ' + byId[p.field.root].name
                : 'Line of sight'
      const clock = dom('clock')
      set(clock.firstElementChild, label)
      set(
        clock.children[1],
        timeLabel(!r.manual && i < p.flip ? r.untilFlip : turning && !r.manual ? r.untilBurn : r.remaining),
      )
      set(
        clock.lastElementChild,
        r.manual
          ? 'To intercept · pitch ' + inclination(r.pitch)
          : cue || turning
            ? 'Flip ' + inclination(p.yaw) + ' · ' + (cue ? 'clock held' : 'coasting')
            : i >= p.fire
              ? 'To contact'
              : 'Until flip · main drive off',
      )
      if (r.cutoff) {
        const predict = (q) =>
          p.side ? value(dot(vel(q), p.frame.z), speed) : speed(slip(q, p.enemy.at(-1)))
        set(clock.firstElementChild, p.side ? 'Cut now · vertical speed' : 'Cut now · relative speed')
        set(clock.children[1], predict(r.cutoff))
        set(clock.lastElementChild, 'Full burn  ' + predict(p.goal) + '  ·  ' + timeLabel(r.remaining))
      }
      read('height', value(dot(r.p, p.frame.z), distLabel))
      read('vz', value(dot(vel(r.p), p.frame.z), speed))
      read('range', distLabel(length(r.p, r.objective)))
      read('slip', speed(slip(r.p, r.objective)))
      read('gravity', g(r.acceleration))
      read('power', r.power ? g(abs(r.power)) : 'Off')
      read('cover', timeLabel(r.cover))
      read('time', timeLabel(r.time))
    }
    chart.draw(r, preview)
  }
  function advance(n) {
    const was = run.status,
      old = run.i
    run.advance(n, stickInput(held, touch))
    if (was !== run.status) {
      if (run.done || run.status === 'cue') dom('scroll').scrollTop = 0
      sound(run.done ? (run.status === 'arrived' ? 'beacon' : 'blocked') : 'select')
    }
    if (old < course.fire && run.i >= course.fire && !run.manual) sound('mainDrive')
  }
  function loop(now) {
    const dt = min(0.1, (now - previous) / 1000)
    previous = now
    if (run?.active) {
      const n = run.i
      clock += max(0, dt) * rate * (run.cutoff ? 1.5 : n < course.flip ? 31 : n < course.fire ? 11 : 22)
      const toWindow = course.cutoff - n
      const steps = min(Math.floor(clock), !run.manual && toWindow > 0 ? toWindow : Infinity)
      if (steps) {
        advance(steps)
        clock = steps === toWindow ? 0 : clock - steps
        render()
      }
    }
    if (course) chart.draw(run, preview)
    if (!disposed) frameId = requestAnimationFrame(loop)
  }
  function autoPause() {
    clear()
    if (run?.active) run.pause()
    render()
  }
  function action(id) {
    if (disposed) return
    if (id === 'exit') return exit()
    if (id === 'help') {
      autoPause()
      help.showModal()
      return
    }
    if (id === 'closeHelp') {
      help.close()
      return
    }
    if (id in labels) {
      view = id
      chart.view(id)
    } else if (id === 'minus' || id === 'plus') chart.scale(id === 'plus' ? 1.4 : 1 / 1.4)
    else if (id === 'reset') {
      clear()
      if (!course) Object.assign(settings, { side: 1, stern: true, altitude: 0.18, angle: 38 })
      view = 'auto'
      chart.view('orbit')
      plan()
      dom('scroll').scrollTop = 0
    } else if (!run) return
    else if (id === 'launch' && run.status === 'plot') {
      preview = clock = 0
      if (view === 'orbit') view = 'auto'
      dom('scroll').scrollTop = 0
      run.launch()
      sound('launch')
    } else if (id === 'engage') {
      const entry = run.transfer(state)
      if (entry) return engage(entry, { ...settings })
    } else if (id === 'pause') run.pause()
    else if (id === 'arm') run.arm()
    else if (id === 'cut') run.cut()
    else if (id === 'rate') rate = rate === 1 ? 4 : rate === 4 ? 12 : 1
    else if ((id === 'next' || id === 'finish') && (run.active || run.status === 'paused')) {
      if (!run.active) run.pause()
      advance((nextStops.find((i) => i > run.i) ?? run.i) - run.i)
      if (run.active) run.pause()
    }
    sound('click')
    render()
  }
  function key(e) {
    const k = e.code
    if (help.open) return
    if (e.target.matches?.('select,input') && k !== 'Escape') return
    if (k === 'Enter' && e.target.matches?.('button')) return
    if (keymap[k] && run && !run.done && run.status !== 'plot') {
      e.preventDefault()
      if (e.repeat) return
      held.add(keymap[k])
      run.cut()
      if (run.status === 'paused') run.pause()
      return
    }
    const id =
      k === 'Enter'
        ? run?.status === 'arrived'
          ? 'engage'
          : run?.status === 'cue'
            ? 'arm'
            : 'launch'
        : keysFor[k]
    if (id) {
      e.preventDefault()
      if (!e.repeat) action(id)
    }
  }
  host.onchange = (e) => {
    const key = e.target.dataset.course
    if (!key || (run && run.status !== 'plot')) return
    if (key === 'body') state.here = e.target.value
    else settings[key] = Number(e.target.value)
    plan()
  }
  host.onclick = (e) => {
    const el = e.target.closest('button')
    if (!el || el.disabled) return
    const { orbit, choice, value, seek } = el.dataset
    if (orbit) action(orbit)
    else if (choice && run?.status === 'plot') {
      settings[choice] = choice === 'stern' ? value === 'true' : Number(value)
      sound('select')
      plan()
    } else if (seek != null && run?.status === 'plot') {
      preview = Number(seek)
      render()
    }
  }
  slider.oninput = () => {
    preview = Number(slider.value)
    render()
  }
  slider.onchange = () => slider.blur()
  const helm = dom('helm')
  helm.onpointerdown = (e) => {
    const el = e.target.closest('[data-stick]')
    if (!el || !run.manual) return
    e.preventDefault()
    el.setPointerCapture(e.pointerId)
    touch.set(e.pointerId, el.dataset.stick)
    el.classList.add('isDown')
    if (run.status === 'paused') run.pause()
  }
  helm.onlostpointercapture = (e) => {
    touch.delete(e.pointerId)
    e.target.classList.remove('isDown')
  }
  document.addEventListener('keyup', (e) => held.delete(keymap[e.code]), { signal: events.signal })
  plan()
  frameId = requestAnimationFrame(loop)
  return {
    key,
    autoPause,
    destroy() {
      disposed = true
      events.abort()
      cancelAnimationFrame(frameId)
      clear()
      chart.dispose()
      host.onchange = host.onclick = null
      host.hidden = true
      host.replaceChildren()
      host.classList.remove('vf-fleet')
    },
  }
}
