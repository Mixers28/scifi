import { icon } from './icons.js'
import { number, pad, drones, upgrades, waves } from './fleet.js'
import { button, q } from './intro.js'

export const cockpit = `<main id="battle" hidden>
 <canvas id="combat" aria-label="Defend your carrier. Hold to fire at a target or hold Space to auto-aim."></canvas>
 <div class="hud">
  <div class="health">
   <div class="shipLine">${icon('shield', 20)}<strong id="shipName"></strong><span id="hull"></span></div>
   <div class="track"><i id="hp"></i></div>
   <div id="fitted"></div>
  </div>
  <div id="wave"><span id="waveCount"></span><strong id="waveName"></strong></div>
  <div class="rightHud">
   <div class="score"><span>Score</span><strong id="points"></strong></div>
   ${button('mute', 'Mute sound', 'sound')}${button('pause', 'Pause (Esc)', 'pause')}
  </div>
 </div>
 <div id="prompt" role="status"></div>
 <div class="commandBar">
  <div id="reactor"><span id="heatLabel">Gun heat</span><div class="track"><i id="heat"></i></div><span id="temp">0%</span></div>
  <div id="orders">${drones
    .map(
      (
        d,
        i,
      ) => `<button class="order" style="--color:${d.color}" data-order="${i}" aria-label="Launch ${d.name} drones" aria-keyshortcuts="${i + 1}" title="${d.desc} [${i + 1}]">
   <i class="charge"></i><kbd>${i + 1}</kbd>${icon(d.id, 30)}<span>${d.name}<small>Ready</small></span>
   </button>`,
    )
    .join('')}</div>
 </div>
</main>`
export const overlay = `<dialog id="dialog" aria-labelledby="dialogTitle"><section id="panel"></section></dialog>`
const title = (small, big) => `<div class="eyebrow bars">${small}</div><h2 id="dialogTitle">${big}</h2>`
const primary = (id, action, ic = 'go') =>
  `<button class="primary" id="${id}">${action}${icon(ic, 22)}</button>`
const back = `<button class="secondary" id="back">Carrier select</button>`
const retry = `<button class="secondary" id="retry">${icon('reset', 18)}Restart mission</button>`
const fieldManual = () => `
 ${button('dismiss', 'Close', 'close')}${title('Orbital defense', 'How to play')}
 <p>Defend your carrier through three waves. Destroy the enemy command ship and clear its escorts.</p>
 <div class="manual">
  <div>${icon('crosshair', 25)}<p><strong>Hold and aim</strong> with your mouse or finger. Fire in short bursts to avoid overheating. Hold <kbd>Space</kbd> to fire more slowly at the nearest threat.</p></div>
  <div>${icon('drone', 25)}<p><strong>Tap a drone</strong> or press <kbd>1</kbd> – <kbd>4</kbd> to launch. Each wing works independently, then returns to reload.</p></div>
 </div>
 <div class="roles">${drones.map(({ id, name, color, desc }, i) => `<div style="--color:${color}">${icon(id, 24)}<div><strong>${i + 1} · ${name}</strong><p>${desc}</p></div></div>`).join('')}</div>
 <p>Choose a free upgrade between waves. Press <kbd>Esc</kbd> or tap pause to take a break.</p>
 ${primary('gotIt', 'Got it', 'check')}`
