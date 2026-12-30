import { callsign, grade, ranks } from './pilots.js'
import { dispatch, beacons, hasRescuer, lengthOf } from './lifeboat.js'
import { capsuleModel, tenderModel, grip } from './rescueModel.js'
import { icon } from '../icons.js'
import { sound } from '../sound.js'
import { tail as call, craftPercent } from './airCondition.js'
import { canLaunch, canRecall } from './airOps.js'
import { craftIcon } from './hangar.js'
import { decks, exitPose } from './departure.js'
import { dist, clamp } from './flight.js'
import { airModel } from './airModel.js'
import { disposeNode } from './forge3d.js'
import * as T from 'three'

const statuses = {
  ready: 'Ready',
  queued: 'Queued',
  launch: 'Launching',
  attack: 'Attacking',
  return: 'Returning',
  dock: 'Docking',
  service: 'Servicing',
  lost: 'Lost',
  grounded: 'Grounded',
  vacant: 'Needs pilot',
  hold: 'No port',
}
function status(d) {
  if (d.pod) return d.pod.secured ? 'Rescued' : d.pod.drone ? 'Rescue inbound' : 'Ejected'
  if (d.reserve && !d.airborne && d.hp) return 'Reserve'
  if (d.phase === 'service')
    return d.hp < d.ceiling
      ? d.ammo < d.spec.ammo
        ? 'Repair + rearm'
        : 'Repairing'
      : d.ammo < d.spec.ammo
        ? 'Rearming'
        : 'Docked'
  return statuses[d.phase]
}
const set = (el, s) => {
  if (el.textContent !== s) el.textContent = s
}
const cmd = (key, id, label, extra = '') =>
  `<button type="button" data-cmd="wing:${key}" ${extra}>${id ? icon(id, 15) : ''}<span>${label}</span></button>`

export function wingDisplay(g) {
  if (!g.air) return ''
  return `<div id="wingDisplay">
 <button id="awToggle" data-cmd="wing:toggle" title="Air wing [K]" aria-expanded="true" aria-controls="awDrawer">${icon('strike', 18)} Air wing <kbd>K</kbd><span id="awStatus"></span>${icon('down', 14)}</button>
 <div id="awSAR" hidden>
   <div><b id="awBeacon" role="status"></b><small id="awUplink"></small></div>
   ${cmd('rescue', 'drone', 'Rescue', 'id="awRescue" title="Send rescue drones [B]"')}
   ${cmd('track', 'locate', '', 'id="awTrack" title="Follow rescue" aria-label="Follow rescue" aria-pressed="false"')}
 </div>
 <div id="awDrawer">
  ${g.air.carriers.length > 1 ? `<div class="awSwap">${g.air.carriers.map((a, i) => cmd('ship-' + i, 'ship', a.name)).join('')}</div>` : ''}
  <div id="awFlights"></div>
  <div class="awOrder"><span id="awScope"></span>${cmd('all', null, 'All', 'id="awAll"')}${cmd('follow', 'locate', 'Follow', 'id="awFollow"')}</div>
  <div class="awOrders">
   ${cmd('launch', 'go', 'Launch', 'id="awLaunch"') + cmd('recall', 'left', 'Recall', 'id="awRecall" title="Recall craft [L]"') + cmd('cycle', 'reset', 'Auto', 'id="awCycle" title="Auto-cycle after rearming and repair" aria-label="Auto-cycle"')}
  </div>
  ${g.airRange ? '<div id="awLesson"></div>' : ''}
 </div>
 </div>`
}
function rescueChase(rig) {
  const pod = rig.flier,
    drone = pod.drone,
    view = rig.overlay
  const gap = drone ? dist(pod, drone) : 0
  const blend = drone ? 0.5 * (1 - clamp((gap - 30) / 90, 0, 1)) : 0
  const ship = { ...pod }
  if (blend) for (const axis of ['x', 'y', 'z']) ship[axis] += (drone[axis] - pod[axis]) * blend
  const room = view.bottom - view.top,
    drawer = rig.wingPanel || 0
  const span = clamp(Math.min(view.w * 0.54, (room - drawer) * 0.56), 65, 362)
  const joining = drone ? 1 - clamp((gap - 30) / 90, 0, 1) : 0
  const width = pod.d * (1.55 + 1.54 * joining) + Math.min(27, gap) * joining
  return {
    ship,
    diameter: ((span * ship.d) / width) * clamp(rig.zoom, 0.55, 2),
    heading: -0.49 + rig.twist,
    tilt: clamp(0.41 + rig.tilt, -1.47, 1.47),
    rise: clamp((drawer - 46) * 0.51, 0, room * 0.22),
  }
}
function chase(rig) {
  const d = rig.flier,
    p = rig.overlay,
    a = d.source
  const busy = d.airborne || d.phase === 'service'
  const ports = decks(a)
  const bay = busy ? d.bay : ports[(d.index + d.sorties) % ports.length]
  const hatch = bay && exitPose(a, bay, p.g.elapsed)
  const drawer = rig.wingPanel || 0
  const room = p.bottom - p.top
  const rise = clamp((drawer - 70) * 0.5, 0, room * 0.2)
  const span = Math.max(70, Math.min(p.w * 0.46, room * 0.43, drawer ? (room - drawer - 70) * 0.78 : room))
  const zoom = clamp(rig.zoom, 0.5, 1.75)
  const ease = (x) => x * x * (3 - 2 * x)
  const ratio = d.airborne ? ease(clamp((dist(d, hatch?.point || a) - 18) / 135, 0, 1)) : 0
  // Keep the moving hatch in frame on short final, then smoothly ease
  // back along the hull while the crew turns the craft around.
  const pull = d.phase === 'service' && hatch ? ease(clamp(d.clock / 1.12, 0, 1)) : d.airborne ? 0 : 1
  const ship = d.airborne
    ? d
    : pull < 1
      ? {
          x: hatch.point.x + (a.x - hatch.point.x) * pull,
          y: hatch.point.y + (a.y - hatch.point.y) * pull,
          z: hatch.point.z + (a.z - hatch.point.z) * pull,
          d: a.d,
        }
      : a
  const length = Math.max(4, d.d || 0)
  const width = length * (2.48 - 1.55 * ratio) * (1 - pull) + a.d * 0.74 * pull
  const diameter = (span * zoom * ship.d) / width
  let heading = -0.65,
    tilt = 0.5 + rig.tilt
  if (hatch && ratio < 1) {
    const { dir } = hatch
    const face = Math.atan2(dir.x, dir.y)
    const delta = face + 0.52 - heading
    heading += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - ratio)
    tilt += (Math.asin(clamp(dir.z, -1, 1)) * 0.81 - 0.11) * (1 - ratio)
  }
  return { ship, heading: heading + rig.twist, tilt: clamp(tilt, -1.48, 1.48), diameter, rise }
}

