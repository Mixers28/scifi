import { Projection, clampView } from './projection.js'
import { clearHandles } from './handles.js'
import { forge3D } from './forge3d.js'
import { axes, positionId, available, faces, atCell, mirrorCell, coreId, pitch } from './grid.js'
import { art } from './media.js'
import { icon } from '../icons.js'
const { min, max, PI, hypot } = Math

// A port button remains accessible even when a neighboring part obscures it.
// Dragging exposes the free faces of the whole ship. A tap keeps the work
// area clear by showing only the free faces of the selected piece.
export function snapView(panel, draft, seed, events) {
  const q = (k) => panel.querySelector('#' + k)
  const area = q('snapStage'),
    frame = q('snapScene'),
    overlay = q('snapGuides'),
    handles = q('snapHandles')
  const guidance = q('snapHint'),
    floating = q('snapDrag')
  const compactStage = matchMedia('(max-height: 570px) and (min-width: 520px)')
  const corners = frame.querySelectorAll('.sfSceneInfo > *, .sfZoom')
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const proj = new Projection()
  const params = seed?.camera
  if (params) Object.assign(proj, params)
  const site = draft.s.here,
    earth = site === 'earth' || site === 'l1'
  frame.style.backgroundImage =
    'linear-gradient(5deg,#0108196b,#00040a2e),url("' + assets.world_galaxy + '")'
  const planet = frame.querySelector('.dockPlanet')
  planet.style.backgroundImage = 'url("' + (earth ? assets.earth : assets[art(site)]) + '")'
  planet.classList.toggle('homeworld', earth)
  planet.classList.toggle('ringed', site === 'saturn')
  let gl,
    backup,
    frameRequest = 0,
    active = true,
    paused = false,
    drag = null,
    hot = null,
    delivery = null,
    weld = 0,
    clean = false
  let scale = 1,
    lastPorts = '',
    data = [],
    all = [],
    markers = [],
    muteClick = false
  const pointers = new Map(),
    controller = new AbortController()
  const listen = (el, type, fn, options = {}) =>
    el.addEventListener(type, fn, { signal: controller.signal, ...options })
  const ctx = overlay.getContext('2d')
  function lite() {
    gl?.dispose()
    gl = null
    if (!backup) {
      backup = document.createElement('canvas')
      backup.className = 'snapRender'
      area.prepend(backup)
      frame.classList.add('software')
      proj.explode = 0
      q('snapSplit').hidden = true
    }
    schedule()
  }
  try {
    gl = forge3D(area, lite)
  } catch (e) {
    console.warn('Switching to canvas', e.message)
  }
  if (!gl) lite()
  function stopBuild() {
    if (!weld) return
    weld = 0
    q('snapConstruction').hidden = true
    frame.classList.remove('welding')
    gl?.mark()
    schedule()
  }
  function startBuild() {
    if (motion.matches) return
    home()
    weld = performance.now()
    q('snapConstruction').hidden = false
    frame.classList.add('welding')
    schedule()
  }
  const local = (e) => {
    const r = area.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const inside = (p) => p.x >= 0 && p.y >= 0 && p.x <= proj.w && p.y <= proj.h
  function schedule() {
    if (!active || frameRequest) return
    frameRequest = requestAnimationFrame(draw)
  }
  let moving = false,
    previous = 0,
    missed = 0,
    settle
  function cameraMoved() {
    moving = true
    schedule()
  }
  function resetHover() {
    hot = null
    q('snapPreview').hidden = true
    handles.querySelector('.hover')?.classList.remove('hover')
  }
  function prepare(target, mode = drag?.kind, source = drag?.id) {
    if (!target) {
      if (hot) {
        resetHover()
        schedule()
      }
      return
    }
    const action = mode === 'part' || draft.move
    const past = source ?? draft.active
    const stamp = [mode, positionId(target), target.d, past, draft.tool].join('/')
    if (hot?.stamp === stamp) return
    const change = draft.candidate(target, action, past)
    const result = change.cells
    const piece = result
      ? atCell(result, positionId(target))
      : { ...target, k: action ? atCell(draft.cells, past).k : draft.item }
    const added = [piece]
    if (draft.mirror && piece.z) added.push(mirrorCell(piece))
    const { warning, alloy, cores, power } = draft.preview(change)
    const bad = !!(change.error || warning)
    hot = { target, cells: result || draft.cells, parts: added, change, bad, stamp }
    const label = q('snapPreview')
    const price = alloy
      ? ' · ' + alloy + ' alloy' + (cores ? ' + ' + cores + ' core' + (cores > 1 ? 's' : '') : '')
      : ''
    const bus = power ? ' · ' + (power > 0 ? '+' : '') + power + ' power' : ''
    const what = (action ? 'Move ' : 'Add ') + events.name(piece.k) + (added.length > 1 ? ' ×2' : '')
    label.textContent =
      change.error || what + ' · ' + (warning || faces[target.d] + (proj.w > 620 ? price + bus : ''))
    label.classList.toggle('warn', bad)
    label.hidden = false
    handles.querySelector('.hover')?.classList.remove('hover')
    handles.querySelector('[data-side="' + target.d + '"]')?.classList.add('hover')
    schedule()
  }
  function stageMarkers() {
    const ports = draft.ports
    const key = draft.host + '/' + ports.map((p) => p.d).join()
    if (lastPorts !== key) {
      const focused = handles.contains(document.activeElement) ? document.activeElement.dataset.side : null
      lastPorts = key
      handles.innerHTML = ports
        .map(
          (p) =>
            `<button type="button" data-side="${p.d}" class="snapPoint">${icon('plus', 16)}<span>${faces[p.d]}</span></button>`,
        )
        .join('')
      if (focused)
        (handles.querySelector('[data-side="' + focused + '"]') || area).focus({ preventScroll: true })
    }
    const w = proj.w,
      h = proj.h,
      compact = w < 620 || h < 330
    const center = proj.project(draft.anchor)
    const size = compact ? 34 : 43
    data = []
    markers = proj.sockets(draft, size)
    if (markers.length) {
      const pos = compactStage.matches && area.getBoundingClientRect()
      const obstacles = pos
        ? Array.from(corners, (el) => {
            const b = el.getBoundingClientRect()
            return {
              left: b.left - pos.left,
              right: b.right - pos.left,
              top: b.top - pos.top,
              bottom: b.bottom - pos.top,
            }
          })
        : []
      const radius = parseFloat(getComputedStyle(frame).getPropertyValue('--port')) / 2
      clearHandles(markers, center, w, h, radius, obstacles)
    }
    for (const [i, node] of Array.from(handles.children).entries()) {
      const { x, y, point, port } = markers[i],
        d = port.d
      node.style.left = x + 'px'
      node.style.top = y + 'px'
      node.classList.toggle('above', y > h - 46)
      node.classList.toggle('rear', point.depth > center.depth)
      node.setAttribute(
        'aria-label',
        (draft.move ? 'Move ' : 'Snap ') + events.name(draft.item) + ' · ' + faces[d],
      )
      node.title = node.getAttribute('aria-label')
      data.push({ x, y, port })
    }
  }
  function nearest(p) {
    if (!inside(p)) return
    let score = Infinity,
      target
    for (const spot of [...data, ...all]) {
      const d = hypot(p.x - spot.x, p.y - spot.y)
      if (d > max(32, min(58, ((proj.f * pitch) / proj.range) * 0.56))) continue
      if (d < score) {
        score = d
        target = spot.port
      }
    }
    return target
  }
  function line(a, b, color, dash = [], width = 1) {
    if (a.behind || b.behind) return
    ctx.setLineDash(dash)
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
    ctx.stroke()
  }
  function dot(p, r, tint, fill) {
    if (p.behind) return
    ctx.beginPath()
    ctx.arc(p.x, p.y, r, 0, 2 * PI)
    if (fill) {
      ctx.fillStyle = fill
      ctx.fill()
    }
    ctx.strokeStyle = tint
    ctx.lineWidth = 1.4
    ctx.setLineDash([])
    ctx.stroke()
  }
  function lattice() {
    const p = proj,
      c = p.span.center
    const bottom = c[1] - p.span.size[1] / 2 - 0.25
    const r = max(4, Math.ceil(p.span.length * 0.86))
    const offset = [Math.round(c[0]), Math.round(c[2])]
    const point = (x, z) => p.project({ x: offset[0] + x, y: bottom, z: offset[1] + z })
    for (let i = -r; i <= r; i++) {
      const opa = 0.16 * (1 - Math.abs(i) / (r + 1))
      const tint = 'rgba(112,196,241,' + opa + ')'
      line(point(-r, i), point(r, i), tint)
      line(point(i, -r), point(i, r), tint)
    }
    // A fixed, labelled axis cue remains visible while the camera turns.
    const at = { x: proj.w > 520 ? 59 : 35, y: proj.h - (proj.w > 520 ? 49 : 33) }
    const center = proj.rig.project(proj.target)
    const len = proj.w > 520 ? 28 : 20
    for (const [d, label, tint] of [
      [0, 'BOW', '#ffa051'],
      [2, 'UP', '#96dcff'],
      [4, 'P', '#82dec1'],
    ]) {
      const [x, y, z] = axes[d]
      const end = proj.rig.project({ x: proj.target.x + x, y: proj.target.y + z, z: proj.target.z + y })
      const b = {
        x: at.x + ((end.x - center.x) * len) / center.k,
        y: at.y + ((end.y - center.y) * len) / center.k,
      }
      line(at, b, tint, [], 1.6)
      dot(b, 1.72, tint, tint)
      if (hypot(at.x - b.x, at.y - b.y) < 5) continue
      ctx.font = '600 ' + (proj.w > 520 ? 10 : 9) + 'px Plex,monospace'
      ctx.textAlign = 'center'
      ctx.fillStyle = tint
      ctx.fillText(label, b.x, b.y + (b.y > at.y ? 13 : -6))
    }
    dot(at, 3, '#acd1ed', '#0b2235')
  }
  function guides() {
    const sel = proj.project(draft.anchor)
    if (!gl || draft.active !== draft.host) {
      const r = sel.k * pitch * 0.51
      dot(sel, r, '#95f5ff')
    }
    if (events.balance()) {
      const { engines, guns, bays, center } = draft.stats.grid
      const [x, y, z] = center
      const cp = proj.project({ x, y, z })
      dot(cp, 7, '#ffc763', '#17151ec4')
      line({ x: cp.x - 11, y: cp.y }, { x: cp.x + 11, y: cp.y }, '#ffb451')
      line({ x: cp.x, y: cp.y - 11 }, { x: cp.x, y: cp.y + 11 }, '#ffb451')
      for (const [list, tint, dash] of [
        [engines, '#84dcff', [6, 3]],
        [guns, '#ff9a54', []],
        [bays, '#72ffba', [2, 3]],
      ]) {
        for (const e of list) {
          const [x, y, z] = axes[e.d % 6]
          const scale = clampView(132 / (pitch * cp.k), 1.18, 2.7)
          const s = proj.project(e),
            end = proj.project({ x: e.x + x * scale, y: e.y + y * scale, z: e.z + z * scale })
          if (s.behind || end.behind) continue
          const a = Math.atan2(end.y - s.y, end.x - s.x)
          line(s, end, '#031322aa', [], 3.4)
          line(s, end, tint, dash, 1.8)
          for (const sign of [-1, 1]) {
            const b = a + sign * 0.55
            line(end, { x: end.x - 8 * Math.cos(b), y: end.y - 8 * Math.sin(b) }, tint, [], 2)
          }
        }
      }
    }
    if (isDropping()) {
      for (const p of all) dot(p, 5, '#66ffffaf', '#144067cb')
    } else {
      for (const p of markers) {
        const dx = p.x - sel.x,
          dy = p.y - sel.y
        const f = max(0, 1 - 14 / (hypot(dx, dy) || 1))
        line(
          { x: sel.x + dx * 0.43, y: sel.y + dy * 0.43 },
          { x: sel.x + dx * f, y: sel.y + dy * f },
          hot?.target.d === p.port.d ? '#ff9837' : '#9cecff98',
          [3, 4],
          1.2,
        )
      }
    }
    if (hot)
      for (const c of hot.parts) {
        const p = proj.project(c)
        dot(p, isDropping() ? 14 : 22, hot.bad ? '#fd7d5a' : '#71f9ff', gl ? '#4bfeff12' : '#41bada50')
      }
    for (const issue of draft.bill.issues || []) {
      const p = proj.project(draft.lookup.get(issue.at))
      dot(p, 8, '#ff795c', '#411d19')
      ctx.font = 'bold 12px Space,sans-serif'
      ctx.fillStyle = '#ffbe95'
      ctx.textAlign = 'center'
      ctx.fillText('!', p.x, p.y + 4)
    }
  }
  const isDropping = () => drag?.moved && (drag.kind === 'palette' || drag.kind === 'part')
  function draw(now) {
    frameRequest = 0
    if (!active || paused) return
    const w = area.clientWidth,
      h = area.clientHeight
    if (!w || !h) return
    proj.set(w, h, draft.cells, w > 600 ? 10 : 8)
    scale = min(devicePixelRatio || 1, 2)
    const width = Math.round(w * scale),
      height = Math.round(h * scale)
    if (overlay.width !== width || overlay.height !== height) {
      overlay.width = width
      overlay.height = height
    }
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    ctx.clearRect(0, 0, w, h)
    // Watch consecutive camera frames rather than identifying hardware.
    // A one-off slow shader compile should never lower the resting quality.
    if (moving && previous && now - previous > 35 && now - previous < 1200) missed++
    previous = moving ? now : 0
    const fast = gl && moving && !weld && missed >= 2
    if (fast) {
      clearTimeout(settle)
      settle = setTimeout(() => schedule(), 210)
    }
    frame.classList.toggle('navigating', !!fast)
    moving = false
    const branch = events.stress() && !clean && !weld ? draft.risks.get(draft.active) : null
    const options = { selected: !clean, hot, fast, branch }
    if (weld) {
      const t = clampView((now - weld) / 3400, 0, 1)
      options.progress = t
      q('snapProgress').textContent =
        (t < 0.32 ? 'Weld frame' : t < 0.78 ? 'Attach modules' : 'Pressure test') +
        ' · ' +
        Math.round(t * 100) +
        '%'
      if (t >= 1) stopBuild()
      else schedule()
    }
    if (delivery) {
      const f = clampView((now - delivery.time) / 260, 0, 1)
      delivery.amount = 1 - (1 - f) ** 3
      options.delivery = delivery
      if (f >= 1) delivery = null
      else schedule()
    }
    if (gl)
      try {
        gl.draw(draft, proj, options)
      } catch (e) {
        console.warn('Using canvas', e.message)
        lite()
      }
    if (!gl) {
      if (backup.width !== width || backup.height !== height) {
        backup.width = width
        backup.height = height
      }
      const b = backup.getContext('2d')
      b.setTransform(scale, 0, 0, scale, 0, 0)
      b.clearRect(0, 0, w, h)
      proj.lite(b, draft.model, draft.cells, weld ? 0.36 + 0.64 * options.progress : 1)
    }
    if (!clean && !weld) {
      stageMarkers()
      all = isDropping()
        ? available(draft.cells)
            .map((port) => ({ ...proj.project(port), port }))
            .filter((p) => inside(p) && !p.behind)
        : []
      lattice()
      guides()
      if (events.stress() && !isDropping()) {
        ctx.save()
        ctx.font = 'bold 12px Oxanium, sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        if (branch) {
          for (const c of branch) {
            const p = proj.project(c)
            dot(p, 4.4, '#ffd597', '#fc853b')
          }
        }
        for (const [id, list] of draft.risks) {
          if (branch && id !== draft.active) continue
          const p = proj.project(draft.lookup.get(id))
          if (p.behind) continue
          dot(p, list.length > 9 ? 13 : 10.5, '#ffb479', '#351705e8')
          ctx.fillStyle = '#ffd399'
          ctx.fillText(String(list.length), p.x, p.y)
        }
        ctx.restore()
      }
    }
    handles.hidden = !!(clean || weld || isDropping())
    area.classList.toggle('dropping', !!isDropping())
    guidance.textContent =
      draft.full && !clean
        ? 'Hull full · Move, swap or remove a part'
        : !draft.ports.length && !clean
          ? 'Select another part to reveal more ports'
          : clean
            ? 'Drag to orbit · Scroll to zoom'
            : draft.move
              ? 'Move ' + events.name(draft.item) + ' · Pick a part, then +'
              : 'Choose + to snap ' + events.name(draft.tool)
    if (!clean && !draft.move && (draft.kind === 'bay' || draft.selection.port)) {
      guidance.textContent = draft.selection.port
        ? 'Flight deck · Edit or test this port'
        : 'Flight deck · Fit inside the hull'
    }
    if (events.stress() && !clean) {
      guidance.textContent = branch
        ? 'Losing this part releases ' + branch.length + ' more'
        : draft.active === coreId
          ? draft.risks.size
            ? w > 530
              ? 'Select a number to see what detaches'
              : 'Select a numbered joint'
            : 'No single support failures'
          : 'No other parts detach'
      guidance.classList.add('sfRisk')
    } else guidance.classList.remove('sfRisk')
    if (events.balance() && !clean && w > 590)
      guidance.innerHTML =
        '<span style="color:#ffc763">⊕ Mass center</span>　<span style="color:#84dcff">– – Exhaust</span>　<span style="color:#ff9a54">→ Gun</span>　<span style="color:#72ffba">··· Bay</span>'
    q('snapZoom').textContent = Math.round(proj.zoom * 100) + '%'
    frame.dataset.renderer = gl ? 'webgl' : 'canvas'
  }
  function pick(p) {
    if (events.stress() && !draft.risks.has(draft.active)) {
      let id = null,
        best = 16
      for (const [candidate] of draft.risks) {
        const v = proj.project(draft.lookup.get(candidate))
        const d = hypot(v.x - p.x, v.y - p.y)
        if (!v.behind && d < best) {
          id = candidate
          best = d
        }
      }
      if (id != null) return id
    }
    return gl ? gl.pick(p.x, p.y, proj.w, proj.h) : proj.pick(p.x, p.y)
  }
  function home() {
    proj.reset()
    resetHover()
    gl?.mark()
    setClean(false)
    q('snapSplit').setAttribute('aria-pressed', false)
    schedule()
  }
  function setClean(mode) {
    clean = mode
    resetHover()
    frame.classList.toggle('inspectMode', clean)
    q('snapClean').setAttribute('aria-pressed', clean)
    schedule()
  }
  function setView(op) {
    resetHover()
    if (op === 'home') home()
    if (op === 'in' || op === 'out') proj.dolly(op === 'in' ? 1.21 : 1 / 1.21)
    if (op === 'split' && gl) {
      proj.explode = 1 - proj.explode
      gl.mark()
      q('snapSplit').setAttribute('aria-pressed', !!proj.explode)
    }
    if (op === 'clean') setClean(!clean)
    if (op === 'edit') setClean(false)
    if (op === 'top' || op === 'side' || op === 'front') {
      proj.yaw = op === 'front' ? -PI / 2 : 0
      proj.tilt = op === 'top' ? 1.561 : 0
      proj.dx = proj.dy = 0
      proj.zoom = 1
    }
    if (op === 'focus') {
      const p = proj.project(draft.anchor)
      proj.dy += proj.h * 0.5 - p.y
      proj.dx += proj.w * 0.5 - p.x
    }
    schedule()
  }
  function span() {
    const [a, b] = pointers.values()
    return hypot(a.x - b.x, a.y - b.y) || 1
  }
  function capture(e) {
    try {
      panel.setPointerCapture(e.pointerId)
    } catch {}
  }
  function down(e) {
    const item = e.target.closest('[data-tool]')
    const canvas = area.contains(e.target)
    const handle = e.target.closest('[data-side]')
    if ((!item && !canvas) || e.button > 2 || handle || events.overlay()) return
    muteClick = false
    if (weld) stopBuild()
    const p = local(e)
    pointers.set(e.pointerId, p)
    if (pointers.size > 1) {
      drag = { kind: 'pinch', last: span(), zoom: proj.zoom, moved: true }
      resetHover()
      capture(e)
      return
    }
    if (item) {
      if (e.pointerType === 'mouse') e.preventDefault()
      // Capture only after crossing the drag threshold. Keyboard dispatch
      // and un-dragged taps still reach the card's native click handler.
      drag = { kind: 'palette', k: item.dataset.tool, p, start: p, pointer: e.pointerId }
      return
    }
    const id = clean ? null : pick(p)
    const kind = e.button !== 0 || e.shiftKey ? 'pan' : id && id !== coreId ? 'part' : 'rotate'
    drag = { kind, p, start: p, id, pointer: e.pointerId }
    area.focus({ preventScroll: true })
    capture(e)
  }
  function move(e) {
    if (!drag) {
      const handle = e.target.closest('[data-side]')
      if (handle && e.pointerType === 'mouse')
        prepare(draft.ports.find((v) => v.d === +handle.dataset.side))
      else if (hot) prepare(null)
      return
    }
    if (!pointers.has(e.pointerId)) return
    const p = local(e)
    pointers.set(e.pointerId, p)
    if (drag.kind === 'pinch') {
      if (pointers.size > 1) {
        proj.zoom = clampView((drag.zoom * span()) / drag.last, 0.45, 5)
        cameraMoved()
      }
      return
    }
    if (!drag.moved) {
      if (hypot(p.x - drag.start.x, p.y - drag.start.y) < (e.pointerType === 'touch' ? 9 : 5)) return
      drag.moved = true
      capture(e)
      if (isDropping()) {
        if (drag.kind === 'palette') events.tool(drag.k, true)
        // Keep the destination handles where they were at pointer-down.
        // A miss must leave both the selection and the draft untouched.
        resetHover()
        setClean(false)
        floating.textContent = events.name(drag.k || draft.lookup.get(drag.id).k)
        floating.hidden = false
        all = available(draft.cells)
          .map((port) => ({ ...proj.project(port), port }))
          .filter((p) => inside(p) && !p.behind)
      }
    }
    const dx = p.x - drag.p.x,
      dy = p.y - drag.p.y
    drag.p = p
    if (isDropping()) {
      floating.style.left = clampView(e.clientX + 12, 0, innerWidth - floating.offsetWidth - 4) + 'px'
      floating.style.top = max(6, e.clientY - 42) + 'px'
      prepare(nearest(p))
    } else if (drag.kind === 'pan') {
      proj.dx = clampView(proj.dx + dx, -proj.w * 2, proj.w * 2)
      proj.dy = clampView(proj.dy + dy, -proj.h * 2, proj.h * 2)
    } else proj.rotate(dx, dy)
    if (isDropping()) schedule()
    else cameraMoved()
  }
  function release(e) {
    if (!pointers.has(e.pointerId)) return
    pointers.delete(e.pointerId)
    if (!drag) return
    const p = local(e)
    const info = drag,
      drop = isDropping()
    drag = null
    floating.hidden = true
    resetHover()
    schedule()
    if (e.type !== 'pointerup') return
    if (info.moved) {
      muteClick = true
      setTimeout(() => {
        muteClick = false
      }, 0)
      if (drop) {
        const t = nearest(p)
        if (t) events.drop(t, info.kind === 'part', info.id)
        else events.miss()
      }
    } else if (info.kind !== 'palette' && info.id) events.select(info.id)
  }
  listen(panel, 'pointerdown', down)
  listen(panel, 'selectstart', (e) => {
    if (!e.target.closest('input')) e.preventDefault()
  })
  listen(window, 'pointermove', move)
  listen(window, 'pointerup', release)
  listen(window, 'pointercancel', release)
  listen(
    panel,
    'click',
    (e) => {
      if (muteClick) {
        e.stopImmediatePropagation()
        e.preventDefault()
      }
    },
    { capture: true },
  )
  listen(area, 'contextmenu', (e) => e.preventDefault())
  listen(
    area,
    'wheel',
    (e) => {
      e.preventDefault()
      resetHover()
      proj.dolly(Math.exp(-clampView(e.deltaY, -140, 140) * 0.00165))
      cameraMoved()
    },
    { passive: false },
  )
  listen(area, 'keydown', (e) => {
    if (!e.key.startsWith('Arrow')) return
    e.preventDefault()
    proj.rotate({ ArrowLeft: -18, ArrowRight: 18 }[e.key] || 0, { ArrowUp: 15, ArrowDown: -15 }[e.key] || 0)
    cameraMoved()
  })
  listen(handles, 'pointerleave', () => {
    if (!isDropping()) prepare(null)
  })
  const observer = new ResizeObserver(() => schedule())
  observer.observe(area)
  schedule()
  return {
    view: setView,
    // The inspection window borrows the yard's WebGL canvas until it closes.
    pause() {
      stopBuild()
      paused = true
      delivery = null
    },
    resume() {
      gl?.restoreCanvas()
      paused = false
      schedule()
    },
    refresh(target, original) {
      resetHover()
      stopBuild()
      if (target && !motion.matches) {
        const ids = [positionId(target)]
        if (draft.mirror && target.z) ids.push(positionId(mirrorCell(target)))
        let start
        if (original && gl) {
          const prev = gl.positions
          if (prev.get(original)) start = new Map([[ids[0], prev.get(original)]])
        }
        delivery = { time: performance.now(), ids, dir: target.d, start }
      }
      if (target || draft.move) setClean(false)
      schedule()
    },
    get camera() {
      const { dx, dy, yaw, tilt, zoom } = proj
      return { dx, dy, yaw, tilt, zoom }
    },
    get building() {
      return !!weld
    },
    stopBuild,
    startBuild,
    dispose() {
      active = false
      clearTimeout(settle)
      cancelAnimationFrame(frameRequest)
      observer.disconnect()
      controller.abort()
      gl?.dispose()
      gl = null
    },
  }
}