function summary(g, best) {
  const win = g.phase === 'victory'
  return `${title(win ? 'Orbit secured' : 'Hull breached', win ? 'Mission complete' : 'Carrier lost')}
 <p>${win ? 'You destroyed the command ship and cleared the sector.' : g.wave === 2 ? 'Try pairing recon with a strike wing to break through heavy armor.' : 'Use the jammer when enemies close in and send repair drones before the next attack.'}</p>
 <div class="results">
  <div><span>Score</span><strong>${number(g.score)}</strong></div>
  <div><span>Best</span><strong>${number(best)}</strong></div>
  <div><span>Wave</span><strong>${g.wave + 1} / 3</strong></div>
  <div><span>Kills</span><strong>${g.kills}</strong></div>
 </div>
 ${primary('retry', win ? 'Play again' : 'Retry mission', 'reset')}${back}`
}
export function dialogs(actions) {
  const d = q('dialog'),
    p = q('panel')
  let kind
  const hide = () => {
    kind = null
    d.close()
  }
  function choose(id, fn, close = true) {
    if (q(id))
      q(id).onclick = () => {
        actions.sound('click')
        if (close) hide()
        fn()
      }
  }
  const clear = () => {
    if (kind === 'pause') {
      hide()
      actions.resume()
    } else if (kind === 'manual') returnTo()
  }
  function returnTo() {
    if (actions.inMission()) show('pause', actions.current())
    else hide()
  }
  d.oncancel = (e) => {
    e.preventDefault()
    clear()
  }
  d.onclick = (e) => {
    if (e.target === d) clear()
  }
  function show(screen, g, best) {
    kind = screen
    const pause = screen === 'pause'
    p.className = screen
    if (screen === 'manual') {
      p.innerHTML = fieldManual()
      choose('dismiss', returnTo, false)
      choose('gotIt', returnTo, false)
    } else if (pause) {
      p.innerHTML = `${title('Wave ' + pad(g.wave + 1) + ' / 03', 'Mission paused')}
       <p>${g.ship.name} · ${g.hard ? 'Veteran' : 'Standard'} · ${number(Math.ceil(g.hull))} hull remaining</p>
       ${
         g.upgrades.length
           ? `<div class="installed">${g.upgrades
               .map((id) => {
                 const u = upgrades.find((item) => item.id === id)
                 return `<p>${icon(u.icon, 17)}${u.name}</p>`
               })
               .join('')}</div>`
           : ''
       }
       ${primary('resume', 'Resume', 'play')}
       <button class="secondary" id="pausedSound"></button>
       <button class="secondary" id="openGuide">${icon('book', 18)}How to play</button>${retry}${back}`
      actions.syncSound()
      choose('openGuide', () => show('manual'), false)
      choose('resume', actions.resume)
    } else if (screen === 'refit') {
      p.innerHTML = `${title('Wave ' + pad(g.wave + 1) + ' cleared', 'Choose an upgrade')}
       <p>Refit ${g.ship.name} for wave ${g.wave + 2}. Your drones will be ready to launch.</p>
       <div class="options">${g.draft
         .map((id, i) => {
           const u = upgrades.find((x) => x.id === id)
           return `<button id="upgrade-${id}">${icon(u.icon, 29)}<div><strong>${u.name}</strong><p>${u.text}</p></div>${icon('right', 19)}</button>`
         })
         .join('')}</div>
        <div class="next">Next wave &nbsp; / &nbsp; ${waves[g.wave + 1]}</div>`
      for (const id of g.draft) choose('upgrade-' + id, () => actions.refit(id))
    } else p.innerHTML = summary(g, best)
    choose('retry', actions.retry)
    choose('back', actions.back)
    if (!d.open) d.showModal()
    p.scrollTop = 0
    p.querySelector('button')?.focus({ preventScroll: true })
  }
  return { show, isOpen: () => d.open }
}
const pct = (x) => Math.min(100, Math.max(0, x)) + '%'
function value(id, content) {
  const el = q(id)
  if (el.textContent !== content) el.textContent = content
}
export function cockpitHud(launch) {
  const keys = [...document.querySelectorAll('.order')]
  let expire = 0
  keys.forEach((button, i) => (button.onclick = () => launch(i)))
  function alert(text, time = 2) {
    value('prompt', text)
    q('prompt').classList.add('show')
    expire = time
  }
  let loadout
  function update(g, dt) {
    if (loadout !== g.upgrades.join()) {
      loadout = g.upgrades.join()
      q('fitted').innerHTML = g.upgrades
        .map((id) => {
          const u = upgrades.find((item) => item.id === id)
          return `<span>${icon(u.icon, 14)}${u.name}</span>`
        })
        .join('')
    }
    if (expire > 0) {
      expire -= dt
      if (expire <= 0) q('prompt').classList.remove('show')
    }
    value('shipName', g.ship.name)
    value('hull', number(Math.ceil(g.hull)) + ' / ' + number(g.maxHull))
    value('waveCount', 'Wave ' + pad(g.wave + 1) + ' / 03')
    value('waveName', waves[g.wave])
    value('points', String(g.score).padStart(6, '0'))
    q('hp').style.width = pct((g.hull / g.maxHull) * 100)
    q('hp').classList.toggle('low', g.hull / g.maxHull < 0.32)
    q('heat').style.width = pct(g.heat)
    q('reactor').classList.toggle('hot', g.locked || g.heat >= 75)
    value('temp', pct(Math.ceil(g.heat)))
    value('heatLabel', g.locked ? 'Cooling' : 'Gun heat')
    keys.forEach((button, i) => {
      const o = g.orders[i],
        s = button.querySelector('small')
      const full = i === 1 && g.hull >= g.maxHull
      const timer =
        o.active > 0
          ? 'Active ' + Math.ceil(o.active) + 's'
          : o.cool > 0
            ? Math.ceil(o.cool) + 's'
            : full
              ? 'Hull full'
              : 'Ready'
      if (s.textContent !== timer) s.textContent = timer
      button.classList.toggle('busy', o.cool > 0 && !o.active)
      button.classList.toggle('deployed', o.active > 0)
      button.disabled = o.cool > 0
      button.style.setProperty('--pct', pct(o.cool > 0 ? 100 * (1 - o.cool / o.total) : 100))
    })
  }
  return { alert, update }
}