// Project the actual kit through the lightweight renderer on phones without
// WebGL. Use the simple silhouette at icon size. Cache only for this battle.
function softwareFlight() {
  const cache = new Map()
  return (d) => {
    const key = d.rescue ? d.rescue + Math.round((d.grip || 0) * 2) : d.kit
    if (cache.has(key)) return cache.get(key)
    const root = d.rescue === 'pod' ? capsuleModel() : d.rescue ? tenderModel() : airModel(d.kit, false),
      faces = [],
      v = new T.Vector3(),
      rgb = new T.Color()
    if (d.rescue === 'tender') grip(root, d.grip)
    root.updateMatrixWorld(true)
    root.traverse((o) => {
      if (!o.isMesh) return
      const { position, color } = o.geometry.attributes,
        index = o.geometry.index.array
      const points = Array.from({ length: position.count }, (_, i) => {
        v.fromBufferAttribute(position, i)
          .applyMatrix4(o.matrixWorld)
          .multiplyScalar(100 / (d.rescue ? lengthOf(d) : 24))
        return [-v.x, -v.z, v.y]
      })
      for (let i = 0; i < index.length; i += 3)
        faces.push({
          points: [points[index[i]], points[index[i + 2]], points[index[i + 1]]],
          col: rgb.fromBufferAttribute(color, index[i]).getHex(),
        })
    })
    disposeNode(root)
    cache.set(key, faces)
    return faces
  }
}

