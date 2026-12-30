import { icon } from '../icons.js'
import { sound } from '../sound.js'
import { sites, swingBodies } from './atlas.js'
import { gate, flightRoute, date } from './campaign.js'
import { length, radius, slip, DAY } from './gravity.js'
import { plotOrbit, turnAngle } from './intercept.js'
import { OrbitRun, readyToFly } from './orbitRun.js'
import { orbitPlot, bodyName, distLabel, timeLabel, signed } from './orbitPlot.js'

const { max, min, round, abs, hypot, PI } = Math
const windows = [0, 1, 2, 3, 4, 5, 6, 7, 10, 14, 21, 30, 40, 50, 60]
const keymap = { KeyA: 'port', KeyD: 'starboard', KeyW: 'forward', KeyS: 'reverse' }
const g = (n) => Number((n / 0.00980665).toPrecision(3)) + ' g'
const speed = (n) => n.toFixed(n >= 100 ? 1 : 2) + ' km/s'
const days = (n) => (n === 0 ? 'Now' : '+' + n + ' d')
const button = (id, label, symbol, css = '', title = label) =>
  `<button type="button" class="${css}" data-orbit="${id}" title="${title}" aria-label="${title}">${symbol ? icon(symbol, 18) : ''}${label ? '<span>' + label + '</span>' : ''}</button>`
const option = (value, text, selected) =>
  `<option value="${value}"${value === selected ? ' selected' : ''}>${text}</option>`
const select = (name, title, html) =>
  `<label><span>${title}</span><select data-course="${name}" aria-label="${title}">${html}</select></label>`
const metric = (name, id, cls = '') =>
  `<div class="${cls}"><small>${name}</small><strong data-reading="${id}">—</strong></div>`
const controls = `<div class="ov-controls">
 ${button('pause', 'Pause', 'pause', '', 'Pause / resume (Space)')}
 ${button('rate', '1×', 'speed', '', 'Change playback speed (T)')}
 ${button('next', 'Next event', 'go', '', 'Advance to next event (.)')}
 </div>
 <div class="ov-helm" hidden>
 ${['port', 'forward', 'reverse', 'starboard'].map((a, i) => `<button data-stick="${a}" aria-label="${['Turn left', 'Thrust', 'Reverse', 'Turn right'][i]}"><b>${['↶', '↑', '↓', '↷'][i]}</b><span>${['A', 'W', 'S', 'D'][i]}</span></button>`).join('')}
 </div>`
const legend = `<div class="ov-legend"><span>Planned</span><span>Free fall</span><span>Brake</span></div>`
const help = `<dialog class="ov-help" aria-labelledby="navGuide"><div>
 <header><h2 id="navGuide">Flight guide</h2>${button('hideHelp', '', 'close', '', 'Close guide')}</header>
 <h3>Meet a moving target</h3>
 <p>The green diamond moves with the port. The green cross marks where you must meet it. Match both position and velocity. Drag the clock before launch to preview the run. Pinch or use + and − to zoom. Drag to pan and tap Course to reset.</p>
 <p>Under Launch delay, choose Compare dates to scan the listed departure windows. Pick a row for its arrival date, alloy cost or engine Δv. A shorter trip can demand more thrust.</p>
 <h3>Ride the gravity well</h3>
 <p>Choose a body in Gravity assist and try passing behind it, then ahead. Trailing passes usually add speed, leading passes can shed it. The green arc is unpowered. Compare speed in the primary frame with engine Δv for the entire trip. A detour can cost more than flying direct.</p>
 <p>Tap Flyby to follow the moving body at true scale. The white arrow shows velocity in the displayed frame. The blue chevron shows the bow. Tap Ship to see the heading ring. The orange arc closes as your bow swings onto the braking vector. In Course view planets and ships are enlarged. Purple dashes predict where you would go under gravity if you cut thrust now.</p>
 <h3>Flip before you brake</h3>
 <p>The ship lines up its early burns. Time holds at the orange diamond for your final flip. Press X to turn and brake, or arm the order early. The ship keeps moving as it turns. The countdown uses flight time. Playback slows near the pass and during the turn.</p>
 <h3>Try a correction</h3>
 <p>Press N to cut guidance and coast. Hold A or D to turn, W to burn and S for reverse thrust. R plots a new intercept from your actual position if there is enough time and thrust left. Space pauses, T changes speed, and the period key steps to the next event.</p>
 <h3>Campaign and practice</h3>
 <p>On the map select a reachable destination and press G or use Plot course. Local transfers include staging time. Solar transfers meet a high port near the planet, with a shuttle for moons. Travel time and alloy are charged only when you dock. Returning to the map discards an unfinished run.</p>
 <p>Flight school uses a fresh copy of your flagship. It never spends resources. Orbits are circular and coplanar, with simplified engines and dates for gameplay.</p>
 ${button('hideHelp', 'Back to navigation', 'left', 'ov-wide')}
 </div></dialog>`

