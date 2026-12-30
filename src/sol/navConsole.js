import { flightSpeed, rangeText } from './flightUnits.js'
import { speed } from './flight.js'
import { relativeSpeed, guidance } from './helm.js'
import { icon } from '../icons.js'
import { cmd } from './dashboard.js'

const keys = [
  ['port', '←', 'Slide left', 'M18 6 12 12 18 18M12 6 6 12 12 18'],
  ['left', 'A', 'Turn left', 'M3 10a9 9 0 1 1 3 9M3 3v7h7'],
  ['noseUp', '↑', 'Pitch up', 'M3 16h18M12 13V3M7 8l5-5 5 5M4 20h16'],
  ['burn', 'W', 'Main burn', 'M4 19 12 3l8 16-8-4ZM9 21l3-1 3 1'],
  ['back', 'S', 'Reverse jets', 'M5 5h14l-7 14ZM7 21h10'],
  ['noseDown', '↓', 'Pitch down', 'M3 8h18M12 11v10M7 16l5 5 5-5M4 4h16'],
  ['right', 'D', 'Turn right', 'M21 10a9 9 0 1 0-3 9M21 3v7h-7'],
  ['starboard', '→', 'Slide right', 'M6 6 12 12 6 18M12 6 18 12 12 18'],
]
const pad = keys
  .map(
    ([
      id,
      key,
      desc,
      d,
    ]) => `<button data-burn="${id}" title="Hold to ${desc.toLowerCase()} [${key}]" aria-label="${desc}">
<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg><kbd>${key}</kbd></button>`,
  )
  .join('')
export const navDeck = (g) => `<div id="navStrip">
<div id="vectorData">
<svg id="velocityDial" viewBox="-24 -24 48 48" role="img" aria-label="Pitch 0 degrees">
<circle r="20" fill="#071420" stroke="#597287"/>
<path d="M0-20v4M20 0h-4M0 20v-4M-20 0h4" stroke="#95a8bc" stroke-width="1.6"/>
<path d="M-5 7 0-8 5 7 0 4Z" fill="#fff"/>
<g id="driftNeedle"><path d="M0-6v-11" stroke="#64e0ff" stroke-width="2"/><circle cy="-16" r="3.5" fill="#64e0ff"/></g></svg>
<div><span>Speed</span><b id="vecSpeed">0 u/s</b></div>
<div><span>Stop in</span><b id="vecStop">0 u</b></div>
<div id="vecRelative"><span id="vecSubject">Slip</span><b id="vecSlip">—</b></div>
</div>
<div id="navPad" ${g.direct ? '' : 'hidden'}>${pad}</div>
<div id="navModes">
${cmd('cut', 'Cut', 'pause', 'helmButton', 'id="cutDrive" title="Cut thrust and drift freely [N]"')}
${cmd('helm', 'Helm', 'ship', 'helmButton', 'id="directHelm" aria-pressed="' + g.direct + '" title="Toggle ship-relative controls [Y]"')}
</div></div>`
const steps = ['Main burn', 'Coast', 'Flip & burn', 'Rendezvous']
export const exercisePanel = () => `<div id="courseTask">
<div><div id="driftLegs">${steps.map((name) => `<span>${name}</span>`).join('')}</div>
<strong id="courseTitle"></strong>
<span id="courseTip"></span></div>
${cmd('approach', 'Start burn', 'go', 'primary', 'id="approach"')}
</div>`

