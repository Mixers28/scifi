import { renderer } from '../showroom.js'
import { LiteCamera, cameraGestures } from './lite.js'
import { clamp } from './flight.js'
import { art } from './media.js'

const stage = document.createElement('canvas')
export function yardView(panel, site, pick) {
  const host = panel.querySelector('#dockScene')
  const field = panel.querySelector('#dockCanvas')
  const labels = panel.querySelector('#dockWires')
  const strip = panel.querySelector('#buildStrip'),
    phase = panel.querySelector('#buildPhase'),
    percent = panel.querySelector('#buildPercent')
  let welding = false,
    weldTime,
    build = null
  function done() {
    if (!welding) return
    welding = false
    build = null
    strip.hidden = true
    host.classList.remove('constructing')
    zoom = 1
    split = aim = from = 0
  }
  const star = panel.querySelector('.dockPlanet')
  host.style.backgroundImage =
    'linear-gradient(0deg,#02091270,#02081232),url("' + assets.world_galaxy + '")'
  const earth = site === 'earth' || site === 'l1'
  star.style.backgroundImage = 'url("' + (earth ? assets.earth : assets[art(site)]) + '")'
  star.classList.toggle('homeworld', earth)
  star.classList.toggle('ringed', site === 'saturn')
  stage.hidden = true
  field.append(stage)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let studio,
    software,
    canvas,
    raf,
    timeout,
    fit,
    slot,
    split = 0,
    aim = 0,
    start = 0,
    from = 0,
    delivery = 0,
    slide = 0,
    active = true
  let twist = 0,
    tilt = 0,
    zoom = 1
  const tags = [...host.querySelectorAll('[data-hardpoint]')]
  function pins(points) {
    if (!points) {
      labels.innerHTML = ''
      return
    }
    const { x, y, width: w, height: h } = host.getBoundingClientRect()
    const box = field.getBoundingClientRect()
    labels.setAttribute('viewBox', '0 0 ' + w + ' ' + h)
    labels.innerHTML = tags
      .map((el) => {
        const key = el.dataset.hardpoint
        const target = points[key]
        if (!target) return ''
        const r = el.getBoundingClientRect()
        const tx = r.x - x + r.width / 2
        const ty = r.y - y + r.height / 2
        const a = target.x * box.width + box.left - x
        const b = target.y * box.height + box.top - y
        if (a < 0 || a > w || b < 0 || b > h) return ''
        const top = ty < h / 2
        const m = ty + (top ? 1 : -1) * (r.height / 2 + Math.min(15, h * 0.032))
        return `<g data-pin="${key}" class="${key === slot ? 'aim' : fit[key] ? '' : 'hollow'}"><path d="M${tx} ${ty}V${m}L${a} ${b}"/><circle cx="${a}" cy="${b}" r="${key === slot ? 5.6 : 3.3}"/>${key === slot ? ' <circle class="socketPulse" cx="' + a + '" cy="' + b + '" r="10"/>' : ''}</g>`
      })
      .join('')
  }
  function lite() {
    if (!canvas) {
      canvas = document.createElement('canvas')
      field.append(canvas)
      stage.hidden = true
      done()
      software = new LiteCamera(null)
      panel.querySelector('#splitView').hidden = true
      panel.querySelector('#dockNote').textContent = '3D lite · Drag to rotate'
    }
    const dpr = Math.min(2, devicePixelRatio || 1)
    const w = (canvas.width = Math.round(field.clientWidth * dpr))
    const h = (canvas.height = Math.round(field.clientHeight * dpr))
    software.twist = twist
    software.tilt = tilt
    software.zoom = zoom
    software.inspect(canvas.getContext('2d'), fit, w, h)
    pins(null)
  }
  function paint(quality) {
    if (!active || !fit || !field.clientWidth || !field.clientHeight) return
    if (software) return lite()
    try {
      if (!studio) {
        if (
          !stage.getContext('webgl2', {
            alpha: true,
            antialias: true,
            preserveDrawingBuffer: true,
            powerPreference: 'low-power',
          })
        )
          return lite()
        studio = renderer(stage, false, true)
      }
      const scale = quality
        ? Math.min(1.63, 1520 / field.clientWidth)
        : Math.min(1.05, (welding ? 920 : 742) / field.clientWidth)
      const w = Math.round(field.clientWidth * scale),
        h = Math.round(field.clientHeight * scale)
      const offset = fit.frame === 0 ? 0.12 : 0
      const orbit = welding ? -0.36 * (1 - build) : 0
      studio.render(
        fit.frame,
        'hero',
        twist + offset + orbit,
        tilt,
        zoom * (welding ? 0.78 + 0.167 * build : 0.947),
        w,
        h,
        quality,
        split,
        0,
        false,
        fit,
        { slot, slide, build },
      )
      if (!welding) pins(studio.assembly.projectPins())
      stage.hidden = false
      field.dataset.ready = quality ? 'true' : 'false'
    } catch (e) {
      console.warn('Switching to software model', e.message)
      lite()
    }
  }
  function frame(t) {
    raf = 0
    const a = reduced.matches ? 1 : clamp((t - start) / 480, 0, 1)
    split = from + (aim - from) * (a * a * (3 - 2 * a))
    const k = reduced.matches || !delivery ? 1 : clamp((t - delivery) / 430, 0, 1)
    slide = 0.83 * (1 - k) ** 2
    if (welding) {
      weldTime ??= t
      build = clamp((t - weldTime) / 3850, 0, 1)
      if (build === 1 || reduced.matches) done()
      else {
        const i = Math.min(4, Math.floor(build * 5))
        const text = [
          'Frame assembly',
          'Fitting modules',
          'Engine alignment',
          'Welding seams',
          'Flight checks',
        ][i]
        if (phase.textContent !== text) {
          phase.textContent = text
        }
        percent.textContent = Math.floor(build * 100) + '%'
        split = 0.84 * (1 - build) ** 1.5
      }
    }
    paint(false)
    if (a < 1 || k < 1 || welding) redraw()
    else if (!software) timeout = setTimeout(() => paint(true), 285)
  }
  function redraw() {
    clearTimeout(timeout)
    field.dataset.ready = 'false'
    if (!raf && active) raf = requestAnimationFrame(frame)
  }
  function reset() {
    zoom = 1
    twist = tilt = 0
    redraw()
  }
  const control = {
    refresh: redraw,
    drag(x, y) {
      done()
      twist -= (x * 4.9) / Math.max(250, field.clientWidth)
      tilt = clamp(tilt + (y * 4.6) / Math.max(250, field.clientWidth), -1.84, 1.06)
    },
    dolly(f) {
      done()
      zoom = clamp(f * zoom, 0.56, 2.35)
    },
    pick(x, y) {
      if (welding) {
        done()
        return redraw()
      }
      if (!studio || software) return
      const p = studio.assembly
      const hit = Object.entries(p.projectPins())
        .map(([key, at]) => ({
          key,
          d: Math.hypot(x - at.x * field.clientWidth, y - at.y * field.clientHeight),
        }))
        .sort((a, b) => a.d - b.d)[0]
      if (hit?.d < 16) return pick(hit.key)
      const i = p.pick(x / field.clientWidth, y / field.clientHeight)
      const key = p.parts[i]?.socket
      if (key) pick(key)
    },
  }
  cameraGestures(
    field,
    () => control,
    () => control,
  )
  field.ondblclick = reset
  field.onkeydown = (e) => {
    if (!e.key.startsWith('Arrow')) return
    e.preventDefault()
    control.drag(
      e.key === 'ArrowRight' ? 19 : e.key === 'ArrowLeft' ? -19 : 0,
      e.key === 'ArrowUp' ? -19 : e.key === 'ArrowDown' ? 19 : 0,
    )
    redraw()
  }
  const observer = new ResizeObserver(redraw)
  observer.observe(field)
  const failure = () => {
    if (active && fit) lite()
  }
  stage.addEventListener('webglcontextlost', failure)
  return {
    update(next, which, attach) {
      done()
      fit = next
      slot = which
      if (attach) delivery = performance.now()
      else delivery = 0
      redraw()
    },
    assemble() {
      const button = panel.querySelector('#splitView')
      button.setAttribute('aria-pressed', 'false')
      button.querySelector('span').textContent = 'Explode'
      zoom = 1
      twist = tilt = aim = from = delivery = slide = split = 0
      if (software || reduced.matches) return
      welding = true
      weldTime = null
      build = 0
      host.classList.add('constructing')
      strip.hidden = false
      redraw()
    },
    view(kind) {
      done()
      if (kind === 'split') {
        from = split
        aim = aim ? 0 : 1
        start = performance.now()
        const key = panel.querySelector('#splitView')
        key.setAttribute('aria-pressed', String(!!aim))
        key.querySelector('span').textContent = aim ? 'Assemble' : 'Explode'
        zoom = 1
      } else if (kind === 'home') reset()
      else if (kind === 'in' || kind === 'out') control.dolly(kind === 'in' ? 1.22 : 1 / 1.22)
      redraw()
    },
    dispose() {
      active = false
      observer.disconnect()
      cancelAnimationFrame(raf)
      clearTimeout(timeout)
      stage.removeEventListener('webglcontextlost', failure)
      stage.remove()
      studio?.dispose()
    },
  }
}
