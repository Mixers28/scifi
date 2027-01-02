import { icon, insignia } from '../../icons.js'
import { sound } from '../../sound.js'
import { airframes, weapons } from '../airframe.js'
import { audioIcons, control } from '../dashboard.js'
import { Expedition, STEP } from './expedition.js'
import { home, contacts, clamp } from './sector.js'
import { ringView } from './view.js'
import { instruments, meters, nameOf } from './instruments.js'

const btn = (key, label, art, shortcut = '', title = label) =>
  `<button type="button" data-rg="${key}" title="${title}" aria-label="${title}">${art ? icon(art, 18) : ''}<span>${label}</span>${shortcut ? `<kbd>${shortcut}</kbd>` : ''}</button>`
const cycle = (key, title) => `<div class="rgCycle">
  <button data-rg="${key}Prev" aria-label="Previous ${title}">${icon('left', 18)}</button>
  <button type="button" data-rg="view-${key}" class="rgSelection" title="View ${title}"><small>${title}</small><strong id="rg-${key}"></strong></button>
  <button data-rg="${key}Next" aria-label="Next ${title}">${icon('right', 18)}</button>
</div>`

const markup = () => `<canvas id="rg-instruments" aria-hidden="true"></canvas>
  <header class="rgHead">
    ${btn('exit', 'System map', 'left')}
    <div class="rgBrand">${insignia}<div>Orbital Vanguard <b> / </b> <em>Practice</em></div></div>
    <div>${control('audio', 'Mute sound (M)', 'sound')}${btn('help', '', 'help', '', 'Flight controls')}${btn('pause', '', 'pause', '', 'Pause flight')}</div>
  </header>
  <article class="rgBay">
    <div class="rgIntro">
      <div class="rgLocation"><i></i> Saturn <b> / </b> Cassini Division</div>
      <h1 id="rg-title"></h1>
      <p id="rg-brief"></p>
    </div>
    <div class="rgLoadout">
      ${cycle('fighter', 'Fighter')}
      <div class="rgSpecs" id="rg-specs"></div>
      ${cycle('carrier', 'Carrier')}
      <div class="rgLaunch">${btn('launch', 'Launch fighter', 'go', 'Enter')}${btn('reset', 'Reset field', 'reset')}</div>
      <p class="rgNotice">Practice flight · Your campaign stays untouched</p>
    </div>
  </article>
  <section class="rgFlight" hidden>
    <div class="rgStatus">
      <div class="rgStatusTitle"><b id="rg-ship"></b><span id="rg-health"></span></div>
      <div class="rgMeter"><i id="rg-hp"></i></div>
      <div class="rgMeter rgEnergy"><i id="rg-boost"></i></div>
      <div class="rgGauges"><span id="rg-speed"></span><span id="rg-ammo"></span></div>
    </div>
    <div class="rgHolds" id="rg-holds"></div>
    <div class="rgControls">
      <div class="rgContact">
        <div><small id="rg-nav"></small><strong id="rg-goal"></strong></div>
        ${btn('cycle', 'Next', 'right', 'T', 'Next signal')}
      </div>
      <div class="rgActions">
        ${btn('interact', 'Approach', 'target', 'F', 'Approach or interact')}
        ${btn('scan', 'Scan', 'radar', 'R')}
        ${btn('recall', 'Dock', 'base', 'L', 'Return to carrier and dock')}
      </div>
    </div>
    <div class="rgPad">
      <span>Drag to steer</span>
      ${btn('brake', 'Brake', 'minus')}${btn('boost', 'Boost', 'engine')}${btn('power', 'Thrust', 'go')}${btn('fire', 'Fire', 'crosshair')}
    </div>
    <div class="rgKeys">${[
      ['W S', 'Thrust'],
      ['A D', 'Turn'],
      ['Q E', 'Pitch'],
      ['⇧', 'Boost'],
      ['X', 'Brake'],
      ['Space', 'Fire'],
      ['H', 'Hide HUD'],
    ]
      .map(([k, t]) => `<span><kbd>${k}</kbd> ${t}</span>`)
      .join('')}</div>
    <div class="rgPrompt" id="rg-prompt" role="status"></div>
  </section>
  <div class="rgOverlay" hidden>
    <article role="dialog" aria-modal="true" aria-labelledby="rg-heading" tabindex="-1"></article>
  </div>`