// Multi-touch controls remain independent when the pilot releases one
// thumb. Clearing on pause, blur or lost capture avoids a stuck thruster.
export function navigation(g, root, plane, signal) {
  const get = (id) => root.querySelector('#' + id)
  const text = (id, n) => {
    const el = get(id)
    if (el.textContent !== n) el.textContent = n
  }
  const buttons = [...root.querySelectorAll('[data-burn]')]
  const holds = new Map()
  const down = (id) => [...holds.values()].includes(id)
  for (const b of buttons) {
    b.onpointerdown = (e) => {
      if (e.button !== 0) return
      e.preventDefault()
      b.setPointerCapture(e.pointerId)
      holds.set(e.pointerId, b.dataset.burn)
    }
    b.onpointerup = b.onlostpointercapture = b.onpointercancel = (e) => holds.delete(e.pointerId)
    b.oncontextmenu = (e) => e.preventDefault()
    b.onkeydown = (e) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.stopPropagation()
        e.preventDefault()
        holds.set(e.code, b.dataset.burn)
      }
    }
    b.onkeyup = (e) => holds.delete(e.code)
    b.onblur = () => {
      holds.delete('Space')
      holds.delete('Enter')
    }
  }
  const release = () => holds.clear()
  window.addEventListener('blur', release, { signal })
  function toggle() {
    release()
    g.direct = !g.direct
    if (g.direct && !g.dest) g.cut()
    get('directHelm').setAttribute('aria-pressed', g.direct)
    get('navPad').hidden = !g.direct
    root.classList.toggle('manualHelm', g.direct)
    if (plane.volume) plane.volume.dirty = true
  }
  function input(pressed) {
    const active = {
      noseUp: pressed('ArrowUp') || down('noseUp'),
      noseDown: pressed('ArrowDown') || down('noseDown'),
      burn: pressed('KeyW') || down('burn'),
      back: pressed('KeyS') || down('back'),
      left: pressed('KeyA') || down('left'),
      right: pressed('KeyD') || down('right'),
      port: pressed('ArrowLeft') || down('port'),
      starboard: pressed('ArrowRight') || down('starboard'),
    }
    for (const b of buttons) b.classList.toggle('engaged', !!active[b.dataset.burn])
    return {
      pitch: active.noseUp - active.noseDown,
      throttle: active.burn - active.back,
      spin: active.right - active.left,
      slide: active.starboard - active.port,
    }
  }

  let last = -1
  function predict() {
    if (g.elapsed - last < 0.065) return
    last = g.elapsed
    const a = g.ship
    plane.prediction = guidance(g)
    const { stop, threat } = plane.prediction
    const v = speed(a),
      flat = Math.hypot(a.vx, a.vy)
    const angle = flat > 0.5 ? Math.atan2(a.vy, a.vx) - a.angle : 0
    get('driftNeedle').setAttribute('transform', 'rotate(' + (angle * 180) / Math.PI + ')')
    get('driftNeedle').style.opacity = flat > 0.5 ? '1' : '0'
    const pitch = Math.round(((a.pitch || 0) * 180) / Math.PI)
    get('velocityDial').setAttribute('aria-label', 'Pitch ' + pitch + ' degrees')
    text('vecSpeed', flightSpeed(g, v))
    text('vecStop', stop.complete ? rangeText(g, stop.distance) : '—')
    const aim = g.job || g.target
    const alert = threat?.closing > 18
    get('vectorData').classList.toggle('danger', !!alert)
    text('vecSubject', alert ? 'Contact' : aim ? 'Relative' : 'Yaw')
    text(
      'vecSlip',
      alert
        ? threat.seconds.toFixed(1) + ' s'
        : aim
          ? flightSpeed(g, relativeSpeed(a, aim), 1)
          : Math.round(((a.omega || 0) * 180) / Math.PI) + '°/s',
    )
  }
  const legs = [...root.querySelectorAll('#driftLegs span')]
  function exercise() {
    const i = g.stage
    const titles = ['Burn to ' + g.goal + ' u/s', 'Let the ship drift', 'Turn and brake', 'Match the wreck']
    const hints = [
      g.assistBurn
        ? 'The drive will cut at cruise speed.'
        : (g.direct ? 'Hold W or tap Start burn.' : 'Tap Start burn.') + ' Aim through the gap.',
      'Release thrust. Keep coasting for one second.',
      g.flip
        ? 'Turning retrograde. Your velocity is unchanged.'
        : g.dest?.brake
          ? 'The main drive is slowing you down.'
          : 'Tap Flip & burn or press X to stop.',
      g.status === 'Docking'
        ? 'Hold below 4 u/s relative speed.'
        : g.dest?.target
          ? 'Matching the wreck’s motion.'
          : 'Tap Approach or close to within 64 units at 4 u/s or less.',
    ]
    text('courseTitle', titles[i])
    text('courseTip', hints[i])
    text('contactCount', 'Flight school   /   0' + (i + 1) + ' of 04')
    text('extractRange', Math.round(speed(g.ship)) + ' u/s')
    for (const [j, el] of legs.entries()) {
      const pct = j < i ? 100 : j > i ? 0 : Math.min(100, Math.max(0, g.progress * 100))
      el.style.setProperty('--done', pct + '%')
      el.classList.toggle('here', i === j)
      el.classList.toggle('past', j < i)
    }
    const label = [
      'Start burn',
      'Cut drive',
      'Flip & burn',
      g.status === 'Docking' ? 'Docking' : 'Approach',
    ][i]
    const btn = get('approach').querySelector('span')
    if (btn.textContent !== label) btn.textContent = label
  }
  return { toggle, input, release, predict, exercise }
}
