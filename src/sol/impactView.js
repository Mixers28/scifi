// Shared damage test controls. The simulation is disposable and never
// enters either game's save. WebGL and Canvas share the selection logic.
import { Vector3, Euler, Quaternion } from 'three'
import { scope } from './scope.js'
import { released, positionId } from './grid.js'
import { impactTest } from './impact.js'

export function impactView(el, tech, onChange, onFire) {
  let test, subject, selected, design, initial
  let branch = new Set(),
    animation = 0,
    clock = 0
  const fragments = new Map()
  const view = scope(el('dockModel'), focusPart, paintHit)
  function status(message) {
    el('dockStatus').textContent = message
  }
  function focusPart(q) {
    if (!q || q.lost) return
    selected = q
    el('mount').value = String(q.i)
    branch = new Set(released(subject.sections, q.i))
    view.select(q.i)
    el('testHit').disabled = !q.i
    const n = branch.size
    status(
      !q.i
        ? 'The command core anchors the hull. Select a different module.'
        : q.max +
            ' HP · ' +
            (n
              ? 'Breaking this joint releases ' + n + ' more' + (view.isGL ? ' (orange).' : '.')
              : 'No other modules depend on this part.'),
    )
  }
  function options() {
    const systemCounts = Object.entries({ gun: 'Guns', engine: 'Engines', bay: 'Bays' }).map(
      ([k, name]) => {
        const group = subject.sections.filter((p) => p.slot === k)
        const active = group.filter((p) => !p.lost)
        return `<span class="${active.length < group.length ? 'off' : ''}">${name} <b>${active.length}/${group.length}</b></span>`
      },
    )
    el('equipment').innerHTML = systemCounts.join('')
    const menu = el('mount')
    menu.replaceChildren(new Option('Choose a module', ''))
    for (const q of subject.sections) {
      if (q.lost) continue
      const c = q.cell
      menu.add(new Option(q.label + '  ·  ' + [c.x, c.y, c.z].join(' / '), q.i))
    }
    el('partCount').textContent = menu.options.length - 1 + ' / ' + subject.sections.length + ' modules'
    el('testHit').disabled = true
  }
  function restore() {
    cancelAnimationFrame(animation)
    fragments.clear()
    branch.clear()
    test = impactTest(design, tech)
    subject = test.ship
    selected = null
    view.show(subject, -1)
    options()
    const pick =
      initial === 'critical'
        ? test.critical()
        : subject.sections.find((q) => positionId(q.cell) === initial)
    if (pick) focusPart(pick)
    else
      status(
        subject.sections.length === 1
          ? 'The command core is the last module. Add another part to test a hit.'
          : 'Drag to rotate. Pick a module on the ship or in the list.',
      )
    onChange(test)
  }
  const load = (f, target) => {
    design = f
    initial = target
    restore()
  }
  el('mount').onchange = (e) => {
    if (e.target.value === '') {
      selected = null
      branch.clear()
      view.select(-1)
      el('testHit').disabled = true
      status('Choose a module to see what depends on it.')
    } else focusPart(subject.sections[+e.target.value])
  }
  function fire() {
    const bits = test.fire(selected)
    if (!bits.length) return
    const name = selected.label
    const detached = bits.length - 1
    selected = null
    branch.clear()
    if (view.isGL && !matchMedia('(prefers-reduced-motion:reduce)').matches) {
      startDrift(bits)
      view.select(-1)
    } else view.show(subject, -1)
    options()
    status(
      name +
        ' destroyed. ' +
        (detached ? detached + ' more detached.' : 'Other mounts held.') +
        ' Reset restores the hull.',
    )
    onChange(test)
    onFire?.()
  }
  el('testHit').onclick = fire
  el('restoreHull').onclick = () => {
    if (el('separate').getAttribute('aria-pressed') === 'true') el('separate').click()
    view.reset()
    restore()
  }
  el('separate').hidden = !view.isGL
  el('separate').onclick = (e) => {
    const split = view.split()
    el('separate').textContent = split ? 'Rejoin' : 'Separate'
    el('separate').setAttribute('aria-pressed', split)
  }
  // Use each detached section's flight velocity and spin. Model vertices are
  // baked in ship coordinates, so apply rotation about each module's own pivot.
  function startDrift(bits) {
    clock = performance.now()
    for (const p of bits) {
      const velocity = new Vector3(p.vx, p.vz, p.vy)
      const inverse = new Quaternion().setFromEuler(new Euler(...p.angles, 'YZX')).invert()
      fragments.set(p.section, { p, inverse, velocity: velocity.applyQuaternion(inverse), start: clock })
    }
    cancelAnimationFrame(animation)
    function tick(now) {
      clock = now
      view.redraw()
      if (fragments.size) animation = requestAnimationFrame(tick)
    }
    animation = requestAnimationFrame(tick)
  }
  function paintHit(transforms) {
    for (const { q, part } of transforms) {
      const piece = fragments.get(q)
      if (!piece && !branch.has(q)) {
        if (q.lost) part.visible = false
        continue
      }
      let tint = 0x972904
      if (piece) {
        const { p, start, velocity, inverse } = piece
        const t = Math.max(0, (clock - start) * 0.001)
        if (t > 1.85) {
          fragments.delete(q)
          part.visible = false
          continue
        }
        const u = p.phase,
          [r, h, b] = p.angles
        const pivot = new Vector3(...part.userData.pivot)
        part.visible = true
        part.scale.setScalar(Math.min(1, (1.85 - t) * 2.25) * (q.hp ? 1 : 0.82))
        part.rotation.set(
          r + t * (0.63 + 0.55 * Math.cos(u)),
          h + t * 0.73 * Math.sin(u),
          b + t * 0.55 * Math.cos(2 * u),
          'YZX',
        )
        part.quaternion.premultiply(inverse)
        const rotated = pivot.clone().multiplyScalar(part.scale.x).applyQuaternion(part.quaternion)
        part.position.add(pivot).sub(rotated).addScaledVector(velocity, t)
        tint = q.hp ? 0x0e463b : t < 0.16 ? 0xffbe4c : t < 0.45 ? 0xbc420e : 0x682103
      }
      part.traverse((m) => m.material?.emissive?.setHex(tint))
    }
  }

  return {
    load,
    fire,
    status,
    resetCamera: view.reset,
    dispose() {
      cancelAnimationFrame(animation)
      view.dispose()
      fragments.clear()
      for (const id of ['testHit', 'restoreHull', 'separate']) el(id).onclick = null
      el('mount').onchange = null
    },
  }
}
