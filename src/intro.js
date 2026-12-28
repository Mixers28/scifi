import { fleet, number, pad } from './fleet.js'
import { icon, insignia } from './icons.js'
import { renderer } from './showroom.js'

export const q = (id) => document.querySelector('#' + id)
export const button = (id, name, symbol, tag = '') =>
  `<button class="tool" id="${id}" title="${name}" aria-label="${name}">${icon(symbol)}${tag}</button>`
export const header = `<header id="top">
  <div class="wordmark">${insignia}<div>Orbital <span>Vanguard</span></div></div>
  <nav>${button('guide', 'How to play', 'book', '<span>How to play</span>')}<b></b>${button('audio', 'Mute sound', 'sound')}${button('screen', 'Full screen', 'expand')}</nav>
</header>`
export const hangar = `
<main id="hangar">
  <div id="details" aria-live="polite"></div>
  <div id="stage">
    <div id="showcase" role="img" aria-label="3D carrier view">
      <div id="figure"><img alt="" id="hero" draggable="false"><canvas id="model" hidden></canvas></div>
    </div>
    <div id="viewTools" role="group" aria-label="Inspect carrier">
      <button id="inspect">${icon('orbit', 24)}<span>Drag to rotate</span></button>
      <div id="zoom" hidden>${button('smaller', 'Zoom out', 'minus')}${button('larger', 'Zoom in', 'plus')}${button('reset', 'Reset view', 'reset')}</div>
    </div>
  </div>
  <div class="deck">
    <div id="carriers" role="group" aria-label="Choose carrier">
    ${fleet
      .map(
        (
          { name },
          i,
        ) => `<button data-index="${i}" class="shipCard" aria-label="${name}" aria-pressed="false">
      <span class="slot">${pad(i + 1)}</span><i>${icon('check', 15)}</i><img alt="" draggable="false" src="${assets['card' + i]}"><strong>${name}</strong>
    </button>`,
      )
      .join('')}
    </div>
    <div class="action">
      <button id="difficulty" title="Change mission difficulty"><span>Difficulty</span><span class="mode">${icon('left', 16)}<strong id="level">Standard</strong>${icon('right', 16)}</span></button>
      <button class="primary" id="launch">Launch mission ${icon('go', 24)}</button>
    </div>
  </div>
</main>`

