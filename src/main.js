import { cloudOrigin, CloudSaves } from './sol/cloud.js'
import { solarGame } from './sol/index.js'
import { header, hangar, intro, q } from './intro.js'
import { sky } from './craft.js'
import { icon } from './icons.js'
import { Battle, STEP } from './battle.js'
import { BattleView } from './battle-view.js'
import { cockpit, overlay, dialogs, cockpitHud } from './hud.js'
import { sound, unlock, music, enabled, enableSound } from './sound.js'

q('app').innerHTML =
  `<div id="sky"><img id="space" alt="" src="${assets.earth}"><canvas id="stars"></canvas><div id="shade"></div></div>${header}${hangar}${cockpit}${overlay}`
const view = new BattleView(q('combat'))
const home = intro({ onLaunch: start, sound })
let game = null,
  paused = false,
  last = 0,
  remaining = 0,
  endWait = 0,
  touch = null
const hud = cockpitHud(order)
const dialog = dialogs({
  sound,
  syncSound: soundButtons,
  current: () => game,
  inMission: () => !!game,
  retry: () => start(game.index, game.hard),
  back,
  resume,
  refit: (id) => {
    if (game.refit(id)) {
      view.clear()
      hud.update(game, 0)
      resume()
    }
  },
})
sky(q('stars'), () => !!game)

function toggleFlight(active) {
  q('app').classList.toggle('flying', active)
  q('top').hidden = q('hangar').hidden = active
  q('battle').hidden = !active
}
function start(i, hard) {
  game = new Battle(i, hard)
  endWait = 0
  toggleFlight(true)
  view.clear()
  view.resize(game)
  hud.update(game, 0)
  resume()
}
function back() {
  game = null
  view.clear()
  toggleFlight(false)
  q('launch').focus({ preventScroll: true })
}
function release() {
  if (!game) return
  game.auto = game.firing = false
  view.cursor = false
  touch = null
}
function pause() {
  if (!game || paused || game.phase !== 'active') return
  paused = true
  release()
  dialog.show('pause', game)
}
function resume() {
  document.activeElement?.blur()
  paused = false
  last = performance.now()
  remaining = 0
}
function order(n) {
  if (!game || paused) return
  game.command(n)
}
function handleEvents() {
  for (const e of game.drain()) {
    view.event(e)
    sound(e.type, e.n)
    if (e.type === 'wave') {
      const msg =
        game.wave === 0
          ? matchMedia('(pointer:coarse)').matches
            ? 'Hold on enemies to fire  ·  Tap drones to launch'
            : 'Hold to fire  ·  1 – 4 launch drones  ·  Space auto-aim'
          : game.wave === 1
            ? 'Intercept the bombers and their missiles'
            : 'Destroy the dreadnought and its escorts'
      hud.alert(msg, game.wave === 0 ? 6 : 3.5)
    }
    if (e.type === 'arrive' && e.e.type === 'boss') {
      hud.alert('Dreadnought inbound', 2.4)
      sound('wave')
    }
    if (e.type === 'charging') hud.alert('Beam charging  ·  Deploy jammer', 2.6)
    if (e.type === 'blocked') hud.alert('Beam interrupted', 1.8)
    if (e.type === 'kill' && e.e.type === 'boss') hud.alert('Dreadnought destroyed', 2.2)
    if (e.type === 'breach' && game.hull > 0 && game.hull <= game.maxHull * 0.32)
      hud.alert('Critical hull damage', 1.4)
    if (e.type === 'full') hud.alert('Hull at full strength', 1.4)
    if (['victory', 'refit', 'defeat'].includes(e.type)) {
      release()
      endWait = e.type === 'refit' ? 0.7 : 1.25
    }
  }
}
function bestScore() {
  const key = 'ov-best-' + (game.hard ? 'veteran' : 'standard')
  let best = game.score
  try {
    best = Math.max(best, Number(localStorage.getItem(key)) || 0)
    localStorage.setItem(key, String(best))
  } catch {}
  return best
}
function frame(now) {
  requestAnimationFrame(frame)
  if (!game || paused) return
  const dt = Math.max(0, Math.min(0.09, (now - last) / 1000))
  last = now
  if (game.phase === 'active') {
    remaining += dt
    while (remaining >= STEP) {
      game.tick(STEP)
      remaining -= STEP
    }
    music(dt, game.wave)
  }
  handleEvents()
  view.draw(game, dt)
  hud.update(game, dt)
  if (game.phase !== 'active') {
    endWait -= dt
    if (endWait <= 0) {
      paused = true
      dialog.show(game.phase, game, game.phase !== 'refit' ? bestScore() : 0)
    }
  }
}
requestAnimationFrame(frame)