export function airConsole(g, root, events) {
  const air = g.air
  const q = (k) => root.querySelector('#' + k)
  const plans = new Map()
  const drawer = q('awDrawer'),
    rows = q('awFlights')
  const cache = new Map()
  let home = air.carriers[0],
    group = air.for(home),
    chosen = null
  const scope = () => (chosen ? [chosen] : group)
  const watching = () => events.volume()?.flier
  const follow = (d) => events.camera(d, d?.rescue ? rescueChase : chase)
  const signals = () => air.pods.filter((p) => p.phase !== 'aboard')
  function distress() {
    let shown = watching()
    if (shown?.rescue && shown.phase === 'aboard') {
      follow(null)
      shown = null
    }
    const pending = beacons(g),
      active = signals()
    const focus = shown?.rescue ? shown : null
    // Keep an urgent SOS actionable while following a different pickup.
    const first = pending[0] || focus || active[0]
    const pane = q('awSAR')
    pane.hidden = !first
    if (!first) return
    const action = q('awRescue'),
      track = q('awTrack')
    const can = hasRescuer(g)
    const n = pending.length
    const header = n > 1 ? n + ' beacons' : first.name + (n ? ' · SOS' : '')
    set(q('awBeacon'), header)
    const distance = first.drone && !first.secured ? Math.round(dist(first, first.drone)) : 0
    const status = n
      ? can
        ? 'Ejected'
        : 'Deck offline · Rescue in orbit'
      : first.secured
        ? 'Safe · Returning'
        : events.paused() && !first.drone.age
          ? 'Awaiting resume'
          : 'Drone · ' + distance + ' m'
    const watchingAnother = focus && (focus !== first || n > 1)
    const cameraLabel = watchingAnother
      ? focus.name + (focus.secured ? ' safe' : focus.drone ? ' · inbound' : ' · SOS')
      : ''
    set(q('awUplink'), cameraLabel && can ? cameraLabel : status)
    action.hidden = !n
    action.disabled = !can
    action.setAttribute('aria-label', n > 1 ? 'Rescue all ' + n + ' pilots' : 'Rescue ' + first.name)
    pane.dataset.phase = first.phase
    pane.dataset.tracking = focus?.name || ''
    pane.dataset.trackedPhase = focus?.phase || ''
    const next = active[active.indexOf(focus) + 1]
    track.hidden = !events.volume()
    track.title = next
      ? 'Follow ' + next.name + ' · ' + (active.indexOf(next) + 1) + ' / ' + active.length
      : 'Return to carrier'
    track.setAttribute('aria-label', track.title)
    track.setAttribute('aria-pressed', !!focus)
  }
  const counter = (n, total) => n + ' / ' + total
  const text = { launch: 'Launch queued', recall: 'Recall queued' }
  function build() {
    rows.innerHTML = group
      .map(
        (
          d,
        ) => `<button data-cmd="wing:unit-${d.id}" class="awFlight" id="awUnit${d.id}" style="--unit-color:${d.spec.color}" title="Select ${call(d)}${d.pilot ? ' · ' + ranks[grade(d.pilot.xp)] + ' ' + callsign(d.pilot.id) : ''} for individual orders">
    ${craftIcon(d.spec.frame)}
    <span><span><b>${call(d)}${d.pilot ? '<span class="awPilot"> · ' + callsign(d.pilot.id) + '</span>' : ''}</b><em></em></span>
    <span class="awValues"><i><u></u></i><small></small><i><u></u></i><small></small></span></span>
  </button>`,
      )
      .join('')
    cache.clear()
    for (const d of group) {
      const el = q('awUnit' + d.id)
      const [hull, ammo] = el.querySelectorAll('u')
      const [health, rounds] = el.querySelectorAll('small')
      cache.set(d, { el, hull, ammo, health, rounds, phase: el.querySelector('em') })
    }
    for (const [i, b] of root.querySelectorAll('.awSwap button').entries())
      b.setAttribute('aria-pressed', air.carriers[i] === home)
    rows.scrollTop = 0
  }
  function update() {
    const ready = group.filter(canLaunch).length,
      out = group.filter((d) => d.airborne).length
    set(q('awStatus'), ready + ' ready · ' + out + ' out')
    if (watching() && !watching().rescue && !watching().hp) follow(watching().pod || null)
    if (air.pods.length) distress()
    if (drawer.hidden) return
    const list = scope()
    const active = list.filter((d) => d.hp && d.phase !== 'grounded' && d.phase !== 'vacant')
    const cycling = active.length > 0 && active.every((d) => d.cycle)
    const tracking = watching() && list.includes(watching())
    set(
      q('awScope'),
      chosen
        ? chosen.pilot
          ? ranks[grade(chosen.pilot.xp)] + ' ' + callsign(chosen.pilot.id)
          : call(chosen)
        : 'All craft',
    )
    q('awAll').hidden = !chosen
    q('awFollow').setAttribute('aria-pressed', !!tracking)
    q('awFollow').disabled = !active.length
    q('awLaunch').disabled = !list.some(canLaunch)
    q('awRecall').disabled = !list.some((d) => canRecall(d) || d.cycle || plans.get(d) === 'launch')
    q('awCycle').disabled = !active.some((d) => !d.reserve)
    q('awCycle').setAttribute('aria-pressed', cycling)
    for (const [d, row] of cache) {
      const progress = plans.has(d) ? text[plans.get(d)] : status(d)
      const hp = craftPercent(d)
      const key = [progress, d.phase, hp, d.ammo, d === chosen, d === watching(), d.cycle].join()
      if (row.key === key) continue
      row.key = key
      set(row.phase, progress)
      row.el.dataset.phase = d.phase
      row.el.classList.toggle('tracking', d === watching())
      row.el.setAttribute('aria-pressed', d === chosen)
      row.hull.style.width = hp + '%'
      row.hull.style.background = hp <= 35 ? '#ff776d' : hp < 100 ? '#ffbd72' : '#69e7be'
      row.ammo.style.width = (d.ammo * 100) / d.spec.ammo + '%'
      set(row.health, hp + '%')
      set(row.rounds, d.ammo + '/' + d.spec.ammo)
      row.el.setAttribute(
        'aria-label',
        call(d) +
          (d.pilot ? ' · ' + ranks[grade(d.pilot.xp)] + ' ' + callsign(d.pilot.id) : '') +
          ' · ' +
          progress +
          ' · Hull ' +
          hp +
          '% · Ammo ' +
          counter(d.ammo, d.spec.ammo) +
          (d.cycle ? ' · Auto-cycle' : ''),
      )
    }
    if (g.airRange) {
      const first =
        chosen ||
        group.find((d) => d.airborne) ||
        group.find((d) => d.phase === 'service') ||
        group.find((d) => d.sorties) ||
        group[0]
      const hint =
        first.sorties === 0
          ? 'Launch to begin. The carrier holds fire.'
          : first.phase === 'service'
            ? 'Docked · Repair and rearm under way.'
            : first.phase === 'return' || first.phase === 'dock'
              ? 'Recovering through a hull port.'
              : first.phase === 'ready'
                ? 'Ready again. Launch or turn on Auto.'
                : first.phase === 'lost'
                  ? 'Open the flight menu to retry.'
                  : 'Empty ammo or low hull triggers a return.'
      set(q('awLesson'), hint)
    }
  }
  function order(key, list = scope()) {
    if (key === 'cycle' || !events.paused()) return air.order(g, key, list)
    // Keep keyboard, order strip and individual row plans in one queue.
    // Repeating an order cancels it. Recall cancels a pending launch too.
    const matches = (d) => (key === 'launch' ? canLaunch(d) : canRecall(d) || d.cycle)
    const cancel = list.filter(matches).every((d) => plans.get(d) === key)
    for (const d of list) {
      if (key === 'recall' && plans.get(d) === 'launch') plans.delete(d)
      if (!matches(d)) continue
      if (cancel) plans.delete(d)
      else plans.set(d, key)
    }
  }
  function handle(key) {
    const [op, n] = key.split('-')
    if (op === 'rescue') {
      if (dispatch(g)) sound('launch')
    } else if (op === 'track') {
      const active = signals()
      const current = active.indexOf(watching())
      follow(active[current + 1] || null)
    } else if (op === 'toggle') {
      drawer.hidden = !drawer.hidden
      q('awToggle').setAttribute('aria-expanded', !drawer.hidden)
    } else if (op === 'ship') {
      home = air.carriers[+n]
      group = air.for(home)
      chosen = null
      if (watching()) follow(null)
      build()
    } else if (op === 'unit' || op === 'all') {
      const target = air.units[+n]
      chosen = target && chosen !== target ? target : null
      if (chosen?.pod && chosen.pod.phase !== 'aboard') follow(chosen.pod)
      else if (watching() && chosen?.hp && chosen.phase !== 'grounded') follow(chosen)
    } else if (op === 'follow') {
      const list = scope()
      follow(
        list.includes(watching())
          ? null
          : list.find((d) => d.airborne) ||
              list.find((d) => d.hp && d.phase !== 'grounded' && d.phase !== 'vacant'),
      )
    } else order(op)
    sound('click')
    update()
  }
  function commit() {
    for (const [d, cmd] of plans) air.order(g, cmd, [d])
    plans.clear()
  }
  build()
  const rig = events.volume()
  if (rig) rig.airMesh = softwareFlight()
  if (g.airRange) follow(group[0])
  update()
  return {
    update,
    handle,
    follow,
    commit,
    queued: () => air.for(g.ship).some((d) => plans.get(d) === 'launch'),
    flagship() {
      order('launch', air.for(g.ship))
      sound('click')
      update()
    },
  }
}