export function intro({ onLaunch, sound }) {
  let index = 0,
    hard = false,
    live = null,
    dx = 0,
    dy = 0,
    zoom = 1,
    drag = null,
    available = true,
    queued = false,
    dirty = true,
    settle
  const surface = q('showcase'),
    art = q('hero'),
    fig = q('figure'),
    canvas = q('model')
  const cards = [...document.querySelectorAll('.shipCard')]
  function pick(i, first = false) {
    if (!first && i === index) {
      reset()
      return
    }
    if (!first) sound('select')
    index = (i + 4) % 4
    const m = fleet[index]
    cards.forEach((el, k) => el.setAttribute('aria-pressed', k === index))
    const stats = [
      ['shield', 'Hull integrity', number(m.hull), m.hull / 2000],
      ['crosshair', 'Firepower', m.damage * 10 + ' DPS', m.damage / 26],
      ['drone', 'Drone reload', m.cycle + ' SEC', 10 / m.cycle],
    ]
    const info = q('details')
    info.innerHTML = `<div class="eyebrow bars">Carrier select</div>
    <h1>${m.name}</h1>
    <div class="type"><span>${m.type}</span><i></i>${m.length}${index === 2 ? '+' : ''} m<i></i>${number(m.capacity)} drones</div>
    <p>${m.summary}</p>
    <div class="stats">${stats.map(([symbol, label, value, f]) => `<div class="stat">${icon(symbol, 20)}<span>${label}</span><i style="--pct:${Math.round(f * 10) * 10}%"></i><strong>${value}</strong></div>`).join('')}</div>`
    art.src = assets['hero' + index]
    art.alt = m.name + ' in low Earth orbit'
    reset()
    if (!first && !matchMedia('(prefers-reduced-motion:reduce)').matches) {
      info.animate([{ opacity: 0.25, transform: 'translateX(-9px)' }, {}], {
        duration: 230,
        easing: 'ease-out',
      })
      surface.animate([{ opacity: 0.1, transform: 'translateX(28px)' }, {}], {
        duration: 350,
        easing: 'ease-out',
      })
    }
  }
  function reset() {
    clearTimeout(settle)
    zoom = 1
    dx = dy = 0
    drag = null
    dirty = true
    surface.classList.remove('grabbing')
    art.hidden = false
    canvas.hidden = true
    q('zoom').hidden = true
    q('inspect').hidden = false
    if (!available) still(false)
    fig.classList.remove('active')
  }
  function showModel(quality) {
    const width = fig.offsetWidth * devicePixelRatio
    const w = Math.max(500, Math.min(quality ? 1650 : 1080, Math.ceil(width * (quality ? 1.45 : 1))))
    live.render(index, 'hero', dx, dy, zoom, w, Math.round((w * 1030) / 1800), quality)
  }
  function still(top) {
    art.src = assets[(top ? 'unit' : 'hero') + index]
    art.alt = fleet[index].name + (top ? ' from above' : ' in low Earth orbit')
    q('inspect').innerHTML = icon('orbit', 23) + '<span>' + (top ? 'Side view' : 'Top view') + '</span>'
    q('inspect').onclick = () => still(!top)
  }
  function unavailable() {
    available = false
    surface.style.cursor = 'default'
    reset()
    still(true)
  }
  canvas.addEventListener('webglcontextlost', unavailable)
  function update() {
    if (queued || !available) return
    queued = true
    requestAnimationFrame(() => {
      queued = false
      if (dirty && dx === 0 && dy === 0 && zoom === 1) return
      try {
        if (!live) {
          if (
            !canvas.getContext('webgl2', {
              alpha: true,
              antialias: true,
              preserveDrawingBuffer: true,
              powerPreference: 'low-power',
            })
          )
            return unavailable()
          live = renderer(canvas)
        }
        clearTimeout(settle)
        dirty = false
        showModel(false)
        settle = setTimeout(() => {
          if (!available || dirty) return
          try {
            showModel(true)
          } catch {
            showModel(false)
          }
        }, 180)
        fig.classList.add('active')
        canvas.hidden = false
        art.hidden = true
        q('zoom').hidden = false
        q('inspect').hidden = true
      } catch (err) {
        console.warn('3D inspection unavailable', err)
        unavailable()
      }
    })
  }
  surface.onpointerdown = (e) => {
    if (e.button !== 0 || !available) return
    drag = { x: e.clientX, y: e.clientY, dx, dy }
    surface.classList.add('grabbing')
    surface.setPointerCapture(e.pointerId)
  }
  surface.onpointermove = (e) => {
    if (!drag || !surface.hasPointerCapture(e.pointerId)) return
    const scale = 6 / surface.offsetWidth
    dx = drag.dx - (e.clientX - drag.x) * scale
    dy = Math.min(1.04, Math.max(-1.9, drag.dy + (e.clientY - drag.y) * scale))
    update()
  }
  surface.onlostpointercapture = () => {
    drag = null
    surface.classList.remove('grabbing')
  }
  surface.ondblclick = reset
  q('inspect').onclick = () => {
    dx = -0.54
    update()
    requestAnimationFrame(() => {
      if (available) q('smaller').focus({ preventScroll: true })
    })
  }
  const magnify = (amt) => {
    zoom = Math.max(0.64, Math.min(1.9, zoom + amt))
    update()
  }
  q('smaller').onclick = () => magnify(-0.2)
  q('larger').onclick = () => magnify(0.2)
  q('reset').onclick = reset
  canvas.onwheel = (e) => {
    e.preventDefault()
    magnify(-Math.sign(e.deltaY) * 0.1)
  }
  window.addEventListener('resize', () => {
    if (available && !dirty) update()
  })
  q('difficulty').onclick = () => {
    hard = !hard
    sound('click')
    q('level').textContent = hard ? 'Veteran' : 'Standard'
  }
  cards.forEach((card, i) => (card.onclick = () => pick(i)))
  function launch() {
    reset()
    if (live) {
      live.dispose()
      live = null
      canvas.width = canvas.height = 1
    }
    onLaunch(index, hard)
  }
  q('launch').onclick = launch
  if (!window.WebGL2RenderingContext) unavailable()
  pick(0, true)
  return {
    key: (e) => {
      if (!dirty && available) {
        if (e.key.startsWith('Arrow')) {
          e.preventDefault()
          dx += e.key === 'ArrowLeft' ? 0.24 : e.key === 'ArrowRight' ? -0.24 : 0
          dy = Math.min(
            1.04,
            Math.max(-1.9, dy + (e.key === 'ArrowUp' ? 0.18 : e.key === 'ArrowDown' ? -0.18 : 0)),
          )
          update()
          return
        }
        if (e.key === '+' || e.key === '=') magnify(0.2)
        if (e.key === '-') magnify(-0.2)
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault()
        pick(index + (e.key === 'ArrowRight' ? 1 : -1))
        if (document.activeElement?.classList.contains('shipCard')) cards[index].focus()
      }
      if (e.code === 'Enter' && document.activeElement === document.body) launch()
      if (e.key === 'Escape') reset()
      if (+e.key > 0 && +e.key <= 4) pick(+e.key - 1)
    },
  }
}