const canvas = q('combat')
function aim(e) {
  game.aim.x = (e.clientX - innerWidth * 0.5) / game.scale
  game.aim.y = (e.clientY - innerHeight * 0.5) / game.scale
  game.angle = Math.atan2(game.aim.y, game.aim.x)
  view.cursor = true
}
canvas.onpointerdown = (e) => {
  if (!game || game.phase !== 'active' || paused || e.button !== 0 || touch !== null) return
  touch = e.pointerId
  canvas.setPointerCapture(touch)
  game.firing = true
  game.auto = false
  aim(e)
  // Register very short taps even if pointerup occurs within the same frame.
  game.updateGun(0)
}
canvas.onpointermove = (e) => {
  if (game && !paused && (touch === null || touch === e.pointerId)) aim(e)
}
canvas.onpointerleave = () => {
  if (touch === null) view.cursor = false
}
canvas.onlostpointercapture = (e) => {
  if (game && touch === e.pointerId) {
    touch = null
    game.firing = false
    if (e.pointerType !== 'mouse') view.cursor = false
  }
}
canvas.oncontextmenu = (e) => e.preventDefault()
q('pause').onclick = pause
q('guide').onclick = () => {
  sound('click')
  dialog.show('manual')
}
function soundButtons() {
  const label = enabled ? 'Mute sound' : 'Enable sound'
  if (q('pausedSound')) {
    q('pausedSound').innerHTML = icon(enabled ? 'sound' : 'muted', 18) + label
    q('pausedSound').onclick = enableAudio
  }
  for (const id of ['audio', 'mute']) {
    const b = q(id)
    b.title = label + ' (M)'
    b.setAttribute('aria-label', label)
    b.innerHTML = icon(enabled ? 'sound' : 'muted')
    b.onclick = () => enableAudio()
  }
}
function enableAudio() {
  enableSound(!enabled)
  soundButtons()
}
soundButtons()
if (!document.fullscreenEnabled) q('screen').hidden = true
q('screen').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    q('screen').hidden = true
  }
}
document.addEventListener('fullscreenchange', () => {
  const full = !!document.fullscreenElement
  q('screen').innerHTML = icon(full ? 'shrink' : 'expand')
  q('screen').title = full ? 'Exit full screen' : 'Full screen'
  q('screen').setAttribute('aria-label', q('screen').title)
})
const campaignTab = document.createElement('button')
campaignTab.id = 'toSol'
campaignTab.className = 'tool'
campaignTab.setAttribute('aria-label', 'Back to solar campaign')
campaignTab.title = 'Back to solar campaign'
campaignTab.innerHTML = icon('system', 21) + '<span>Campaign</span>'
q('top').querySelector('nav').prepend(campaignTab)
function showHangar() {
  toggleFlight(false)
  q('sky').hidden = false
  window.dispatchEvent(new Event('resize'))
}
function hideHangar() {
  q('top').hidden = q('hangar').hidden = q('sky').hidden = true
}
let sol
function begin(cloud) {
  sol = solarGame({ cloud, skirmish: showHangar, audio: enableAudio, screen: () => q('screen').click() })
  campaignTab.onclick = () => {
    hideHangar()
    sol.show()
  }
  if (location.hash === '#skirmish') {
    q('sol').hidden = true
    showHangar()
  } else hideHangar()
}
async function signIn() {
  hideHangar()
  let storage
  try {
    storage = localStorage
  } catch {}
  const banner = document.createElement('div')
  banner.className = 'syncBoot'
  banner.innerHTML = icon('cloud', 40) + '<strong>Loading your fleet…</strong>'
  q('app').appendChild(banner)
  const cloud = new CloudSaves(undefined, storage)
  try {
    await cloud.start()
  } catch {
    banner.innerHTML =
      icon('cloud', 40) +
      '<strong>Cloud saves unavailable</strong><p>Check your connection and sign in with the same ChatGPT account. Your checkpoints have not been replaced.</p><button>Try again</button><a href="https://mixers28.github.io/scifi/">Play a separate local game</a>'
    banner.querySelector('button').onclick = () => location.reload()
    return
  }
  banner.remove()
  begin(cloud)
}
if (location.origin === cloudOrigin) signIn()
else begin()
window.addEventListener('resize', () => {
  if (game) view.resize(game)
})
window.addEventListener('blur', pause)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause()
})
document.addEventListener('pointerdown', unlock, true)
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey || ['TEXTAREA', 'INPUT', 'SELECT'].includes(e.target?.tagName))
    return
  unlock()
  // M is the builder's mirror shortcut while its modal is open.
  if (e.code === 'KeyM' && document.querySelector('#solDialog[open] .foundry')) return
  if (e.code === 'KeyM' && !e.repeat) enableAudio()
  if (!sol) return
  if (sol.active) {
    if (e.code === 'KeyM') {
      for (const b of document.querySelectorAll('#sol [data-cmd=audio]')) {
        b.innerHTML = icon(enabled ? 'sound' : 'muted', 21)
        b.title = enabled ? 'Mute sound (M)' : 'Enable sound (M)'
        b.setAttribute('aria-label', b.title)
      }
    }
    sol.key(e)
    return
  }
  if (dialog.isOpen()) {
    if (e.repeat && (e.code === 'Space' || e.code === 'Enter')) e.preventDefault()
    return
  }
  if (!game) {
    if (e.code !== 'Enter' || !e.repeat) home.key(e)
    return
  }
  if (e.code === 'Space') e.preventDefault()
  if (paused || e.repeat || game.phase !== 'active') return
  if (e.code === 'Escape' || e.code === 'KeyP') {
    e.preventDefault()
    pause()
  }
  if (e.code === 'Space') game.auto = true
  if (/^[1-4]$/.test(e.key)) order(+e.key - 1)
})
document.addEventListener('keyup', (e) => {
  if (e.code === 'Space' && game) game.auto = false
})