const hints = `<dl>
 <dt>W / S</dt><dd>Thrust or reverse. Release to coast.</dd>
 <dt>A / D · Q / E</dt><dd>Turn and pitch, or drag on the sky to steer.</dd>
 <dt>Shift / X</dt><dd>Boost or brake. Hold the matching controls on touch.</dd>
 <dt>R / T</dt><dd>Scan the rings and cycle signals.</dd>
 <dt>F</dt><dd>Follow a signal. Steer to take over. Press again within 27 m below 16 m/s to recover it.</dd>
 <dt>Space</dt><dd>Fire when a sentry is in your sights. The guns lead moving targets. Approach quietly below 16 m/s to avoid detection.</dd>
 <dt>L</dt><dd>Return to the carrier, unload, repair and rearm.</dd>
 <dt>P / H</dt><dd>Pause or hide instruments.</dd>
</dl>`

const helpText =
  'Fly through the shattered hangar of the Caldera. Follow the distress call or scan the rings for other signals.'
const heldControls = ['power', 'brake', 'boost', 'fire']

export function intoRings(root, state, exit) {
  const g = new Expedition(state)
  root.hidden = false
  root.innerHTML = markup()
  const q = (id) => root.querySelector('#rg-' + id)
  const button = (key) => root.querySelector('[data-rg="' + key + '"]')
  const set = (id, value) => {
    const node = q(id)
    if (node.textContent !== value) node.textContent = value
  }
  const bay = root.querySelector('.rgBay'),
    hud = root.querySelector('.rgFlight')
  const overlay = root.querySelector('.rgOverlay'),
    card = overlay.firstElementChild
  const canvas = q('instruments')
  const view = ringView(root, g)
  const dials = instruments(canvas, g, view)
  let frame,
    last,
    clock = 0,
    pending = 0,
    page = '',
    previous = '',
    stick,
    prompt = '',
    until = 0,
    clean = false
  const keys = new Set(),
    pointers = new Map()
  const events = new AbortController()
  const listen = (target, name, listener) =>
    target.addEventListener(name, listener, { signal: events.signal })
  const pressed = (code) => keys.has(code) || [...pointers.values()].includes(code)
  function release() {
    keys.clear()
    pointers.clear()
    stick = null
    for (const b of root.querySelectorAll('.rgPressed')) b.classList.remove('rgPressed')
  }
  function resize() {
    view.resize()
    dials.resize()
  }
  const watch = new ResizeObserver(resize)
  watch.observe(root)
  function destroy() {
    cancelAnimationFrame(frame)
    watch.disconnect()
    events.abort()
    release()
    view.dispose()
    root.replaceChildren()
    root.hidden = true
    root.removeAttribute('data-phase')
    root.removeAttribute('data-clean')
  }
  function showBay() {
    const r = g.receipt
    const complete = g.stored.size === contacts.length
    q('title').innerHTML = !r
      ? 'Into the<br><b>Rings</b>'
      : r.lost
        ? 'Pilot<br><b>Safe</b>'
        : complete
          ? 'Home<br><b>Safe</b>'
          : 'Back on<br><b>Deck</b>'
    const items = r?.items.map((c) => c.cargo).join(' · ')
    set(
      'brief',
      !r
        ? helpText
        : r.lost
          ? 'A rescue drone brought you back. Earlier deliveries are safe. Search the field again for anything you lost.'
          : (items ? items + ' delivered. ' : '') +
            (r.hp ? 'Hull repaired. ' : '') +
            'Magazine full. ' +
            g.stored.size +
            ' of 3 recoveries complete.',
    )
    set('fighter', g.fighter.name)
    set('carrier', g.carrier.name + (g.carrierIndex ? ' · My flagship' : ' · Demo'))
    set(
      'specs',
      airframes[g.spec.frame].name + '  /  ' + weapons[g.spec.gun].name + '  /  ' + g.spec.hp + ' HP',
    )
    button('launch').querySelector('span').textContent = r ? 'Launch again' : 'Launch fighter'
    button('reset').hidden = !g.sorties
  }
  function modal(name) {
    page = name
    release()
    clean = false
    root.dataset.clean = 'false'
    overlay.hidden = !name
    for (const el of [bay, hud, root.querySelector('.rgHead')]) el.inert = !!name
    if (!name) {
      last = performance.now()
      return
    }
    const back = btn('resume', g.phase === 'bay' ? 'Back to deck' : 'Resume', 'play')
    const disabled = g.sentries.filter((s) => !s.hp).length
    const field = `<div class="rgField">${contacts.map((c) => `<div>${icon(g.stored.has(c.id) ? 'check' : g.cargo.has(c.id) ? 'salvage' : 'radar', 16)} ${nameOf(g, c)}<b>${g.stored.has(c.id) ? 'Delivered' : g.cargo.has(c.id) ? 'Aboard' : 'In field'}</b></div>`).join('')}<div>${icon('strike', 16)} Sentries<b id="rg-guards">${disabled} / ${g.sentries.length} disabled</b></div></div>`
    const cases = {
      help: ['Flight controls', hints, back],
      pause: [
        'Flight paused',
        field,
        back + btn('help', 'Controls', 'help') + btn('exit', 'End expedition', 'left'),
      ],
      exit: [
        'Leave the rings?',
        '<p>This ends the practice expedition and clears its discoveries. Your campaign is safe.</p>',
        btn('stay', 'Stay', 'left') + btn('leave', 'Leave', 'go'),
      ],
      reset: [
        'Reset the field?',
        '<p>Return every discovery and sentry to its starting position.</p>',
        btn('resume', 'Cancel', 'left') + btn('clear', 'Reset', 'reset'),
      ],
      lost: [
        'Fighter lost',
        '<p>Your escape capsule is transmitting. A rescue drone is on its way. Cargo from this flight will return to the field.</p>',
        btn('recover', 'Return to deck', 'go') + btn('leave', 'System map', 'left'),
      ],
    }
    const [title, body, actions] = cases[name]
    card.innerHTML = `<small>SATURN  /  SORTIE ${String(g.sorties).padStart(2, '0')}</small><h2 id="rg-heading">${title}</h2>${body}<footer>${actions}</footer>`
    card.focus({ preventScroll: true })
  }
  function command(key) {
    if (key === 'leave') {
      destroy()
      exit()
      return
    }
    if (key === 'exit') return g.sorties ? modal('exit') : command('leave')
    if (key === 'help') return modal('help')
    if (key === 'reset') return modal('reset')
    if (key === 'pause') return modal('pause')
    if (['resume', 'stay', 'clear', 'recover'].includes(key)) {
      if (key === 'recover') g.recover()
      if (key === 'clear') g.reset()
      modal('')
      if (g.phase === 'bay') showBay()
      return
    }
    if (page) return
    if (key.startsWith('view-')) view.preview(key === 'view-carrier')
    if (key === 'launch') {
      view.preview(false)
      release()
      g.launch()
      document.activeElement?.blur()
    }
    if (key.endsWith('Prev') || key.endsWith('Next')) {
      const part = key.slice(0, -4)
      g.select(part, key.endsWith('Next') ? 1 : -1)
      view.preview(part === 'carrier')
      showBay()
    }
    if (key === 'scan') g.scan()
    if (key === 'recall') g.recall()
    if (key === 'cycle') g.cycle()
    if (key === 'interact') g.interact()
    if (key === 'cinema') clean = !clean
  }
  function key(e) {
    if (e.altKey || e.metaKey || e.ctrlKey) return
    const code = e.code
    if (code === 'Escape' || code === 'KeyP') {
      if (e.repeat) return
      e.preventDefault()
      if (page === 'lost') command('recover')
      else if (page) command('resume')
      else if (g.phase === 'bay') command('exit')
      else command('pause')
      return
    }
    if (code === 'KeyM' || page) return
    if (code === 'KeyH' && g.active && !e.repeat) {
      command('cinema')
      return
    }
    if (code === 'Enter' && e.target?.tagName === 'BUTTON') return
    if (g.phase === 'bay') {
      if (!e.repeat && code === 'Enter') command('launch')
      if (!e.repeat && code === 'ArrowLeft') command('fighterPrev')
      if (!e.repeat && code === 'ArrowRight') command('fighterNext')
      return
    }
    if (!g.active) return
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) e.preventDefault()
    keys.add(code)
    if (e.repeat) return
    if (code === 'Space') g.fire()
    const action = { KeyF: 'interact', KeyR: 'scan', KeyT: 'cycle', KeyL: 'recall' }[code]
    if (action) command(action)
  }
  listen(window, 'keyup', (e) => keys.delete(e.code))
  listen(root, 'click', (e) => {
    const b = e.target.closest('[data-rg]')
    if (!b || b.disabled) return
    const id = b.dataset.rg
    if (heldControls.includes(id)) return
    sound('click')
    command(id)
  })
  listen(root, 'pointerdown', (e) => {
    if (page || !g.active) return
    if (clean) {
      clean = false
      return
    }
    const b = e.target.closest('button')
    const id = b?.dataset.rg
    if (b && !heldControls.includes(id)) return
    if (!b && stick) return
    e.preventDefault()
    root.setPointerCapture(e.pointerId)
    if (b) {
      if (id === 'fire') g.fire()
      pointers.set(e.pointerId, id)
      b.classList.add('rgPressed')
    } else stick = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: 0, pitch: 0 }
  })
  listen(root, 'pointermove', (e) => {
    if (stick?.id !== e.pointerId) return
    stick.yaw = clamp((e.clientX - stick.x) / 60, -1, 1)
    stick.pitch = clamp((stick.y - e.clientY) / 60, -1, 1)
  })
  function up(e) {
    if (stick?.id === e.pointerId) stick = null
    const id = pointers.get(e.pointerId)
    pointers.delete(e.pointerId)
    if (id && !pressed(id)) button(id).classList.remove('rgPressed')
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) listen(root, type, up)
  const down = (...names) => Number(names.some(pressed))
  function controls() {
    return {
      yaw: stick?.yaw || down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft'),
      pitch: stick?.pitch || down('KeyE', 'ArrowUp') - down('KeyQ', 'ArrowDown'),
      power: down('KeyW', 'power') - down('KeyS'),
      brake: down('KeyX', 'brake'),
      boost: down('ShiftLeft', 'ShiftRight', 'boost'),
      fire: down('Space', 'fire'),
    }
  }
  function refresh() {
    if (previous !== g.phase) {
      previous = root.dataset.phase = g.phase
      clean = false
      release()
      bay.hidden = g.phase !== 'bay'
      hud.hidden = !g.flying
      button('pause').hidden = !g.flying
      if (g.phase === 'bay') showBay()
      if (g.phase === 'lost') modal('lost')
    }
    for (const event of g.events) {
      sound(event.sound)
      if (event.message) {
        prompt = event.message
        until = g.time + 3.3
      }
    }
    g.events.length = 0
    if (root.dataset.clean !== String(clean)) root.dataset.clean = String(clean)
    if (!g.flying) return
    set('ship', g.fighter.name)
    set('health', g.hp + ' / ' + g.spec.hp)
    set('speed', Math.round(g.speed) + ' m/s')
    set('ammo', weapons[g.spec.gun].name + ' · ' + g.ammo)
    q('hp').style.width = (100 * g.hp) / g.spec.hp + '%'
    q('boost').style.width = 100 * g.charge + '%'
    set('holds', g.cargo.size + ' aboard  /  ' + g.stored.size + ' delivered')
    set('goal', nameOf(g, g.target) + ' · ' + meters(g.distance))
    set(
      'nav',
      g.ready
        ? 'In range'
        : g.guide
          ? 'Guidance active'
          : g.target === home
            ? 'Carrier bearing'
            : 'Signal ' + (contacts.indexOf(g.target) + 1) + ' / 3',
    )
    const act = button('interact')
    const label = g.ready ? g.target.action : g.guide ? 'Cancel' : g.target === home ? 'Dock' : 'Approach'
    if (act.getAttribute('aria-label') !== label) {
      act.querySelector('span').textContent = label
      act.setAttribute('aria-label', label)
      act.title = label
    }
    if (button('recall').hidden !== (g.target === home)) button('recall').hidden = g.target === home
    for (const b of hud.querySelectorAll('button')) {
      const disabled =
        !g.active ||
        (b.dataset.rg === 'fire' && !g.ammo) ||
        (b.dataset.rg === 'scan' && g.scanAge < 1.5) ||
        (b.dataset.rg === 'cycle' && !g.available.length)
      if (b.disabled !== disabled) b.disabled = disabled
    }
    const message =
      g.phase === 'launch'
        ? 'Launch rail · Stand by'
        : g.phase === 'dock'
          ? 'Docking · Guidance locked'
          : until > g.time
            ? prompt
            : g.threat
              ? 'Sentries tracking · Fire or evade'
              : g.ready
                ? g.target.action + ' ready'
                : !g.ammo
                  ? 'Magazine empty · Return to rearm'
                  : g.charge < 0.021
                    ? 'Release boost to recharge'
                    : ''
    set('prompt', message)
    q('prompt').hidden = !message
    root.classList.toggle('rgThreat', g.threat)
  }
  function step(now) {
    const dt = Math.min(0.1, Math.max(0, (now - (last ?? now)) / 1000))
    last = now
    if (!page) {
      clock += dt
      pending += dt
      const input = controls()
      while (pending >= STEP) {
        g.tick(input)
        pending -= STEP
      }
    }
    refresh()
    view.draw(clock)
    dials.draw(stick, clean)
    frame = requestAnimationFrame(step)
  }
  resize()
  audioIcons()
  refresh()
  frame = requestAnimationFrame(step)
  return {
    key,
    autoPause() {
      release()
      if (!page && g.flying) modal('pause')
    },
    destroy,
  }
}