function layout(practice) {
  return `<header class="ov-top">
  <div class="ov-brand">${icon('orbit', 38)}<div><small>${practice ? 'Flight school' : 'Campaign'} <i> / </i> Orbital navigation</small>
  <h1 class="ov-title"></h1></div></div>
  <div>${button('help', 'Guide', 'help', '', 'Flight guide')}${button('exit', 'System map', 'system', '', 'Return to system map')}</div>
 </header>
 <div class="ov-space">
  <canvas aria-label="Orbit plot. The green reticle is the intercept. The amber diamond marks the flip."></canvas>
  <div class="ov-view"><div>${button('course', 'Course', 'orbit')}${button('flyby', 'Flyby', 'locate')}${button('ship', 'Ship', 'ship')}</div>
   <div>${button('minus', '', 'minus', '', 'Zoom out')}${button('plus', '', 'plus', '', 'Zoom in')}</div></div>
  <div class="ov-unavailable" hidden></div>
 </div>
 <div class="ov-track">
   <div class="ov-rail"><strong class="ov-time"></strong>${legend}<span class="ov-total"></span></div>
   <div class="ov-scrub"><div class="ov-ticks"></div>
    <div class="ov-trackline"></div>
    <input type="range" aria-label="Preview flight" min="0" max="400" value="0" step="1">
   </div>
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
     ${metric('Speed', 'speed')}${metric('Gravity', 'accel')}${metric('Port range', 'range')}${metric('Relative speed', 'slip')}
     ${metric('Drive', 'power')}${metric('Δv used', 'spent')}${metric('Coasting miss', 'forecast', 'ov-purple')}${metric('Time left', 'left')}
    </div>
    <div class="ov-transfer"></div>
   </div>
   <div class="ov-report" hidden></div>
   <div class="ov-note" role="status"></div>
  </div>
  <footer class="ov-actions"></footer>
 </aside>${help}
 <dialog class="ov-help ov-windows" aria-labelledby="windowTitle"><div>
  <header><h2 id="windowTitle">Departure windows</h2>${button('endScan', '', 'close', '', 'Close comparison')}</header>
  <p aria-live="polite"></p>
  <div class="ov-dates"></div>
 </div></dialog>`
}
function timing(p, i, point) {
  const { nodes, via, pass, flip, fire, field } = p
  const f = nodes[i]
  const left = nodes[flip].t - f.t
  const turn = Math.abs(Math.round((p.yaw * 180) / Math.PI))
  const near = pass && i >= pass.entry && i < pass.exit
  const phase = near
    ? bodyName(via) + ' flyby'
    : i >= fire
      ? 'Braking burn'
      : i >= flip
        ? 'Flipping'
        : i >= p.cut
          ? 'Coasting'
          : f.ax || f.ay
            ? pass && i > pass.entry
              ? 'Exit burn'
              : pass && i > pass.entry / 2
                ? 'Approach burn'
                : 'Departure burn'
            : 'Reorienting'
  const altitude = near ? max(0, length(point, field.body(via, f.t)) - radius(via)) : 0
  return { phase, turn, left, near, altitude }
}
export function orbitalDeck(host, campaign, { selected, practice, fast, commit, exit }) {
  const state = practice
    ? { ...campaign, here: 'earth', day: 0, damage: undefined, tech: [], escort: null }
    : campaign
  const reach = (id) => practice || !gate(state, id)
  const choices = () => swingBodies(state.here, to).filter(reach)
  let to = practice ? 'l1' : selected
  const opts = { via: null, fast: !practice && fast, side: 1, altitude: 0.35, wait: 0 }
  function defaultAssist() {
    opts.via = choices().find((id) => ['luna', 'io', 'europa'].includes(id)) || null
  }
  defaultAssist()
  host.hidden = false
  host.innerHTML = layout(practice)
  const find = (q) => host.querySelector(q)
  const dom = (name) => find('.ov-' + name)
  const a = (name) => find('[data-orbit="' + name + '"]')
  const live = dom('live'),
    actions = dom('actions'),
    panel = dom('plan'),
    report = dom('report')
  const slider = find('input'),
    helpDialog = dom('help')
  const clock = dom('clock'),
    comparison = dom('windows')
  let scanning = 0
  const readings = Object.fromEntries(
    [...host.querySelectorAll('[data-reading]')].map((el) => [el.dataset.reading, el]),
  )
  const keys = new Set(),
    pointers = new Map()
  const plot = orbitPlot(find('canvas'), state, (f) => {
    readings.forecast.textContent = f.hit ? bodyName(f.hit) + ' hit' : distLabel(f.miss)
  })
  let run,
    preview = 0,
    mode = 'auto',
    rate = 1,
    lastTime = 0,
    work = 0,
    raf,
    dirty = true,
    shown = '',
    message = '',
    disposed = false
  const set = (el, str) => {
    if (el.textContent !== str) el.textContent = str
  }
  function schedule() {
    const { here } = state
    const stops = sites.map((n) => n.id)
    const optsFor = (list, selected) => list.map((id) => option(id, bodyName(id), selected)).join('')
    const q = flightRoute({ ...state, day: state.day + opts.wait }, to, opts.via)
    if (q.quick >= q.days) opts.fast = false
    const via = choices()
    dom('title').innerHTML = bodyName(here) + icon('right', 21) + bodyName(to)
    const paths = stops.filter((id) => id !== here && reach(id))
    const routeList = practice ? select('from', 'Departure', optsFor(stops, here)) : ''
    const choice = select('to', 'Destination', optsFor(paths, to))
    const boost = select(
      'fast',
      'Engine',
      option(false, 'Standard', opts.fast) +
        (q.quick < q.days ? option(true, 'Fast · ' + q.cost + ' alloy', opts.fast) : ''),
    )
    const wait = select(
      'wait',
      'Launch delay',
      windows.map((d) => option(d, days(d), opts.wait)).join('') + option('scan', 'Compare dates…'),
    )
    const swing = via.length
      ? select('via', 'Gravity assist', option(null, 'Direct', opts.via) + optsFor(via, opts.via))
      : ''
    panel.innerHTML = `<div class="ov-fields">
     ${routeList}${choice}${swing}
     ${opts.via ? select('side', 'Pass side', option(1, 'Trailing', opts.side) + option(-1, 'Leading', opts.side)) + select('altitude', 'Altitude', [0.17, 0.35, 0.6, 1.1, 2].map((alt) => option(alt, distLabel(radius(opts.via) * alt), opts.altitude)).join('')) : ''}
     ${boost}${wait}
   </div><div class="ov-estimate"></div>`
    const p = plotOrbit(state, to, opts)
    run = p ? new OrbitRun(p, practice) : null
    const estimate = dom('estimate')
    if (p) {
      const { turn } = timing(p, 0, p.initial)
      const size = p.wait + p.flight.days
      const cost = p.flight.cost ? ' · ' + p.flight.cost + ' alloy' : ''
      const frame = bodyName(p.field.root)
      const direct = p.via ? plotOrbit(state, to, { ...opts, via: null }) : null
      estimate.innerHTML = `
       ${
         p.pass
           ? `<div class="ov-gain"><span>${bodyName(p.via)} assist <small>${frame} frame</small></span>
         <strong>${signed(p.pass.gain)} <i>km/s</i></strong></div>`
           : ''
       }
       <div class="ov-lines">
       <div><span>Engine Δv</span><b class="${direct && p.dv < direct.dv ? 'good' : ''}">${speed(p.dv)}</b></div>
       ${direct ? '<div><span>Direct Δv</span><b>' + speed(direct.dv) + '</b></div>' : ''}
       <div><span>Peak thrust</span><b>${g(p.peak)}</b></div>
       <div><span>Flip · ${turn}°</span><b class="ov-orange">T+ ${timeLabel(p.nodes[p.flip].t)}</b></div>
       <div><span>Arrival · ${size} d</span><b>${date(p.endDay)}${cost}</b></div>
       </div>`
    }
    const error = dom('unavailable')
    error.hidden = !!p
    error.innerHTML = p
      ? ''
      : '<strong>Course obstructed</strong><span>Try a different altitude, launch delay or direct route.</span>'
    preview = 0
    mode = 'auto'
    slide()
    refresh(true)
  }
  // Yield to the browser between solves. Dialog closure cancels remaining
  // windows. No departure time or campaign state changes until a row is picked.
  function scan() {
    const id = ++scanning
    const list = dom('dates'),
      summary = comparison.querySelector('p')
    list.replaceChildren()
    comparison.showModal()
    comparison.scrollTop = 0
    let i = 0,
      best = null
    const next = () => {
      if (disposed || !comparison.open || id !== scanning) return
      const wait = windows[i++]
      const plan = wait === opts.wait ? run?.plan : plotOrbit(state, to, { ...opts, wait })
      const ok = plan && (practice || readyToFly(state, plan))
      const row = document.createElement('button')
      row.dataset.orbit = 'date-' + wait
      row.disabled = !ok
      row.innerHTML =
        '<span>' +
        days(wait) +
        '</span>' +
        (plan
          ? '<span>' +
            date(plan.endDay) +
            (plan.flight.cost ? '<small>' + plan.flight.cost + ' alloy</small>' : '') +
            '</span><b>' +
            speed(plan.dv) +
            '</b>'
          : '<span>Unavailable</span>')
      list.append(row)
      if (ok && (!best || plan.dv < best.dv)) {
        best?.row.classList.remove('ov-armed')
        row.classList.add('ov-armed')
        best = { dv: plan.dv, wait, row }
      }
      summary.textContent =
        i < windows.length
          ? 'Checking date ' + i + ' of ' + windows.length + '…'
          : best
            ? 'Lowest engine Δv at ' +
              (best.wait ? '+' + best.wait + ' days' : 'immediate launch') +
              '. Choose a delay to view its course. Each row shows arrival and Δv.'
            : 'No feasible launch. Change the route or engine.'
      if (i < windows.length) requestAnimationFrame(next)
    }
    requestAnimationFrame(next)
  }
  function slide() {
    const p = run?.plan
    dom('track').hidden = !p
    const b = a('flyby')
    b.hidden = !p?.pass
    if (!p) return
    const end = p.nodes.length - 1
    const pc = (i) => (100 * i) / end + '%'
    slider.max = end
    const stages = [
      [0, p.nodes[0].t ? 'Replot' : 'Launch'],
      ...(p.pass ? [[p.pass.near, bodyName(p.via) + ' pass']] : []),
      [p.flip, 'Flip'],
      [end, 'Dock'],
    ]
    dom('stages').innerHTML = stages
      .map(
        ([i, label]) =>
          `<button data-orbit="seek-${i}" style="left:${pc(i)}" ${run.status !== 'plot' ? 'disabled' : ''}>${label}</button>`,
      )
      .join('')
    dom('scrub').style.setProperty('--flip', pc(p.flip))
    dom('total').textContent = 'Flight ' + timeLabel(p.total)
  }
  function clearStick() {
    keys.clear()
    pointers.clear()
    for (const el of host.querySelectorAll('[data-stick]')) el.classList.remove('isDown')
  }
  function stick() {
    const held = new Set([...keys, ...pointers.values()])
    return {
      turn: Number(held.has('port')) - Number(held.has('starboard')),
      burn: Number(held.has('forward')) - Number(held.has('reverse')),
    }
  }
  function toggle(name, on) {
    a(name).setAttribute('aria-pressed', String(!!on))
  }
  function refresh(rewind = false) {
    dirty = true
    const p = run?.plan,
      status = run?.status || 'plot',
      before = status === 'plot'
    const result = !!run?.done
    const signature = [
      status,
      run?.manual,
      run?.armed,
      run?.i > p?.flip,
      rate,
      message,
      run?.corrections,
    ].join('|')
    if (!rewind && shown === signature) return
    shown = signature
    host.dataset.phase = status
    const paused = status === 'paused'
    const cue = status === 'cue'
    const manual = run?.manual
    const armed = run?.armed
    const after = run?.i > p?.flip
    const yaw = p ? round((abs(p.yaw) * 180) / PI) : 0
    panel.hidden = !before
    live.hidden = before || result
    report.hidden = !result
    slider.disabled = !before
    dom('controls').hidden = cue
    dom('helm').hidden = !manual || result
    let action = '',
      note = ''
    const label = before
      ? 'Plot intercept'
      : result
        ? status === 'arrived'
          ? 'Velocity matched'
          : status === 'impact'
            ? 'Surface impact'
            : 'Missed intercept'
        : cue
          ? 'Flip now'
          : manual
            ? 'Manual flight'
            : paused
              ? 'Paused'
              : 'In flight'
    set(dom('phase').firstElementChild, label)
    dom('phase').lastElementChild.textContent = plot.name
    if (before) {
      const allowed = p && (practice || readyToFly(state, p))
      note = !p
        ? 'No safe solution at these settings.'
        : !allowed
          ? 'Insufficient alloy. Choose standard thrust.'
          : practice
            ? 'Practice flight · Campaign unchanged'
            : 'Time and alloy are charged when you dock.'
      if (allowed) {
        const idle = p.flight.days * DAY - p.total
        const extra =
          idle > 60 ? timeLabel(idle) + ' staging' : p.field.root === 'sun' ? 'High port transfer' : ''
        if (extra) note = extra + ' · ' + (practice ? 'Practice only' : 'Dock to confirm')
      }
      action = button('launch', 'Launch flight', 'launch', 'ov-main', 'Launch flight')
      actions.innerHTML = action
      a('launch').disabled = !allowed
    } else if (result) {
      const won = status === 'arrived'
      report.innerHTML = `<h2>${won ? bodyName(to) : run.struck ? bodyName(run.struck) : distLabel(run.distance)}</h2>
      <p>${won ? 'The carrier reached the port and matched its velocity.' : run.struck ? 'The flight path crossed the surface. Change the burn or replot sooner.' : 'You passed the arrival window. Arm the flip before the amber marker or wait for the cue.'}</p>
      <div class="ov-lines"><div><span>Port range</span><b>${distLabel(length(run.p, run.objective))}</b></div>
      <div><span>Relative speed</span><b>${(slip(run.p, run.objective) * 1000).toFixed(2)} m/s</b></div>
      <div><span>Elapsed</span><b>${timeLabel(run.time)}</b></div>
      <div><span>Engine Δv</span><b>${speed(run.spent)}</b></div>
      ${run.gain !== null ? `<div><span>${bodyName(run.original.via)} assist</span><b class="good">${signed(run.gain)} km/s</b></div>` : ''}
      <div><span>Corrections</span><b>${run.corrections}</b></div></div>`
      const cost = run.original.flight.cost
      note =
        won && !practice
          ? 'Dock to advance ' +
            (run.original.wait + run.original.flight.days) +
            ' days' +
            (cost ? ' and spend ' + cost + ' alloy' : '') +
            '.'
          : practice
            ? 'Practice complete · Campaign unchanged'
            : 'No time or alloy spent.'
      action =
        won && !practice
          ? button('dock', 'Dock at ' + bodyName(to), 'check', 'ov-main') +
            button('reset', 'Replan', 'reset')
          : button('reset', 'Plot again', 'reset', 'ov-main') + button('exit', 'System map', 'system')
    } else {
      const pause = a('pause')
      pause.innerHTML =
        icon(paused ? 'play' : 'pause', 18) + '<span>' + (paused ? 'Resume' : 'Pause') + '</span>'
      a('rate').lastElementChild.textContent = rate + '×'
      if (cue) {
        note =
          'Time is holding. Turn ' +
          yaw +
          '° and let guidance brake for ' +
          bodyName(to) +
          '. Coasting risks a miss.'
        action =
          button('arm', 'Flip & burn', 'rotate', 'ov-main', 'Flip and burn (X)') +
          button('cut', 'Coast instead', null, '', 'Cut guidance and coast (N)')
      } else if (manual) {
        note = 'Hold to turn or thrust. Replot from your current position and speed.'
        action =
          button('replot', 'Replot', 'target', 'ov-main', 'Replot from here (R)') +
          button('reset', 'Restart', 'reset')
      } else {
        note = after
          ? 'The carrier turns under inertia, then fires its engines to match the port.'
          : armed
            ? 'Flip authorized. Guidance will turn and brake at the cue.'
            : 'Press X to arm the flip or wait for the automatic pause.'
        action = after
          ? button('cut', 'Cut guidance', 'engine', '', 'Cut guidance (N)')
          : button(
              'arm',
              armed ? 'Disarm' : 'Arm flip',
              armed ? 'check' : 'rotate',
              armed ? 'ov-armed' : 'ov-main',
              'Toggle automatic flip (X)',
            ) + button('cut', 'Coast', null, '', 'Cut guidance and coast (N)')
      }
    }
    if (!before) actions.innerHTML = action
    set(dom('note'), message || note)
    if (rewind || cue || result) dom('scroll').scrollTop = 0
    if (!before && (result || cue) && mode === 'flyby') mode = 'course'
    if (result || cue || paused) clearStick()
  }

  function render() {
    if (!run) {
      plot.draw({}, dirty)
      dirty = false
      return
    }
    const p = run.plan,
      before = run.status === 'plot'
    const i = before ? preview : run.i
    const node = p.nodes[i],
      point = before ? p.track[i] : run.p
    // Paint the rotation between two fixed physics samples. Positions,
    // velocities and the exact ignition instant are owned by OrbitRun.
    const turning = run.active && !run.manual && i >= p.flip && i < p.fire
    const face = before
      ? node.facing
      : turning
        ? run.facing + work * turnAngle(run.facing, p.nodes[i + 1].facing)
        : run.facing
    const clockPart = turning ? work * (p.nodes[i + 1].t - node.t) : 0
    if (turning) dirty = true
    const f = timing(p, i, point)
    const focus =
      p.pass &&
      (mode === 'flyby' || (mode === 'auto' && f.near && f.altitude < 1.95 * radius(p.via) + 2.95 * p.alt))
    const helm = mode === 'ship' || (mode === 'auto' && !run.manual && i >= p.flip && i <= p.fire + 12)
    if (dirty) {
      toggle('course', !focus && !helm)
      toggle('ship', helm)
      toggle('flyby', focus)
      slider.value = i
      dom('scrub').style.setProperty('--travel', (100 * i) / (p.nodes.length - 1) + '%')
      const label = before && !i ? 'Preview' : before ? 'T+' : run.status === 'paused' ? 'Hold' : 'T+'
      dom('time').textContent = label + ' ' + timeLabel(node.t + clockPart)
      if (!before && !run.done) {
        const { manual } = run
        const after = i >= p.flip,
          lit = i >= p.fire,
          cue = run.status === 'cue'
        const remaining = manual || lit ? run.remaining : after ? run.untilBurn : run.untilFlip
        set(
          clock.children[0],
          manual
            ? 'Window closes in'
            : cue
              ? 'Ignition in'
              : lit
                ? 'Intercept in'
                : after
                  ? 'Ignition in'
                  : 'Flip in',
        )
        set(clock.children[1], timeLabel(remaining - clockPart))
        set(
          clock.children[2],
          manual
            ? run.power
              ? 'Manual thrust'
              : 'Drifting'
            : cue
              ? 'Turn ' + f.turn + '° · Clock held'
              : f.phase + (f.near ? ' · ' + distLabel(f.altitude) + ' altitude' : ''),
        )
        const a = p.target(run.time)
        set(readings.speed, speed(hypot(point.vx, point.vy)))
        set(readings.accel, g(run.acceleration))
        set(readings.power, run.power ? g(run.power) : 'Off')
        set(readings.spent, speed(run.spent))
        set(readings.left, timeLabel(run.remaining - clockPart))
        set(readings.range, distLabel(length(point, a)))
        set(readings.slip, speed(slip(point, a)))
        const measured = run.gain !== null
        set(
          dom('transfer'),
          measured
            ? bodyName(run.original.via) + ' assist · ' + signed(run.gain) + ' km/s'
            : f.near
              ? bodyName(p.via) + ' flyby · ' + (manual ? 'Manual' : 'Engines off')
              : p.field.root === 'sun'
                ? 'Solar frame · High port'
                : 'Frame · ' + bodyName(p.field.root),
        )
      }
    }
    plot.draw(
      {
        run,
        index: i,
        point,
        power: before && i ? hypot(node.ax || 0, node.ay || 0) : run.power,
        facing: face,
        focus: !!focus,
        helm,
      },
      dirty,
    )
    dirty = false
  }
  function step(count) {
    const old = run.i,
      p = run.plan
    const held = stick()
    run.advance(count, held)
    if (old !== run.i) {
      if (run.status === 'cue') {
        if (mode === 'flyby') mode = 'auto'
        sound('beacon')
      } else if (run.done) sound(run.status === 'arrived' ? 'victory' : 'blocked')
      else if (!run.manual && old < p.fire && run.i >= p.fire) sound('mainDrive')
      else if (old < p.pass?.near && run.i >= p.pass.near) sound('beacon')
      refresh()
    }
  }
  function frame(timestamp) {
    const dt = lastTime ? min(0.125, (timestamp - lastTime) * 0.001) : 0
    lastTime = timestamp
    if (run?.active && !helpDialog.open) {
      const { i, plan: p } = run
      const turning = !run.manual && i >= p.flip && i < p.fire
      const hz = turning ? (p.fire - p.flip) / 2.8 : p.pass ? 49 : 23
      work += max(0, dt) * hz * (turning ? min(2, rate) : rate)
      let n = Math.floor(work)
      // Land on the flip before switching to the slower turn clock.
      if (!run.manual && i < p.flip) n = min(n, p.flip - i)
      if (n > 0) {
        work %= 1
        step(n)
      }
    }
    render()
    if (!disposed) raf = requestAnimationFrame(frame)
  }
  function nextEvent() {
    if (!run || run.done || run.status === 'plot' || run.status === 'cue') return
    if (!run.active) run.pause()
    const { i, plan: p } = run
    const next = [
      ...(p.pass ? [p.pass.entry, p.pass.near, p.pass.exit] : []),
      p.flip,
      p.fire,
      p.nodes.length - 1,
    ].find((n) => n > i)
    clearStick()
    step(next - i)
    if (run.active) run.pause()
    refresh()
  }
  function seek(i) {
    if (run?.status !== 'plot') return
    preview = min(run.plan.nodes.length - 1, max(0, round(i)))
    mode = 'auto'
    dirty = true
  }
  function autoPause() {
    clearStick()
    if (run?.active) {
      run.pause()
      refresh()
    }
  }
  function command(id) {
    if (disposed) return
    sound('click')
    if (id === 'endScan') {
      comparison.close()
      return
    }
    if (id.startsWith('date-')) {
      comparison.close()
      opts.wait = Number(id.slice(5))
      schedule()
      return
    }
    if (id === 'hideHelp') {
      helpDialog.close()
      return
    }
    if (id === 'help') {
      autoPause()
      helpDialog.showModal()
      return
    }
    if (id === 'exit') {
      exit(null)
      return
    }
    if (!run) return
    if (id.startsWith('seek-')) return seek(Number(id.slice(5)))
    if (['course', 'flyby', 'ship'].includes(id)) {
      if (id === 'flyby' && !run.plan.pass) return
      if (id === 'flyby' && run.status === 'plot') seek(run.plan.pass.near)
      mode = id
      plot.reset()
      dirty = true
      return
    }
    if (id === 'minus' || id === 'plus') return plot.scale(id === 'minus' ? 0.72 : 1 / 0.72)
    lastTime = 0
    work = 0
    message = ''
    switch (id) {
      case 'launch':
        if (run.status !== 'plot' || (!practice && !readyToFly(state, run.plan))) return
        run.launch()
        mode = 'auto'
        slide()
        rate = 1
        sound('launch')
        break
      case 'dock': {
        const arrival = run.land(campaign, commit)
        if (arrival) {
          sound('select')
          exit(arrival)
          return
        }
        message = 'Flight state changed. Return to the chart and plot again.'
        break
      }
      case 'arm':
        if (run.arm() && run.armed) sound('select')
        break
      case 'next':
        nextEvent()
        break
      case 'rate':
        rate = rate === 1 ? 4 : rate === 4 ? 12 : 1
        break
      case 'pause':
        run.pause()
        break
      case 'cut':
        run.cut()
        rate = 1
        break
      case 'replot':
        if (!run.manual || run.done) return
        if (run.replot()) {
          mode = 'course'
          slide()
          message = 'Course corrected. Resume to fly the new intercept.'
        } else message = 'Insufficient thrust or clearance. Adjust the burn or restart.'
        break
      case 'reset':
        clearStick()
        run.reset()
        rate = 1
        preview = 0
        mode = 'auto'
        slide()
        plot.reset()
        break
    }
    refresh(id === 'launch' || id === 'reset')
    if (!disposed) render()
  }
  function key(e) {
    if (helpDialog.open || comparison.open) return
    const k = e.code
    if (k === 'Escape') {
      if (run?.active) autoPause()
      else command('exit')
      return
    }
    if (keymap[k] && run && !run.done && run.status !== 'plot') {
      if (e.repeat) return
      e.preventDefault()
      run.cut()
      keys.add(keymap[k])
      rate = 1
      message = ''
      if (run.status === 'paused') run.pause()
      refresh()
      return
    }
    const id = {
      Space: 'pause',
      KeyX: 'arm',
      KeyN: 'cut',
      KeyT: 'rate',
      KeyR: 'replot',
      Period: 'next',
      KeyH: 'help',
      Equal: 'plus',
      Minus: 'minus',
      KeyF: 'flyby',
      KeyC: 'course',
      KeyV: 'ship',
    }[k]
    if (
      id &&
      ((a(id) && !a(id).closest('[hidden]')) ||
        (['arm', 'cut', 'pause'].includes(id) && run && !run.done && run.status !== 'plot'))
    ) {
      if (k === 'Space' && run?.status === 'cue' && document.activeElement?.closest('button')) return
      e.preventDefault()
      if (!e.repeat) command(id)
    }
  }
  host.onclick = (e) => {
    const el = e.target.closest('button[data-orbit]')
    if (el && !el.disabled) command(el.dataset.orbit)
  }
  host.onchange = (e) => {
    const sel = e.target
    const id = sel.dataset.course,
      value = sel.value
    if (!id || (run && run.status !== 'plot')) return
    if (id === 'wait' && value === 'scan') {
      sel.value = opts.wait
      scan()
      return
    }
    if (id === 'from') {
      state.here = value
      to =
        {
          earth: 'l1',
          jupiter: 'europa',
          mars: 'phobos',
          saturn: 'titan',
          uranus: 'miranda',
          neptune: 'triton',
        }[value] || 'earth'
      defaultAssist()
    } else if (id === 'to') {
      to = value
      defaultAssist()
    } else if (id === 'via') opts.via = value === 'null' ? null : value
    else if (id === 'fast') opts.fast = value === 'true'
    else opts[id] = Number(value)
    sound('select')
    schedule()
  }
  slider.oninput = () => seek(Number(slider.value))
  slider.onchange = () => slider.blur()
  const helm = dom('helm')
  helm.onpointerdown = (e) => {
    const el = e.target.closest('[data-stick]')
    if (!el || !run?.manual) return
    e.preventDefault()
    el.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, el.dataset.stick)
    el.classList.add('isDown')
    if (run.status === 'paused') {
      message = ''
      run.pause()
      refresh()
    }
  }
  helm.onlostpointercapture = (e) => {
    pointers.delete(e.pointerId)
    e.target.closest('[data-stick]')?.classList.remove('isDown')
  }
  const up = (e) => keys.delete(keymap[e.code])
  document.addEventListener('keyup', up)
  schedule()
  render()
  raf = requestAnimationFrame(frame)
  return {
    key,
    autoPause,
    destroy() {
      disposed = true
      cancelAnimationFrame(raf)
      clearStick()
      plot.dispose()
      document.removeEventListener('keyup', up)
      host.onchange = host.onclick = null
      host.hidden = true
      host.replaceChildren()
    },
  }
}
