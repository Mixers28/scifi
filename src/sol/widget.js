// Contained Page edition. Shares the campaign, forces, piloting, ballistics,
// collision detection, effects and world art with the full browser release.
import './widgetWorlds.js'
import { sites, byId, techs, campaign, research, hullPlans } from './atlas.js'
import {
  act,
  towRoutes,
  newCampaign,
  readSave,
  route,
  date,
  clear,
  canPay,
  canStudy,
  gate,
  gateHint,
  has,
  encounter,
  objective,
  availableSalvage,
  manifest,
  hostile,
  raid,
  weekly,
  drive,
  distance,
  yieldFor,
  yieldRange,
  BASE_COST,
  DEFENSE_COST,
} from './campaign.js'
import {
  airframes,
  wingShapes,
  weapons,
  drives,
  fittings,
  colors,
  designIndex,
  copyWing,
  occupied,
  presets,
} from './airframe.js'
import {
  crew,
  seatList,
  callsign,
  pilotName,
  grade,
  thresholds,
  ranks,
  rateBonus,
  survivors,
} from './pilots.js'
import { dispatch, beacons, hasRescuer } from './lifeboat.js'
import { canLaunch } from './airOps.js'
import { assigned, tail, airStatus, needsWork, remapWing, craftPercent } from './airCondition.js'
import { wingOrder, wingBill, wingLog } from './wingService.js'
import { DriftRun } from './drift.js'
import { widgetOrbit } from './widgetOrbit.js'
import { relativeSpeed, guidance } from './helm.js'
import { flightSpeed, flightDistance, rangeText } from './flightUnits.js'
import { Flight, STEP, statusNames, systems, speed } from './flight.js'
import { Plane } from './tactical.js'
import disabledDrill from '../../examples/recovery/adrift.json'
import { condition, needed, disabledHull, hullPercent, wounded, partPercent } from './integrity.js'
import {
  barred,
  interceptBlocker,
  canReach,
  donorParts,
  port,
  priorityPart,
  repairOrder,
  role,
  stranded,
} from './recovery.js'
import { tactics, patches, incidentLog, vessel } from './damage.js'
import { LiteCamera, cameraGestures, drawObject, liveKit, litePivot } from './lite.js'
import { picture, random, art } from './media.js'
import { fleet } from '../fleet.js'
import { labelArt } from './miniature.js'
import {
  asteria,
  plans,
  onFile,
  maxPlans,
  fromPlan,
  planIndex,
  validPlan,
  fitFor,
  frameOf,
  frameCost,
  newGrid,
  hullLabel,
  hullSize,
  chassisCost,
  carried,
  frameLock,
  shipIds,
  shipName,
  stock,
  sockets,
  parts,
  modules,
  spare,
  locked,
  order,
  profile,
  hardware,
  newFit,
  partName,
  salvageParts,
  sameFit,
  trialState,
} from './yard.js'
import { portable, packSave, unpackSave } from './portable.js'
import { Draft, categories } from './drafting.js'
import {
  forms,
  formOf,
  faces,
  positionId,
  coreId,
  isGrid,
  decode,
  structure,
  limit,
  pitch,
  systems as racks,
  portHost,
  flightPort,
} from './grid.js'
import { patterns, deckPlans } from './ships.js'
import { impactTest } from './impact.js'
import { draftView } from './widgetHull.js'

const designs = [...patterns, ...deckPlans]
const root = document.getElementById('orbital-vanguard-sol')
const el = (id) => root.querySelector('#ov-' + id)
const canvas = el('scene'),
  ctx = canvas.getContext('2d')
const { PI, min, max, hypot, sin, cos } = Math
const safe = (t) =>
  String(t)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const btn = (id, label, p = false, disabled = false) =>
  `<button type="button" class="btn ${p ? 'btn-primary' : ''}" data-do="${id}" ${disabled ? 'disabled' : ''}>${label}</button>`
const row = (x) => `<div class="viz-row">${x}</div>`
const note = (s) => `<span class="ov-caption">${s}</span>`
const small = (t) => `<span class="text-small">${t}</span>`
const prices = (m, c = 0) => `${m} alloy${c ? ' · ' + c + ' core' + (c === 1 ? '' : 's') : ''}`
const labelCode = ['1', '2', '3', '4', '5', '6', 'F', 'R']
const pending = new Set(),
  keys = new Set()
let draft, berth, slot, discard, designer, panelError
const drafting = () => page === 'yard' && designer
const stage = draftView(canvas, () => designer, command, fill)
let scopeSide = null,
  surveyWasPaused,
  selectedSection = 0,
  faces3d = []
let currentView = 0,
  lens,
  subject = 0
const viewer = new LiteCamera(null)
viewer.refresh = fill
cameraGestures(
  canvas,
  () =>
    scopeSide
      ? viewer
      : drafting()
        ? stage
        : page === 'inspect' || page === 'yard' || page === 'service'
          ? viewer
          : navigation || plane?.volume,
  () =>
    scopeSide
      ? { pick: scopePick }
      : page === 'service'
        ? { pick: servicePick }
        : drafting()
          ? stage
          : plane,
)
function savedWidget(value) {
  const payload = value?.privateContent?.campaign
  return payload ? readSave(JSON.stringify(payload)) : null
}
let game = savedWidget(window.openai?.widgetState) || newCampaign(),
  selected = game.here
let page = 'map',
  g = null,
  plane = null,
  paused = false,
  rate = 1,
  armed = false,
  clock = 0,
  stamp = 0,
  travel = null,
  navigation = null,
  hitAreas = [],
  raf
// Parsed saves can have the same fields in a different order from the
// live object, especially once a wreck and a yard both exist. A host echo
// must never tear down an active flight or cancel its victory report.
const fingerprint = (value) =>
  JSON.stringify(value, (_, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(
          Object.keys(item)
            .sort()
            .map((k) => [k, item[k]]),
        )
      : item,
  )
let lastSent = '',
  imported,
  summary,
  hostUnavailable = false,
  oldWidth = 0,
  oldHeight = 0
function unavailable() {
  hostUnavailable = true
  feedback('Use Log → Save codes to keep progress.')
}
function persist() {
  if (drillHome) return
  const data = portable(game)
  if (new TextEncoder().encode(JSON.stringify(data)).length > 15 * 1024) return unavailable()
  lastSent = fingerprint(data)
  if (!window.openai?.setWidgetState) return unavailable()
  try {
    Promise.resolve(
      window.openai.setWidgetState({
        modelContent: { destination: game.here, day: game.day, objective: objective(game).task },
        privateContent: { campaign: data },
      }),
    ).catch(unavailable)
  } catch {
    unavailable()
  }
}
window.addEventListener('openai:set_globals', (e) => {
  const incoming = savedWidget(e.detail?.globals?.widgetState)
  if (
    !incoming ||
    fingerprint(incoming) === lastSent ||
    fingerprint(incoming) === fingerprint(portable(game))
  )
    return
  if (drillHome) {
    drillHome = incoming
    return
  }
  game = incoming
  selected = game.here
  resetScene()
  display('map')
})
function commit(...a) {
  const r = act(game, ...a)
  if (r) persist()
  return r
}
function feedback(t) {
  el('feedback').textContent = t
}
function update(id, value) {
  const tag = el(id)
  if (tag && tag.textContent !== value) tag.textContent = value
}
function fill() {
  const w = Math.round(canvas.getBoundingClientRect().width)
  if (!w || canvas.hidden) return
  const h = Math.round(canvas.getBoundingClientRect().height)
  const d = min(2, window.devicePixelRatio || 1)
  if (g) {
    if (plane && (!plane.w || plane.w !== w || plane.h !== h)) {
      plane.trails.clear()
      plane.resize(4, h - 4)
      plane.draw(0)
    }
    if (scopeSide) drawScope()
  } else {
    canvas.width = w * d
    canvas.height = h * d
    oldWidth = w
    oldHeight = h
    ctx.setTransform(d, 0, 0, d, 0, 0)
    if (navigation) return navigation.paint(w, h)
    if (page === 'inspect' || page === 'yard' || page === 'service') {
      ctx.fillStyle = '#040a17'
      ctx.fillRect(0, 0, w, h)
      const space = picture('world_galaxy')
      if (space.naturalWidth) ctx.drawImage(space, 0, 0, w, h)
      if (page === 'yard' || page === 'service') {
        // The dock follows the fleet. Keep the limb low, behind the truss.
        const here = game.here
        ctx.save()
        ctx.globalAlpha = 0.78
        const saturn = here === 'saturn'
        drawImage(
          art(here === 'l1' ? 'earth' : here),
          w * 0.73,
          h * (saturn ? 1.44 : 1.56),
          h * (saturn ? 3.72 : 1.72),
        )
        ctx.restore()
      }
      if (page === 'service') drawService(w, h)
      else if (drafting()) stage.draw(w, h)
      else viewer.inspect(ctx, hardware(game, page === 'yard' ? draft : fitFor(game, subject)), w, h)
    } else mapDraw()
  }
}
function drawImage(name, x, y, width) {
  const im = picture(name)
  if (!im.naturalWidth) return
  const height = (width * im.naturalHeight) / im.naturalWidth
  ctx.drawImage(im, x - width * 0.5, y - height * 0.5, width, height)
}
function mapDraw(t) {
  if (g || !oldWidth || canvas.hidden) return
  const w = oldWidth,
    h = oldHeight,
    c = ctx
  const phone = w < 616,
    pi2 = 2 * PI
  const cs = getComputedStyle(root)
  const amber = cs.getPropertyValue('--orange').trim() || '#ff9949'
  // Light the spacecraft and map labels against the same star field in
  // either host theme. Other controls use the viewer's text and fill colors.
  c.fillStyle = '#030811'
  c.fillRect(0, 0, w, h)
  const img = picture('world_galaxy')
  if (img.naturalWidth) c.drawImage(img, 0, 0, w, h)
  const objects = phone
    ? [
        ['mercury', 0.15, 0.42, 0.025],
        ['venus', 0.28, 0.6, 0.039],
        ['earth', 0.444, 0.395, 0.073],
        ['mars', 0.562, 0.645, 0.042],
        ['ceres', 0.64, 0.204, 0.023],
        ['jupiter', 0.795, 0.362, 0.089],
        ['saturn', 0.849, 0.657, 0.06],
        ['uranus', 0.268, 0.14, 0.036],
        ['neptune', 0.9, 0.13, 0.033],
      ]
    : [
        ['mercury', 0.112, 0.29, 0.016],
        ['venus', 0.193, 0.61, 0.025],
        ['earth', 0.3, 0.328, 0.052],
        ['mars', 0.413, 0.591, 0.027],
        ['ceres', 0.486, 0.237, 0.016],
        ['jupiter', 0.589, 0.386, 0.067],
        ['saturn', 0.733, 0.585, 0.042],
        ['uranus', 0.828, 0.21, 0.03],
        ['neptune', 0.918, 0.442, 0.034],
      ]
  const all = objects.map(([id, x, y, r]) => ({ id, x: x * w, y: y * h, r: r * w }))
  const pos = (id) => all.find((p) => p.id === id)
  const r = min(w * 0.106, h * 0.31),
    y = h * 0.48
  let glow = c.createRadialGradient(0, y, r * 0.2, 0, y, r * 3.35)
  glow.addColorStop(0, '#ffb64bd4')
  glow.addColorStop(0.38, '#ff783859')
  glow.addColorStop(1, '#ff7b2300')
  c.fillStyle = glow
  c.fillRect(0, 0, w, h)
  for (const a of all) {
    let radius = hypot(a.x + r * 0.37, (a.y - y) * 1.23)
    c.beginPath()
    c.ellipse(-r * 0.37, y, radius, radius / 1.23, 0, 0, pi2)
    c.lineWidth = 1
    c.strokeStyle = '#b9daff3c'
    c.stroke()
  }
  drawImage('world_sun', -r * 0.32, y, 3.09 * r)
  const rn = random(9873)
  for (let i = 0; i < 481; i++) {
    const u = rn(),
      size = rn() * 1.34 + 0.3
    c.fillStyle = i % 3 ? '#98acc087' : '#e6dac1cc'
    c.fillRect((0.5 + 0.058 * (rn() - 0.5) - 0.085 * (u - 0.48) ** 2) * w, u * h, size, size)
  }
  // Draw local points of interest separately from their parent planet.
  const satellites = {
    luna: [0.382, 0.159, 0.467, 0.125],
    l1: [0.206, 0.16, 0.28, 0.3],
    bennu: [0.32, 0.644, 0.436, 0.612],
    phobos: [0.45, 0.42, 0.676, 0.62],
    vesta: [0.494, 0.51, 0.574, 0.412],
    psyche: [0.49, 0.663, 0.589, 0.112],
    europa: [0.673, 0.268, 0.807, 0.138],
    io: [0.651, 0.544, 0.763, 0.52],
    titan: [0.781, 0.36, 0.91, 0.521],
    miranda: [0.728, 0.121, 0.133, 0.171],
    triton: [0.913, 0.687, 0.915, 0.52],
    pluto: [0.939, 0.22, 0.115, 0.619],
  }
  const origin = travel?.from || game.here
  for (const id of new Set([origin, selected])) {
    const coords = satellites[id]
    if (!coords) continue
    const ix = phone ? 2 : 0
    all.push({ id, x: w * coords[ix], y: h * coords[ix + 1], r: max(7, w * (phone ? 0.024 : 0.014)) })
  }
  const here = pos(origin),
    dest = pos(selected)
  if ((travel || game.here !== selected) && here && dest && here !== dest) {
    c.strokeStyle = amber
    c.lineWidth = 1.5
    c.setLineDash([6, 5])
    c.beginPath()
    c.moveTo(here.x, here.y)
    c.lineTo(dest.x, dest.y)
    c.stroke()
    c.setLineDash([])
  }
  const print = (s, x, y, sz, tint, width = w) => {
    c.font = '700 ' + sz + 'px system-ui'
    c.textAlign = 'center'
    c.fillStyle = tint
    c.shadowColor = '#03040b'
    c.shadowBlur = 6
    c.fillText(s, x, y, width)
    c.shadowBlur = 0
  }
  hitAreas = all
  for (const a of all) {
    const sel = a === dest
    drawImage(art(a.id), a.x, a.y, a.r * (a.id === 'saturn' ? 4.75 : 2.17))
    if (sel || a === here) {
      c.strokeStyle = sel ? amber : '#83dbff'
      c.lineWidth = 1.7
      c.beginPath()
      c.arc(a.x, a.y, a.r + 5, 0, pi2)
      c.stroke()
      if (sel)
        for (let k = 0; k < 4; k++) {
          c.lineWidth = 2
          c.beginPath()
          c.arc(a.x, a.y, a.r + 8, (k * PI) / 2 - 0.23, (k * PI) / 2 + 0.23)
          c.stroke()
        }
    }
    const label = sel ? byId[selected].name : byId[a.id].name
    const aSize = phone ? 10.5 : Math.min(14, max(10, w * 0.015))
    print(label.toUpperCase(), a.x, a.y + a.r + (sel ? 22 : 14), aSize, sel ? '#ffad6e' : '#f3f6fe')
  }
  if (travel && here && dest)
    drawImage(
      labelArt(game, game.hull, true),
      here.x + (dest.x - here.x) * t,
      here.y + (dest.y - here.y) * t - (here === dest ? sin(PI * t) * 0.2 * h : 0),
      max(34, w * 0.077),
    )
  c.fillStyle = '#01060ce0'
  c.fillRect(0, h * 0.801, w, h * 0.2)
  const dh = h * 0.19
  drawImage(labelArt(game, game.hull), w * 0.14, h * 0.896, min(w * 0.27, dh * 1.77))
  const line = travel ? 'IN TRANSIT' : shipName(game).toUpperCase()
  print(line, w * 0.422, h * 0.91, min(15, max(10, w * 0.021)), '#f3f6fe', w * 0.31)
  print(
    (travel ? 'To ' : 'At ') + byId[game.here].name,
    w * 0.803,
    h * 0.91,
    min(14, max(11, w * 0.018)),
    '#85dbff',
    w * 0.34,
  )
}
function mapPanel() {
  const s = game,
    n = byId[selected],
    local = selected === s.here
  const lock = gate(s, selected),
    loot = availableSalvage(s, selected),
    alert = raid(s, selected)
  const goal = objective(s),
    fight = encounter(s, selected)
  let title = n.name,
    desc = n.desc,
    commands = ''
  if (!local) {
    const path = route(s, n.id)
    title = n.name + ' · ' + distance(path.au)
    if (lock) commands = btn('gate', gateHint(lock), true)
    else
      commands =
        btn('fly', 'Fly · ' + path.days + 'd', true) +
        (path.quick < path.days
          ? btn('fast', 'Fast · ' + path.quick + 'd · ' + path.cost + ' alloy', false, path.cost > s.alloy)
          : '')
    if (clear(s, n.id) && n.after) desc = n.after
  } else if (loot) {
    title = 'Recover ' + prices(...loot)
    desc = 'Dock for a bonus core and 10 alloy, or send drones for the listed cargo.'
    commands = btn('salvage', 'Fly salvage', true) + btn('recover', 'Salvage drones')
  } else if (hostile(s, selected) || alert) {
    title = fight.title
    if (alert) desc = 'Defend this site to keep the mines running.'
    commands = btn('fight', 'Engage hostiles', true)
  } else {
    if (n.ore) {
      const [a, b] = yieldRange(s, n.id)
      desc = n.ore + ' · ' + a + '–' + b + ' alloy per sortie.'
      commands = btn('extract', 'Mine', true) + btn('auto', 'Send drones')
      if (s.mined[n.id] && !s.bases.includes(n.id))
        commands += btn('build', 'Build mine · ' + BASE_COST, false, s.alloy < BASE_COST)
      if (s.bases.includes(n.id)) desc += ' Your mine is operational.'
    } else {
      title = n.name + ' secured'
      desc = n.after || desc
    }
    if (fight) commands += btn('fight', 'Patrol')
    commands += btn('free', 'Free flight')
  }
  if (local && !loot && fight) {
    if (interceptBlocker(s) == null) commands += btn('flank', 'Intercept')
    else desc += ' Repair the fleet before intercepting.'
  }
  if (!local && !lock && barred(s, 'fly')) {
    desc = 'A disabled ship is holding the fleet here. Request a tow or visit the local yard.'
    commands = ''
  }
  if (local && !loot && fight && barred(s, 'fight')) {
    desc = 'The flagship needs service. Repair your ship or take command of a reserve in Fleet.'
    commands = ''
  }
  const select = `<label class="form-label">Destination<select id="ov-site" class="form-select">${sites.map((o) => `<option value="${o.id}" ${o.id === selected ? 'selected' : ''}>${o.name} · ${o.kind}</option>`).join('')}</select></label>`
  const goalUI =
    (!lock || gateHint(lock) !== goal.task) &&
    (goal.id !== selected || ['research', 'explore'].includes(goal.kind))
      ? btn('next', goal.task)
      : ''
  return (
    `<div class="ov-head"><h3>${title}</h3>${game.here === n.id ? btn('forge', 'Build hull') : ''}${small(n.kind)}</div>` +
    note(desc) +
    row(
      commands +
        (local
          ? btn('drift', 'Drift run') + btn('orbit', 'Flight school')
          : !lock && !barred(s, 'fly')
            ? btn('orbit', 'Plot intercept')
            : '') +
        (game.pilots?.some((p) => p[6]) ? btn('pilots', 'Pilot SOS', true) : '') +
        serviceButton() +
        shopButton(game.owned.find((i) => game.airDamage?.[i])) +
        goalUI,
    ) +
    select +
    (s.raiders.length
      ? row(
          s.raiders
            .map(
              (r) =>
                btn(
                  'select:' + r.id,
                  byId[r.id].name +
                    ' · ' +
                    (r.eta > s.day ? 'raid in ' + (r.eta - s.day) + 'd' : 'blockaded'),
                ) +
                (r.eta > s.day
                  ? btn(
                      'defend:' + r.id,
                      'Defend · ' + DEFENSE_COST + ' alloy',
                      false,
                      s.alloy < DEFENSE_COST,
                    )
                  : ''),
            )
            .join(''),
        )
      : '')
  )
}
// The compact edition presents the same quotes and 3D pivots as the
// orbital drydock. The recovery drill never writes to the campaign.
let drillHome = null,
  serviceShip,
  serviceFocus,
  servicePins = []
const serviceButton = () =>
  game.damage ? btn('service', 'Damage control · ' + wounded(game).length + ' damaged') : ''
const serviceName = (q) => (parts[q.k] ? partName(game, parts[q.k]) : q.label)
let requested
function openService(id, index, message = '', part) {
  if (!game.owned.includes(id))
    id = stranded(game) ?? (condition(game) ? game.hull : wounded(game)[0]) ?? game.hull
  if (page !== 'service' || subject !== id) {
    viewer.reset()
    requested = part
  }
  subject = id
  serviceShip = vessel(game, id, false)
  serviceFocus = serviceShip.sections[index] || priorityPart(serviceShip)
  selected = game.here
  display('service')
  if (message) feedback(message)
}
function drawService(w, h) {
  const a = serviceShip,
    o = { x: 0, y: 0, z: 0 }
  viewer.camera(
    -0.5 + viewer.twist,
    min(1.54, max(-1.53, 0.68 + viewer.tilt)),
    280,
    min(w * 0.81, h * 1.32) * 2.8 * viewer.zoom,
    o,
    w * 0.5,
    h * 0.5,
  )
  ctx.save()
  if (a.revision) {
    ctx.globalAlpha = 0.21
    drawObject(ctx, viewer, hardware(game, fitFor(game, subject)), o, 1, PI)
    ctx.globalAlpha = 1
  }
  if (a.hp) drawObject(ctx, viewer, liveKit(a), o, 1, PI, 0, a)
  servicePins = []
  // Resolve light-dark() against the active host theme before using it
  // as a canvas color. Keep the annotation visible over the hull.
  const swatch = document.createElement('span')
  swatch.hidden = true
  root.append(swatch)
  const colors = ['red', 'orange', 'blue', 'background'].map((name) => {
    swatch.style.color = 'var(--' + name + ',currentColor)'
    return getComputedStyle(swatch).color
  })
  swatch.remove()
  for (const q of a.sections) {
    const p = litePivot(viewer, a, q)
    servicePins.push({ x: p.x, y: p.y, i: q.i })
    if (q !== serviceFocus && !q.lost && q.hp === q.max) continue
    const r = q === serviceFocus ? min(18, h * 0.065) : 6
    ctx.beginPath()
    if (q.lost) ctx.rect(p.x - r, p.y - r, 2 * r, 2 * r)
    else ctx.arc(p.x, p.y, r, 0, 2 * PI)
    ctx.lineWidth = q === serviceFocus ? 5 : 3.5
    ctx.strokeStyle = colors[3]
    ctx.stroke()
    ctx.lineWidth -= 2
    ctx.strokeStyle = colors[q.lost ? 0 : q.hp < q.max ? 1 : 2]
    ctx.stroke()
  }
  ctx.restore()
}
function servicePick(x, y) {
  const d = (p) => hypot(x - p.x, y - p.y)
  const p = servicePins.filter((p) => d(p) < 24).sort((a, b) => d(a) - d(b))[0]
  if (p) openService(subject, p.i)
}
function servicePanel() {
  const s = game,
    a = serviceShip,
    q = serviceFocus,
    id = subject
  const gaps = needed(s, id),
    yard = port(s)
  const choices = a.sections.map((p) => [
    p.i,
    p.i +
      1 +
      ' · ' +
      serviceName(p) +
      ' · ' +
      (p.lost ? 'Missing' : p.hp === p.max ? 'Intact' : partPercent(p) + '%'),
  ])
  const choose =
    '<div class="viz-controls">' +
    selectField(
      'Ship',
      'servicing',
      id,
      s.owned.map((i) => [i, shipName(s, i) + ' · ' + role(s, i) + ' · ' + hullPercent(s, i) + '%']),
    ) +
    selectField('Section', 'mount', q.i, choices) +
    '</div>'
  let out =
    '<div class="ov-head"><h3>Damage control</h3>' +
    small(byId[s.here].name + (yard ? ' shipyard' : ' orbit')) +
    '</div>' +
    choose +
    row(
      small(
        Math.ceil(a.hp) + ' / ' + a.max + ' HP · ' + gaps + ' missing · ' + patches(a).length + ' damaged',
      ) +
        small(
          !a.hp
            ? 'Derelict'
            : a.disabled[2]
              ? 'Drive offline'
              : condition(s, id)
                ? 'Flight capable'
                : 'All systems online',
        ),
    )
  if (availableSalvage(s, s.here))
    out += row(
      btn('recoverHere', 'Collect wreck') +
        small(manifest(s.crates?.[s.here]) || 'Recover cargo before leaving.'),
    )
  const held = parts[requested] && spare(game, parts[requested]) > 0
  if (held && condition(s, id) && !a.sections.some((p) => p.lost && p.slot === parts[requested].slot))
    out += small(parts[requested].name + ' stored. Finish repairs to refit.')
  if (!condition(s, id)) {
    const next = wounded(s)[0]
    return (
      out +
      row(
        (next != null
          ? btn('service:' + next, 'Repair ' + shipName(s, next), true)
          : btn('map', 'Return to map', true)) +
          (held
            ? btn('install:' + requested, 'Fit ' + parts[requested].name)
            : btn('yard:' + id, 'Refit ship')),
      )
    )
  }
  const quote = (mode, k) => repairOrder(s, { id, i: q.i, mode, k })
  if (yard && q.lost) {
    if (!canReach(a, q)) out += row(btn('reconnect', 'Select connecting section', true))
    else {
      const partButtons = [...donorParts(s, q).map((p) => p.id), q.k].map((k) => {
        const r = quote('part', k)
        const name = parts[k] ? partName(s, parts[k]) : q.label
        const n = r.spares?.[k]
        return row(
          btn('fitPart:' + k, (n || r.frames ? 'Fit ' : 'Build ') + name, !!(n || r.frames), !!r.error) +
            small(
              (r.frames ? 'Hull kit · ' : n ? 'In storage ×' + spare(s, parts[k]) + ' · ' : '') +
                (r.days ? prices(r.alloy, r.cores) + ' · ' + r.days + 'd' : '') +
                (r.error ? ' ' + r.error : ''),
            ),
        )
      })
      out += '<h3>Replace section ' + (q.i + 1) + '</h3>' + partButtons.join('')
    }
  }
  const patch = quote('drones')
  if (a.hp && (a.hp < a.max || patches(a).length)) {
    out += patch.days
      ? row(
          btn('serviceJob:drones', 'Deploy drones', !q.lost || !yard, !!patch.error) +
            small(patch.tender.name + ' · 1 alloy · 1d' + (patch.error ? ' · ' + patch.error : '')),
        ) +
        small(
          '+' +
            patch.hull +
            ' hull HP · ' +
            patch.work.length +
            ' sections' +
            (patch.work.length ? ' · ' + serviceName(a.sections[patch.work[0]]) + ' first' : '') +
            (gaps ? ' · Missing sections need a yard.' : ''),
        )
      : note(patch.error)
  }
  if (yard) {
    const r = quote('dock'),
      slow = quote('reserve')
    const used = [manifest(r.spares), r.frames ? r.frames + ' hull kit' + (r.frames === 1 ? '' : 's') : '']
      .filter(Boolean)
      .join(', ')
    if (r.days && !(q.lost && r.work.length === 1 && !r.hull && !r.alloy && !r.cores)) {
      out +=
        row(
          btn('serviceJob:dock', 'Restore ship', false, !!r.error) +
            small(prices(r.alloy, r.cores) + ' · ' + r.days + 'd' + (r.error ? ' · ' + r.error : '')),
        ) +
        (r.alloy || r.cores
          ? row(btn('serviceJob:reserve', 'Reserve rebuild') + small('Free · ' + slow.days + 'd'))
          : '') +
        (used ? small('Full repairs use ' + used + '.') : '')
    }
  } else {
    out +=
      note('Recovery tug · No alloy cost. The fleet travels together. Uncollected cargo stays in orbit.') +
      row(
        towRoutes(s)
          .map((r) => btn('tow:' + r.to, 'Tow to ' + byId[r.to].name + ' · ' + r.days + 'd'))
          .join(''),
      )
  }
  return out
}
function serviceCommand(action, arg) {
  const id = subject
  if (action === 'reconnect') return openService(id)
  const r =
    action === 'tow'
      ? commit('tow', { id, dest: arg })
      : action === 'recoverHere'
        ? commit('recover')
        : commit('service', {
            id,
            i: serviceFocus.i,
            mode: action === 'fitPart' ? 'part' : arg,
            k: action === 'fitPart' ? arg : undefined,
          })
  if (r) openService(id, condition(game, id) ? undefined : serviceFocus.i, game.log[0].text)
}

let pilotId
const crewLink = () => btn('pilots', 'Pilots')
function pilotPanel() {
  const list = crew(game),
    seats = seatList(game)
  const p =
    list[pilotId] ||
    list.find((p) => p.at === game.here) ||
    list.find((p) => p.at || p.last >= 0) ||
    list[0]
  const nav = row(btn('air:' + game.hull, 'Air wing') + btn('fleet', 'Fleet'))
  const header = '<h3>Pilots</h3>'
  if (!p) return header + note('Assign a design in Air wing to recruit your first ensign.') + nav
  pilotId = p.id
  const rank = grade(p.xp),
    next = thresholds[rank + 1],
    spot = (seat) => seats.find((d) => d.post === seat)
  const role = (o) => (o.at ? 'SOS · ' + byId[o.at].name : o.post < 0 ? 'Reserve' : tail(spot(o.post)))
  const prior = spot(p.last)
  const headline =
    header +
    selectField(
      'Roster',
      'person',
      p.id,
      list.map((o) => [o.id, callsign(o.id) + ' · ' + role(o)]),
    ) +
    note(
      ranks[rank] +
        ' ' +
        pilotName(p.id) +
        ' · ' +
        p.xp +
        ' XP' +
        (next ? ' · ' + ranks[rank + 1] + ' at ' + next : ''),
    ) +
    small(
      p.missions +
        (p.missions === 1 ? ' battle · ' : ' battles · ') +
        p.sorties +
        (p.sorties === 1 ? ' launch · ' : ' launches · ') +
        p.rescues +
        (p.rescues === 1 ? ' rescue · +' : ' rescues · +') +
        rateBonus(p) +
        '% fire rate',
    )
  const active = p.post >= 0
  const occupant = (seat) => {
    const member = list.find((o) => o.post === seat)
    return member ? callsign(member.id) : 'Empty'
  }
  let orders = ''
  if (p.at)
    orders = row(
      p.at === game.here
        ? btn('rescuePilots', 'Send rescue drones · 1 day', true)
        : btn('select:' + p.at, 'Locate ' + byId[p.at].name, true),
    )
  else {
    if (prior && !prior.hp)
      orders = row(small('Rebuild ' + tail(prior) + ' to restore this cockpit.') + shopButton(prior.ship))
    const choices = seats.filter((d) => d.hp && d.post !== p.post)
    if (choices.length)
      orders +=
        selectField(
          'Assign to',
          'cockpit',
          p.last,
          choices.map((d) => [
            d.post,
            tail(d) + ' · ' + shipName(game, d.ship) + ' · ' + airStatus(d) + ' · ' + occupant(d.post),
          ]),
        ) + row(btn('assignPilot', active ? 'Swap pilots' : 'Assign ' + callsign(p.id), true))
    else if (!active) orders += small('Rebuild a lost fighter or add a new craft in Air wing.')
  }
  return (
    headline +
    note(role(p) + (active ? ' · ' + shipName(game, spot(p.post).ship) : '')) +
    orders +
    small(
      'Earn 10 XP for fighting, up to 10 for firing and 5 for docking. Each promotion adds 3% fire rate. Press B to rescue in combat or send drones later from the same orbit.',
    ) +
    nav
  )
}
let ticket, reviewing
const shopButton = (id) => (game.airDamage?.[id] ? btn('bench:' + id, 'Wing service', true) : '')
function benchPanel() {
  const units = assigned(game, subject),
    r = wingOrder(game, ticket)
  const { index, where, kits } = ticket
  const noun = index === 'all' ? 'Restore wing' : units[index].hp ? 'Repair' : 'Rebuild'
  const nav = btn('air:' + subject, 'Air wing') + crewLink() + btn('fleet', 'Fleet')
  const frames = game.yard.frames
  return (
    '<h3>' +
    shipName(game, subject) +
    ' · Wing service</h3>' +
    note('Damage carries over. At 35% hull or less, surviving craft stay grounded.') +
    row(
      units
        .map((d) =>
          btn(
            'tail:' + d.index,
            tail(d) + ' · ' + airStatus(d) + ' · ' + d.hp + '/' + d.max,
            index === d.index,
            !needsWork(d),
          ),
        )
        .join(''),
    ) +
    (game.airDamage?.[subject]
      ? row(btn('tail:all', 'All affected', index === 'all')) +
        row(
          btn('site:carrier', 'Carrier', where === 'carrier') +
            btn('site:yard', 'Shipyard', where === 'yard', !port(game)),
        ) +
        (frames && r.lost
          ? row(
              btn('useKit', (kits ? '✓ ' : '') + 'Use hull kits · ' + frames + ' in stock', kits) +
                small('Save 2 alloy per replacement'),
            )
          : '') +
        note(r.name + ' · ' + wingBill(r) + (r.error ? ' · ' + r.error : '')) +
        row(
          (reviewing
            ? btn('payWing', 'Confirm ' + noun.toLowerCase(), true) + btn('backWing', 'Cancel')
            : btn('bookWing', noun, true, !!r.error)) + nav,
        )
      : note('All craft at full hull.') + row(nav))
  )
}

let smallCraft = presets[1]
function flightPanel() {
  const f = fitFor(game, subject),
    list = f.wing || []
  const sets = [airframes, wingShapes, weapons, drives, fittings, colors.map((c) => c[0])]
  return (
    '<h3>' +
    f.name +
    ' · Air wing</h3>' +
    note(
      occupied(list) + ' / ' + vessel(game, subject, false).stats.fighters + ' berths · Gunships use two.',
    ) +
    shopButton(subject) +
    row(list.map((c, i) => btn('land:' + i, '− ' + c.name + ' ×' + c.n)).join('')) +
    '<div class="viz-controls"><label class="form-label">Craft name<input id="ov-pilot" maxlength="18" class="form-control" value="' +
    smallCraft.name +
    '"></label>' +
    sets
      .map((a, i) =>
        selectField(
          ['Frame', 'Wings', 'Weapon', 'Drive', 'Kit', 'Paint'][i],
          'air' + i,
          +smallCraft.kit[i],
          a.map((k, n) => [n, k.name || k]),
        ),
      )
      .join('') +
    '</div>' +
    row(
      btn('embark', 'Assign', true) + btn('fileCraft', 'Save design') + crewLink() + btn('fleet', 'Fleet'),
    ) +
    row(
      (game.hangar || [])
        .map((c, i) => btn('pickCraft:' + i, c.name) + btn('scrapCraft:' + i, '−'))
        .join(''),
    )
  )
}
function fleetPanel() {
  return (
    `<div class="ov-head"><h3>Fleet</h3>${small(drive(game))}</div>` +
    `${row(crewLink() + btn('yard', 'Shipyard', true) + btn('forge', 'Build hull') + btn('yard:new', 'New ship') + btn('service', 'Damage control') + (!drillHome ? btn('drill', 'Recovery drill') : ''))}<div class="viz-grid">${shipIds(
      game,
    )
      .map((i) => {
        const hull = frameOf(game, i),
          f = fleet[hull],
          fit = fitFor(game, i),
          plan = hullPlans[hull],
          owned = game.owned.includes(i),
          flag = game.hull === i,
          escort = game.escort === i
        let action = flag
          ? ''
          : owned
            ? btn('flag:' + i, 'Take command', false, disabledHull(game, i)) +
              (escort
                ? btn('solo', 'Stand down')
                : btn('escort:' + i, 'Assign escort', false, disabledHull(game, i)))
            : clear(game, plan.need)
              ? btn('commission:' + i, 'Build · ' + plan.cost + ' alloy', true, game.alloy < plan.cost)
              : btn('select:' + plan.need, 'Secure ' + byId[plan.need].name)
        const gear = isGrid(fit)
          ? gridSummary(fit)
          : game.yard?.ships[i]
            ? sockets
                .slice(0, 3)
                .map((x) => partName(game, parts[fit[x.id]]))
                .join(' · ')
            : plan.trait
        if (owned)
          action =
            btn('air:' + i, 'Air wing') +
            shopButton(i) +
            (condition(game, i) ? btn('service:' + i, 'Damage control', true) : btn('yard:' + i, 'Refit')) +
            action
        if (i >= 4 && !flag && !escort && !condition(game, i) && !game.airDamage?.[i])
          action += btn('scrap:' + i, 'Recycle')
        return `<div class="ov-tile ov-rule"><div class="ov-head"><img width="128" height="68" data-sprite="${labelArt(game, i)}" alt=""><strong>${shipName(game, i)}</strong></div>${small((flag ? 'Flagship' : escort ? 'Escort' : owned ? 'Reserve' : f.type) + ' · ' + (condition(game, i) ? Math.ceil(vessel(game, i, false).hp) + ' / ' : '') + profile(game, fit).hull + ' hull')}${note(gear)}${row(btn('inspect:' + i, 'View 3D') + action)}</div>`
      })
      .join('')}</div>`
  )
}
// The private edition works with the very same ownership ledger. The draft
// lives in memory until a confirmed build or refit is committed.
function lootUI(r) {
  if (!r.loot?.length) return ''
  return row(
    r.loot
      .map((k) =>
        btn('install:' + k, 'Fit ' + parts[k].name + (r.intact[k] > 1 ? ' ×' + r.intact[k] : ''), true),
      )
      .join('') + small('Recovered parts are in storage.'),
  )
}
const currentDesign = () => (berth === null ? newFit(game) : fitFor(game, berth))
const dirtyYard = () => (designer ? designer.dirty : !sameFit(draft, currentDesign()))
function openYard(id, part, source) {
  berth = id
  draft = { ...(source || currentDesign()) }
  designer = null
  panelError = ''
  if (isGrid(draft)) {
    designer = new Draft(game, { id, fit: draft, equip: part })
    draft = designer.fit
    stage.reset()
  } else {
    slot = part ? parts[part].slot : 'gun'
    if (part) draft[slot] = part
  }
  discard = null
  viewer.reset()
  display('yard')
}
function selectField(label, key, value, options) {
  return `<label class="form-label">${label}<select class="form-select" id="ov-${key}">${options.map(([k, v]) => `<option value="${k}" ${k === value ? 'selected' : ''}>${v}</option>`).join('')}</select></label>`
}
function nameAndOrder() {
  return `<div class="viz-controls"><label class="form-label">Ship name<input class="form-control" maxlength="18" id="ov-name" value="${safe(draft.name)}" autocomplete="off"></label>${selectField(
    'Paint',
    'paint',
    draft.paint,
    ['Orange', 'Turquoise', 'Crimson', 'Gold', 'Violet', 'Emerald'].map((n, i) => [i, n]),
  )}</div><div class="ov-pane" id="ov-order" aria-live="polite">${yardOrder()}</div>`
}
const catalog = { structure: Object.keys(structure).slice(1), ...racks }
const titleOf = (k) => structure[k]?.name || partName(game, parts[k])
function gridSummary(f) {
  const { cells, guns, bays, engines } = profile(game, f).grid
  return (
    cells.length +
    ' parts · ' +
    hullSize(f) +
    ' m · Guns ×' +
    guns.length +
    ' · Engines ×' +
    engines.length +
    ' · Bays ×' +
    bays.length
  )
}
function hullPanel() {
  const d = designer,
    z = d.stats,
    s = d.selection,
    active = d.active !== coreId
  const item = parts[d.tool] || structure[d.tool]
  const why = locked(game, item)
  const stored =
    item.alloy &&
    Math.max(0, spare(game, item) + (berth !== null ? carried(d.original, item) : 0) - carried(draft, item))
  const stats = [
    z.hull + ' hull',
    Math.round(z.thrust) + ' thrust',
    z.fighters + ' fighters',
    Math.round(z.grid.turn * 100) + '% turn',
    z.draw + ' / ' + z.supply + ' power',
  ]
  const port = d.neighbors,
    installed = flightPort(s)
  const equipment = d.kind === 'bay' ? d.tool : installed?.k || 'mixed'
  const launch =
    !d.move && (portHost(s.k) || installed)
      ? note(
          'Flight deck · ' +
            (installed
              ? titleOf(installed.k) + ' · ' + faces[installed.d % 6]
              : 'Choose a bay type and clear exit.'),
        ) +
        selectField(
          'Port equipment',
          'deck',
          equipment,
          racks.bay.map((k) => [k, titleOf(k)]),
        ) +
        row(
          faces
            .map((face, i) =>
              btn(
                'launchFace:' + i,
                face,
                installed?.d % 6 === i && installed.k === equipment && !!s.port,
                !!d.try('port', { kind: equipment, d: i }).error,
              ),
            )
            .join('') + (installed ? btn('unfit', 'Remove port') : ''),
        )
      : ''
  return (
    `<div class="ov-head"><h3>Hull builder</h3>${small(d.cells.length + ' / ' + limit + ' parts · ' + z.grid.span.size.map((x) => x * pitch).join(' × ') + ' m')}</div>` +
    note(
      d.full
        ? 'Hull full · Choose a fitted module to move, swap or remove.'
        : d.move
          ? 'Move ' + titleOf(d.item) + ' · Pick a module, then tap + on its free side.'
          : 'Choose a module and tap + to snap. Tap a fitted part to change it. Drag to rotate.',
    ) +
    `<div class="viz-controls">${selectField('Type', 'kind', d.kind, Object.entries(categories))}${selectField(
      'Module',
      'brush',
      d.tool,
      catalog[d.kind].map((k) => [
        k,
        titleOf(k) + (locked(game, parts[k] || structure[k]) ? ' · Locked' : ''),
      ]),
    )}</div>` +
    small(
      item.text +
        ' · ' +
        (why
          ? why + ' · Trials allowed'
          : (stored ? stored + ' spare · ' : '') +
            prices(2 + (stored ? 0 : item.alloy || 0), stored ? 0 : item.cores) +
            ' per new mount'),
    ) +
    row(
      faces
        .map((face, i) => btn('step:' + i, (port[i] ? 'Select ' : '+ ') + face, false, !port[i] && d.full))
        .join(''),
    ) +
    `<div class="viz-controls">${selectField(
      d.move ? 'Destination' : 'Fitted module',
      'installed',
      d.host,
      d.cells.map((c) => [positionId(c), titleOf(c.k) + ' (' + [c.x, c.y, c.z].join(', ') + ')']),
    )}${
      active
        ? selectField(
            'Facing · ' + Math.floor(s.d / 6) * 90 + '° roll',
            'facing',
            s.d % 6,
            faces.map((n, i) => [i, n]),
          )
        : ''
    }</div>` +
    row(
      btn('pair', d.mirror ? 'Mirror on' : 'Mirror off', d.mirror) +
        btn('move', d.move ? 'Cancel move' : 'Move', d.move, !active) +
        btn('roll', 'Roll', false, !active) +
        btn('swap', 'Swap', false, !active || d.tool === s.k) +
        btn('remove', 'Remove', false, !active) +
        btn('testHit', 'Test hit', false, !active || d.move) +
        btn('undo', 'Undo', false, !d.undo.length) +
        btn('redo', 'Redo', false, !d.redo.length) +
        btn('centerHull', 'Reset view'),
    ) +
    launch +
    (d.cutNote ? `<div role="status" class="text-small">${d.cutNote}</div>` : '') +
    (d.risks.has(d.active)
      ? small(
          'Joint at risk · Losing this part releases ' +
            d.risks.get(d.active).length +
            ' more. Add another route to the core.',
        )
      : '') +
    (panelError ? `<div role="alert" class="text-destructive">${panelError}</div>` : '') +
    selectField(
      'Hull style',
      'style',
      formOf(draft),
      Object.entries(forms).map(([k, v]) => [k, v.name + (locked(game, v) ? ' · ' + locked(game, v) : '')]),
    ) +
    small(forms[formOf(draft)].text) +
    small(stats.join(' · ')) +
    nameAndOrder()
  )
}
function hullAction(action, arg) {
  const d = designer
  let err
  d.cutNote = ''
  if (action === 'testHit') {
    if (d.active === coreId || d.move) return true
    const test = impactTest(d.fit, game.tech)
    const target = test.ship.sections.find((q) => positionId(q.cell) === d.active)
    const bits = test.fire(target)
    if (!bits.length) return true
    d.load(test.remaining)
    d.cutNote =
      'Simulation · ' +
      target.label +
      ' destroyed. ' +
      (bits.length - 1) +
      ' more detached. ' +
      gridSummary(d.fit) +
      '. Undo restores the draft.'
  } else if (action === 'step') err = d.step(+arg)
  else if (action === 'locate' || action === 'installed') d.select(+arg)
  else if (action === 'deck') d.brush(arg)
  else if (action === 'launchFace' || action === 'unfit') {
    const kind = d.kind === 'bay' ? d.tool : flightPort(d.selection)?.k || 'mixed'
    err = d.edit('port', { kind: action === 'unfit' ? null : kind, d: +arg || 0 })
  } else if (action === 'kind') d.brush(catalog[arg][0])
  else if (action === 'brush') d.brush(arg)
  else if (action === 'style') d.load({ ...draft, form: arg }, d.active)
  else if (action === 'facing' || action === 'roll') err = d.turn(action === 'roll' ? 'roll' : +arg)
  else if (action === 'move') d.move = !d.move
  else if (action === 'pair') d.mirror = !d.mirror
  else if (action === 'centerHull') stage.reset()
  else if (action === 'swap') err = d.edit('replace', { kind: d.tool })
  else if (action === 'undo' || action === 'redo') d.back(action === 'redo')
  else if (action === 'undoFit') d.load(d.original)
  else if (['remove', 'basics', 'align'].includes(action))
    err = d.edit(action === 'basics' ? 'fit' : action)
  else if (action === 'paint') d.load({ ...draft, paint: +arg }, d.active)
  else return false
  discard = null
  panelError = err
  draft = d.fit
  display('yard')
  return true
}

function yardPanel() {
  if (designer) return hullPanel()
  const fresh = berth === null
  const z = profile(game, draft),
    p = parts[draft[slot]]
  const next = salvageParts.find((m) => m.need > game.drops)
  const free = modules.filter((m) => spare(game, m) > 0).map((m) => m.name + ' ×' + spare(game, m))
  const gear = modules
    .filter((m) => m.slot === slot)
    .map((m) => {
      const status =
        !fresh && fitFor(game, berth)[slot] === m.id
          ? 'Installed'
          : locked(game, m) ||
            (spare(game, m) ? 'In storage' : m.alloy ? prices(m.alloy, m.cores) : 'Standard')
      return [
        m.id,
        partName(game, m) + ' · ' + (m.draw < 0 ? '+' : '') + Math.abs(m.draw) + ' power · ' + status,
      ]
    })
  if (slot !== 'extra') gear.unshift([null, 'Empty'])
  const title = fresh ? 'New ship' : 'Refit ' + shipName(game, berth)
  const frame = draft.frame
  return (
    `<div class="ov-head"><h3>${title}</h3>${btn('forge', 'Build hull')}${small('Drag to rotate · ' + fleet[frame].length + ' m')}</div>` +
    small(
      [
        z.hull + ' hull',
        (draft.engine ? Math.round(z.thrust) : 0) + ' thrust',
        (draft.bay ? z.fighters : 0) + ' fighters',
        z.mass + ' mass',
        z.draw + ' / ' + z.supply + ' power',
      ].join(' · '),
    ) +
    row(
      sockets.map((k) => btn('mount:' + k.id, k.name + (draft[k.id] ? '' : ' +'), slot === k.id)).join(''),
    ) +
    selectField('Module', 'part', draft[slot], gear) +
    note(p ? p.text : 'Pick a module to complete this mount.') +
    (fresh
      ? selectField(
          'Frame',
          'frame',
          frame,
          fleet.map((f, i) => [i, f.name + ' · ' + (frameLock(game, i) || frameCost(i) + ' alloy')]),
        )
      : '') +
    nameAndOrder() +
    small(
      'Storage · ' +
        (free.join(', ') || 'No spare modules') +
        (next
          ? ' · Next salvage · ' + next.name + ' at ' + game.drops + '/' + next.need + ' cores'
          : ' · All four salvage designs recovered'),
    )
  )
}
function yardOrder() {
  const b = order(game, berth, draft)
  if (discard === 'library') {
    const rows = plans(game)
    const same = onFile(game, draft),
      idx = planIndex(game, draft)
    return (
      note('Save incomplete designs or locked parts without spending resources.') +
      row(
        btn(
          'writePlan',
          same ? 'Saved' : idx < 0 ? 'Save plan' : 'Update plan',
          true,
          same || !validPlan(draft) || (idx < 0 && rows.length >= maxPlans),
        ) +
          btn('keep', 'Back') +
          btn('sample', 'Try Asteria') +
          small(rows.length + ' / ' + maxPlans + ' blueprints'),
      ) +
      row(
        designs
          .map((f, i) => btn('example:' + i, f.name + ' · ' + decode(f.grid).length + ' parts'))
          .join(''),
      ) +
      rows
        .map(
          (
            m,
            j,
          ) => `<div class="ov-rule ov-pane">${small(m.name + ' · ' + hullLabel(m) + ' · ' + (parts[m.gun]?.name || 'Empty'))}
    ${row(btn('copy:' + j, 'New ship') + (berth !== null && m.frame === draft.frame && isGrid(m) === isGrid(draft) ? btn('retro:' + j, 'Refit') : '') + btn('erase:' + j, 'Delete'))}</div>`,
        )
        .join('')
    )
  }
  if (discard === 'overwrite')
    return (
      note('Replace the blueprint for ' + safe(draft.name) + '?') +
      row(btn('savePlan', 'Replace') + btn('library', 'Back'))
    )
  if (discard?.startsWith('erase:'))
    return (
      note('Delete the saved blueprint for ' + plans(game)[+discard.split(':')[1]].name + '?') +
      row(btn('erasePlan', 'Delete') + btn('library', 'Back'))
    )
  if (discard === 'build')
    return (
      note(
        (b.build ? 'Commission ' + safe(draft.name) + ' as flagship' : 'Apply refit') +
          ' for ' +
          prices(b.alloy, b.cores) +
          ' in ' +
          b.days +
          ' days?' +
          (b.stow.length ? ' Returns ' + b.stow.map((k) => parts[k].name).join(', ') + ' to storage.' : ''),
      ) +
      note(
        designer ? gridSummary(draft) : sockets.map((k) => partName(game, parts[draft[k.id]])).join(' · '),
      ) +
      (b.refund ? small('Recover ' + b.refund + ' alloy from removed mounts.') : '') +
      (game.raiders.some((r) => r.eta > game.day && r.eta <= game.day + b.days)
        ? small('A raid will arrive during construction.')
        : '') +
      row(btn('confirmFit', 'Confirm', true) + btn('keep', 'Cancel'))
    )
  if (discard)
    return note('Discard this draft?') + row(btn('discard', 'Discard') + btn('keep', 'Keep editing', true))
  const bill =
    prices(b.alloy, b.cores) + ' · ' + b.days + 'd' + (b.refund ? ' · ' + b.refund + ' alloy returned' : '')
  return (
    small(bill + (b.error ? ' · ' + b.error : '')) +
    row(
      (condition(game, berth)
        ? btn('service:' + berth, 'Damage control', true)
        : btn('review', b.build ? 'Build ship' : 'Apply refit', true, !!b.error)) +
        btn('trial', 'Test flight', false, !b.trial) +
        (b.missing.length
          ? btn('basics', 'Fit basics')
          : designer && b.draw > b.supply
            ? btn('basics', 'Add power')
            : '') +
        (b.issues?.length
          ? btn('align', 'Clear lanes') + btn('locate:' + b.issues[0].at, 'Show conflict')
          : '') +
        (dirtyYard() ? btn('undoFit', 'Reset') : '') +
        (berth !== null || designer ? btn('yard:new', 'New ship') : '') +
        (designer && dirtyYard() ? btn('forge', 'New hull') : '') +
        btn('library', 'Plans') +
        btn('fleet', 'Fleet'),
    )
  )
}
function draftActions(key, action, arg) {
  panelError = ''
  if (designer && hullAction(action, arg)) return
  if (action === 'keep') {
    discard = null
    return display('yard')
  }
  if (action === 'discard') {
    const go = discard
    discard = null
    designer = null
    draft = { ...currentDesign() }
    return command(go)
  }
  if (action === 'writePlan' || action === 'savePlan') {
    if (action === 'writePlan' && planIndex(game, draft) >= 0) discard = 'overwrite'
    else if (commit('plan', draft)) discard = 'library'
    return display('yard')
  }
  if (action === 'erasePlan' && discard?.startsWith('erase:')) {
    commit('forget', +discard.split(':')[1])
    discard = 'library'
    return display('yard')
  }
  if (action === 'confirmFit' && discard === 'build') {
    const r = commit('outfit', { id: berth, fit: draft })
    discard = null
    if (!r) return display('yard')
    display('fleet')
    feedback(r.name + (r.build ? ' commissioned as flagship' : ' refitted'))
    return
  }
  discard = null
  if (action === 'mount') slot = arg
  else if (action === 'undoFit') draft = { ...currentDesign() }
  else if (action === 'trial') return begin('trial')
  else if (action === 'review') discard = 'build'
  else if (action === 'basics') {
    for (const { id } of sockets) draft[id] ??= stock[id]
  } else if (action === 'library' || action === 'erase') discard = key
  else if (
    dirtyYard() &&
    !onFile(game, draft) &&
    !(berth === null && [asteria, ...designs].some((f) => sameFit(draft, fromPlan(game, null, f))))
  )
    discard = key
  else if (['copy', 'retro', 'sample', 'example'].includes(action)) {
    const id = action === 'retro' ? berth : null
    return openYard(
      id,
      null,
      fromPlan(
        game,
        id,
        action === 'sample' ? asteria : action === 'example' ? designs[+arg] : plans(game)[+arg],
      ),
    )
  } else return false
  display('yard')
}
function researchPanel() {
  const s = game
  return `<h3>Research</h3><div class="viz-grid">${research
    .map((t) => {
      const known = has(s, t.id),
        met = canStudy(s, t)
      return `<div class="ov-rule ov-tile"><strong>${t.name}</strong>${note(t.text)}${known ? small('Installed') : met ? btn('study:' + t.id, prices(...t.cost), true, !canPay(s, t.cost)) : !clear(s, t.need) ? btn('select:' + t.need, 'Secure ' + byId[t.need].name) : small('Study ' + techs[t.prev].name + ' first')}</div>`
    })
    .join('')}</div>`
}
function logPanel() {
  return (
    row(
      btn('next', objective(game).task, true) + btn('codes', 'Save codes') + btn('confirm', 'New campaign'),
    ) +
    small(
      game.visited.length +
        ' of ' +
        sites.length +
        ' sites visited · ' +
        game.battles +
        ' battles won · ' +
        weekly(game) +
        ' alloy / week',
    ) +
    game.log
      .slice(0, 7)
      .map((l) => `<div class="ov-rule">${small(date(l.day))} ${note(safe(l.text))}</div>`)
      .join('')
  )
}
function display(tab) {
  page = tab
  canvas.hidden = !['map', 'travel', 'inspect', 'yard', 'service'].includes(tab)
  canvas.classList.toggle('rotates', tab === 'inspect' || tab === 'yard' || tab === 'service')
  canvas.classList.remove('sortie')
  canvas.setAttribute('aria-label', 'Select a planet, or use the destination list for all sites.')
  el('stock').innerHTML =
    `<span>${date(game.day)}</span><strong>${prices(game.alloy, game.cores)}</strong><span>${byId[game.here].name}</span>`
  el('tabs').innerHTML = travel
    ? ''
    : [
        ['map', 'System'],
        ['fleet', 'Fleet'],
        ['yard', 'Shipyard'],
        ['research', 'Research'],
        ['log', 'Log'],
      ]
        .map(([key, title]) => btn(key, title, key === tab))
        .join('')
  if (drillHome && !travel)
    el('stock').innerHTML += row(
      small('Recovery drill · Separate practice') +
        btn('drill', 'Reset drill') +
        btn('exitDrill', 'Exit drill'),
    )
  let content
  if (tab === 'service') {
    canvas.setAttribute(
      'aria-label',
      'Damage control. Drag to rotate. Select a section or its entry below.',
    )
    content = servicePanel()
  }
  if (tab === 'map') content = mapPanel()
  if (tab === 'frontier') {
    const uncharted = sites.filter((site) => !game.visited.includes(site.id))
    content =
      '<h3>' +
      game.visited.length +
      ' of ' +
      sites.length +
      ' sites visited</h3>' +
      note(
        uncharted.length
          ? 'Set a course to one of the remaining destinations.'
          : 'Select a site to return to its orbit.',
      ) +
      row((uncharted.length ? uncharted : sites).map((n) => btn('select:' + n.id, n.name)).join(''))
  }
  if (tab === 'inspect') {
    const fit = fitFor(game, subject),
      a = fleet[frameOf(game, subject)],
      name = shipName(game, subject)
    canvas.setAttribute('aria-label', 'Drag to rotate ' + name)
    content =
      '<h3>' +
      name +
      '</h3>' +
      note(
        isGrid(fit)
          ? gridSummary(fit) + ' · Drag to rotate and pinch or scroll to zoom.'
          : a.type +
              ' · ' +
              a.length +
              ' m · ' +
              a.capacity +
              ' drones. Drag to rotate and pinch or scroll to zoom.',
      ) +
      row(
        btn('fleet', 'Fleet') +
          btn(
            'inspect:' + shipIds(game)[(shipIds(game).indexOf(subject) + 1) % shipIds(game).length],
            'Next carrier',
          ) +
          btn('inspect:' + subject, 'Reset view') +
          (game.owned.includes(subject) ? btn('yard:' + subject, 'Refit') : '') +
          (game.hull === subject ? btn('free', 'Free flight', true) : ''),
      )
  }
  if (tab === 'pilots') content = pilotPanel()
  if (tab === 'bench') content = benchPanel()
  if (tab === 'air') content = flightPanel()
  if (tab === 'fleet') content = fleetPanel()
  if (tab === 'yard') {
    canvas.setAttribute(
      'aria-label',
      designer
        ? 'Tap any module to show free ports. Tap a plus sign to attach. Drag to rotate.'
        : 'Draft ship. Drag to rotate and pinch or scroll to zoom.',
    )
    content = yardPanel()
  }
  if (tab === 'scrap')
    content =
      note(
        'Recycle ' +
          shipName(game, subject) +
          ' for ' +
          Math.floor(chassisCost(fitFor(game, subject)) / 2) +
          ' alloy and return its parts to storage?',
      ) + row(btn('recycle', 'Recycle') + btn('fleet', 'Cancel', true))
  if (tab === 'research') content = researchPanel()
  if (tab === 'log') content = logPanel()
  if (tab === 'travel')
    content = row(btn('skip', 'Skip transfer', true) + small(travel.days + ' days · ' + drive(game)))
  if (tab === 'confirm')
    content =
      note('Replace this campaign with a new one?') +
      row(btn('reset', 'Start over') + btn('map', 'Cancel', true))
  if (tab === 'restore')
    content =
      note('Load the campaign at ' + byId[imported.here].name + ' on ' + date(imported.day) + '?') +
      row(btn('load', 'Load campaign') + btn('map', 'Cancel'))
  if (tab === 'codes')
    content =
      `<label class="form-label">Campaign code<textarea class="form-control" rows="3" id="ov-code" aria-label="Campaign code" spellcheck="false">${packSave(game)}</textarea></label>` +
      row(btn('selectCode', 'Select code') + btn('restore', 'Import pasted code'))
  if (tab === 'result') content = summary
  el('details').innerHTML = content
  for (const img of root.querySelectorAll('img[data-sprite]')) img.src = picture(img.dataset.sprite).src
  fill()
  feedback(hostUnavailable ? 'Use Log → Save codes to keep progress.' : '')
}
function resetScene() {
  navigation?.stop()
  navigation = null
  cancelAnimationFrame(raf)
  travel = null
  scopeSide = null
  g = null
  plane = null
  pending.clear()
  keys.clear()
  paused = false
  armed = false
  clock = 0
}
function returnMap() {
  resetScene()
  selected = game.here
  display('map')
}
function transfer(fast) {
  if (barred(game, 'fly')) return openService()
  const r = commit('fly', { id: selected, fast })
  if (!r) return
  travel = r
  display('travel')
  let start = performance.now()
  const run = (t) => {
    if (travel !== r) return
    const pct = matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 1
      : max(0, min(1, (t - start) / 1750))
    mapDraw(pct)
    if (pct >= 1) returnMap()
    else raf = requestAnimationFrame(run)
  }
  raf = requestAnimationFrame(run)
}
function result() {
  const mode = g.mode
  let report = ''
  if (mode === 'ambush') {
    summary =
      note((g.phase === 'victory' ? 'Fleet intercepted' : 'Carrier disabled') + ' · Practice only') +
      row(btn('home', 'System', true))
    resetScene()
    return display('result')
  }
  if (mode === 'drift') {
    summary =
      '<h3>' +
      (g.phase === 'victory' ? 'Velocity matched' : 'Window closed') +
      '</h3>' +
      small('Peak ' + Math.round(g.peak) + ' u/s · ' + g.impacts + ' impacts · Practice only') +
      row(btn('drift', 'Fly again', true) + btn('home', 'System'))
    resetScene()
    return display('result')
  }
  const hits = incidentLog(g)
  if (g.test) {
    const cut = hits.find((h) => h.cause === h.q && h.q.cell) || hits.find((h) => h.q.cell)
    if (cut && designer) designer.select(positionId(cut.q.cell), false)
    const text =
      (g.phase === 'defeat' ? 'Trial ended' : 'Trial won') +
      ' · ' +
      g.kills +
      ' destroyed · No resources spent.' +
      (cut ? ' Selected ' + cut.q.label + ' · ' + cut.state : '')
    resetScene()
    display('yard')
    feedback(text)
    return
  }
  if (g.phase === 'defeat') {
    if (g.combat) {
      commit('battle', g)
      report =
        '<h3>Carrier disabled</h3>' +
        note('Damage recorded. Request a tow or use reserve crews at a shipyard.') +
        row(btn('service:' + game.hull, 'Damage control', true) + btn('home', 'System'))
    } else
      report =
        `<h3>Carrier lost</h3>` +
        note(
          'Use flak against salvos and fire the jammer during a beam charge. Your checkpoint is ready.',
        ) +
        row(btn(mode, 'Retry', true) + btn('home', 'System'))
  } else if (g.combat) {
    const r = commit('battle', g)
    report =
      `<h3>${r.ending ? 'Sol liberated' : 'Orbit secured'}</h3>` +
      note(
        r.ending
          ? 'The invasion is over. Explore the solar system or take on the remnant at Pluto.'
          : r.battle.type === 'siege'
            ? g.site.after
            : 'Hostiles neutralized.',
      ) +
      small(g.kills + ' destroyed · ' + g.boarded + ' captured · ' + g.intercepts + ' missile intercepts') +
      small('Intact · ' + (manifest(g.prizes) || 'None') + ' · ' + r.lost + ' sections lost') +
      row(btn('salvage', 'Fly salvage', true) + btn('recover', 'Salvage drones') + btn('home', 'Map'))
  } else {
    const r = g.mine ? commit('extract', g.collected) : commit('dock')
    report =
      `<h3>${g.mine ? 'Cargo secured' : 'Wreck recovered'}</h3>` +
      note('Recovered ' + prices(...(r.gain || [r.amount, 0])) + '.') +
      lootUI(r) +
      row(btn('next', objective(game).task, true) + btn('home', 'System'))
  }
  if (game.airDamage)
    report += row(
      shopButton(game.owned.find((i) => game.airDamage[i])) + small('Wing damage and losses carry over.'),
    )
  if (g.pilotReport?.length)
    report += row(
      crewLink() +
        small(
          g.pilotReport
            .map(
              (r) =>
                callsign(r.id) +
                ' +' +
                r.earned +
                ' XP' +
                (r.promoted ? ' · ' + ranks[r.rank] : '') +
                (r.status === 'active' ? '' : ' · ' + r.status),
            )
            .join(' / '),
        ),
    )
  if (g.phase !== 'defeat' && game.damage)
    report += row(serviceButton() + small('Damage carries into the next sortie.'))
  if (hits.length)
    report += `<details><summary>Damage report · ${hits.length} affected</summary>${hits.map(({ a, t, q, state }) => small(t.toFixed(1) + 's · ' + a.name + ' · ' + q.label + (q.cell ? ' ' + [q.cell.x, q.cell.y, q.cell.z].join('/') : '') + ' · ' + state)).join('')}</details>`
  summary = report
  resetScene()
  selected = game.here
  display('result')
}

function begin(mode, entry, formation = game) {
  resetScene()
  if (mode !== 'ambush' && mode !== 'drift' && barred(game, mode)) return openService(game.hull)
  const data = mode === 'trial' ? trialState(game, berth, draft) : formation
  if (!data) return
  g = mode === 'drift' ? new DriftRun(data) : new Flight(data, mode, entry || mode === 'fight')
  for (const a of g.humans) a.sprite = picture(labelArt(data, a.fleetId, true))
  page = 'fly'
  const a = g.ship
  rate = 1
  stamp = performance.now()
  canvas.hidden = false
  canvas.classList.add('sortie')
  canvas.setAttribute(
    'aria-label',
    'Tap a target to lock or empty space to burn. Tap your carrier to brake.',
  )
  plane = new Plane(canvas, g)
  lens = new LiteCamera(plane)
  lens.setMode(currentView)
  canvas.classList.toggle('rotates', !!plane.volume)
  const controls =
    btn('pause', 'Pause') +
    (g.combat ? btn('scope', 'Fire control') + btn('watch', 'Track target') : '') +
    btn('rate', '1×') +
    btn('camera', '3D orbit') +
    btn('helm', 'Helm') +
    btn('cut', 'Cut') +
    btn('brake', 'Brake') +
    btn('boost', 'Boost') +
    btn('lower', '− Alt') +
    btn('raise', '+ Alt') +
    btn('abort', g.mode === 'ambush' ? 'System' : g.test ? 'End trial' : g.combat ? 'Withdraw' : 'Leave')
  el('tabs').innerHTML = controls
  el('stock').innerHTML =
    `<strong>${g.test ? 'Trial · ' : ''}${a.name}</strong><span id="ov-hull"></span><span id="ov-status"></span>`
  let panel = ''
  if (g.combat) {
    const weapons = [0, 6, 1, 2, 3, 4, ...(g.tech.coil ? [7] : []), ...(g.tech.beam ? [5] : [])]
    panel =
      `<div id="ov-scope" hidden></div><div class="ov-order-grid">${weapons.map((i) => `<div>${btn('fire:' + i, labelCode[i] + ' ' + statusNames[i])}<span class="text-small tabular-nums" id="ov-info-${i}">Ready</span></div>`).join('')}</div>` +
      row(
        (g.air
          ? btn('recall', 'Recall') +
            btn('cycleWing', 'Auto') +
            btn('rescue', 'Rescue', true) +
            '<span id="ov-flights"></span>'
          : '') +
          btn('target', 'Target') +
          btn('part', 'Hull') +
          (g.wing ? btn('formation', 'Guard') : '') +
          `<span class="text-small" id="ov-extra"></span>`,
      )
  } else if (g.job)
    panel = row(
      btn('approach', 'Approach', true) + btn('target', 'Next site') + `<span id="ov-extra"></span>`,
    )
  else panel = row(btn('home', 'End flight', true))
  if (g.mode === 'drift') panel = row(btn('approach', 'Start burn', true) + '<span id="ov-extra"></span>')
  const controlsByKey = {
    ArrowLeft: '⇤',
    KeyA: '↶',
    ArrowUp: '↑',
    KeyW: 'Burn',
    KeyS: 'Rev',
    ArrowDown: '↓',
    KeyD: '↷',
    ArrowRight: '⇥',
  }
  el('details').innerHTML =
    '<div id="ov-stick" hidden>' +
    Object.keys(controlsByKey)
      .map(
        (k) => '<button type="button" class="btn" data-stick="' + k + '">' + controlsByKey[k] + '</button>',
      )
      .join('') +
    '</div>' +
    panel
  for (const b of el('stick').children) {
    b.onpointerdown = (e) => {
      e.preventDefault()
      b.setPointerCapture(e.pointerId)
      keys.add(b.dataset.stick)
    }
    b.onlostpointercapture = b.onpointercancel = b.onpointerup = () => keys.delete(b.dataset.stick)
  }
  feedback('')
  fill()
  raf = requestAnimationFrame(loop)
}
function byAction(action) {
  return root.querySelector('[data-do="' + action + '"]')
}
function rename(action, t) {
  const e = byAction(action)
  if (e && e.textContent !== t) e.textContent = t
}
function showScope(a, i) {
  if (!a) return
  scopeSide = a
  const p = a.sections[i]
  selectedSection = i
  if (!a.human && !p.lost) g.part = i
  const r = el('scope')
  r.hidden = false
  const status = (q) => (!a.hp ? 'Lost' : q.lost ? (q.hp ? 'Detached' : 'Lost') : partPercent(q) + '%')
  const repair = a.human && a.hp && !p.lost && p.hp < p.max
  const label = (q) => (a.human ? q.i + 1 + ' · ' : '') + q.label + ' · ' + status(q)
  r.innerHTML =
    row(
      btn('look:target', g.target?.name || 'Target', !a.human, !g.target) +
        btn('look:ship', 'Flagship', a === g.ship) +
        (g.wing ? btn('look:wing', 'Escort', a === g.wing) : '') +
        btn('endScope', 'Done'),
    ) +
    (a.human
      ? selectField(
          'Module',
          'focus',
          i,
          a.sections.map((q) => [q.i, label(q)]),
        )
      : row(a.sections.map((q) => btn('aim:' + q.i, label(q), i === q.i, q.lost)).join(''))) +
    (repair ? row(btn('patch', g.priority?.q === p ? 'Priority set' : 'Repair first')) : '') +
    small(
      a.human
        ? a.name +
            ' · ' +
            (p.lost
              ? 'Yard rebuild after victory'
              : Math.ceil(p.hp) + ' / ' + p.max + ' health · ' + Math.round(a.bus * 100) + '% power')
        : tactics[i] +
            ' Intact · ' +
            (a.sections
              .filter((q) => q.loot && q.hp === q.max)
              .map((q) => parts[q.loot].name)
              .join(', ') || 'None'),
    )
  drawScope()
}
function scopePick(x, y) {
  const a = scopeSide
  const q = faces3d
    .slice()
    .reverse()
    .find((f) =>
      f.list.every((p, i) => {
        const j = f.list[(i + 1) % f.list.length]
        return (j.x - p.x) * (y - p.y) >= (j.y - p.y) * (x - p.x)
      }),
    )
  if (q?.id == null) return
  const part = a.stats?.grid ? a.sections.find((p) => positionId(p.cell) === q.id) : a.sections[q.id]
  if (part && !part.lost) showScope(a, part.i)
}
function drawScope() {
  const { w, h, dpr } = plane
  const a = scopeSide,
    p = a.sections[selectedSection],
    o = { x: 0, y: 0, z: 0 }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.drawImage(plane.background, 0, 0, w, h)
  viewer.camera(
    -0.43 + viewer.twist,
    Math.min(1.54, Math.max(-1.53, 0.85 + viewer.tilt)),
    280,
    Math.min(w * 0.75, h * 1.08) * 2.8 * viewer.zoom,
    o,
    w / 2,
    h / 2,
  )
  faces3d = drawObject(ctx, viewer, liveKit(a), o, 1, PI, 0, a) || []
  if (!p.lost && a.hp) {
    const u = litePivot(viewer, a, p)
    ctx.strokeStyle = a.human ? '#80e9ff' : '#ffb350'
    ctx.lineWidth = 2.4
    ctx.beginPath()
    ctx.arc(u.x, u.y, Math.max(13, h * 0.065), 0, 2 * PI)
    ctx.stroke()
  }
}
function updateFlight() {
  const a = g.ship
  const pad = Math.ceil(a.hp)
  update('hull', pad + ' / ' + a.max + ' HP' + (a.maxShield ? ' · ' + Math.ceil(a.shield) + ' shield' : ''))
  update(
    'status',
    (g.mode === 'drift'
      ? 'Drift run'
      : g.combat
        ? g.alive.length + ' hostile' + (g.alive.length === 1 ? '' : 's')
        : g.mine
          ? g.collected.length + ' / 3 deposits'
          : g.wreck
            ? 'Recovery'
            : 'Free flight') +
      ' · Alt ' +
      (g.orbit ? rangeText(g, a.z) : Math.round(a.z)) +
      ' · ' +
      flightSpeed(g, speed(a)) +
      ' · Stop ' +
      rangeText(g, plane.prediction.stop.distance) +
      (Math.abs(g.altitude - a.z) > 3 ? ' → ' + flightDistance(g, g.altitude) : ''),
  )
  el('stick').hidden = !g.direct
  rename('helm', g.direct ? 'Helm on' : 'Helm')
  rename('pause', paused ? 'Resume' : 'Pause')
  rename('boost', armed ? 'Boost on' : 'Boost')
  rename('rate', rate + '×')
  rename('camera', ['3D orbit', 'Follow', 'Overhead'][currentView])
  let hint = paused ? 'Tactical pause · Queue orders, then resume' : ''
  if (g.combat) {
    rename('target', g.target?.name || 'Target')
    rename(
      'part',
      systems[g.part] +
        (g.part && g.target
          ? ' ' + Math.ceil((100 * g.target.sections[g.part].hp) / g.target.sections[g.part].max) + '%'
          : ''),
    )
    rename('formation', ['Guard', 'Screen', 'Flank'][g.form])
    update(
      'extra',
      Math.round(g.heat) +
        '% heat · ' +
        Math.round(g.boost) +
        '% boost' +
        (g.lost ? ' · ' + g.lost + ' parts lost' : ''),
    )
    for (let i = 0; i < 8; i++) {
      const full = i === 2 && g.humans.every((a) => (a.hp === a.max && !patches(a).length) || !a.hp)
      const hot = (i === 7 && g.heat > 74) || (i === 5 && g.heat > 100 - g.ship.stats.lanceHeat)
      const lost = g.offline(i)
      if (lost && byAction('fire:' + i)) byAction('fire:' + i).disabled = true
      update(
        'info-' + i,
        lost
          ? 'Lost'
          : i === 1 && g.air?.carriers.includes(g.ship) && !pending.has(i)
            ? g.air.for(g.ship).filter(canLaunch).length + ' ready'
            : pending.has(i)
              ? 'Queued'
              : g.cds[i] > 0
                ? Math.ceil(g.cds[i]) + 's'
                : full
                  ? 'Full'
                  : hot
                    ? 'Hot'
                    : 'Ready',
      )
    }
    if (g.air) {
      const rescue = byAction('rescue')
      const pending = beacons(g)
      rescue.hidden = !pending.length
      if (pending.length) {
        rescue.disabled = !hasRescuer(g)
        rename(
          'rescue',
          rescue.disabled
            ? 'Deck offline'
            : 'B · Rescue ' + (pending.length > 1 ? pending.length : pending[0].name),
        )
      }
      update(
        'flights',
        g.air.units
          .map(
            (d) =>
              tail(d) +
              (d.pilot ? ' · ' + callsign(d.pilot.id) : '') +
              ' ' +
              (canLaunch(d)
                ? 'ready'
                : d.reserve && !d.airborne && d.hp
                  ? 'reserve'
                  : d.phase === 'service'
                    ? 'repair + rearm'
                    : d.pod
                      ? d.pod.secured
                        ? 'safe'
                        : d.pod.drone
                          ? 'rescue inbound'
                          : 'SOS'
                      : d.phase) +
              ' ' +
              craftPercent(d) +
              '% · ' +
              d.ammo +
              '/' +
              d.spec.ammo +
              (d.cycle ? ' ↻' : ''),
          )
          .join(' · '),
      )
    }
    if (!hint && g.alive.some((b) => b.charge > 0)) hint = 'Beam lock · Burn sideways or jam'
    if (
      !hint &&
      g.missiles.some((m) => !m.human && m.wait <= 0 && hypot(m.x - a.x, m.y - a.y, m.z - a.z) < 525) &&
      !g.cds[6]
    )
      hint = 'Incoming missiles · Fire flak'
    if (!hint && g.swarm.length) hint = 'Hostile drones · Flak or jammer'
    if (!hint && g.obstruction) hint = 'Cover blocks the shot. Change altitude or move around the asteroid.'
    if (!hint)
      hint = g.dest
        ? 'Autopilot active'
        : g.elapsed < 10
          ? 'Tap a target or plot a burn. Cannons fire automatically.'
          : g.flip
            ? 'Flip and burn'
            : speed(a) > 2
              ? 'Coasting'
              : 'Holding position'
  } else if (g.job) {
    const working = g.status === 'Docking' || g.status === 'Mining'
    update(
      'extra',
      working
        ? g.status + ' · ' + Math.floor(g.job.progress * 100) + '%'
        : g.dest
          ? 'Closing'
          : g.mine
            ? '+' + (yieldFor(game.here, g.job.quality) + g.ship.stats.mining) + ' alloy'
            : 'Dock for bonus salvage',
    )
    if (!hint)
      hint = g.mine
        ? 'Tap a deposit to fly there. Drones mine automatically when you slow down.'
        : 'Approach until the docking meter fills.'
  }
  if (!hint && !g.combat && !g.job)
    hint = 'Free flight · Tap to maneuver, drag to orbit or use the altitude controls.'
  if (g.mode === 'drift') {
    rename('approach', ['Start burn', 'Cut', 'Flip & burn', 'Approach'][g.stage])
    update(
      'extra',
      [
        'Burn to ' + g.goal + ' u/s',
        'Coast for 1 s',
        'Brake to a stop',
        'Relative ' +
          relativeSpeed(a, g.job).toFixed(1) +
          ' u/s · ' +
          Math.floor(100 * g.job.progress) +
          '%',
      ][g.stage],
    )
    hint =
      'Practice · ' +
      (g.stage === 3 ? 'Hold below 4 u/s alongside the wreck.' : 'Tap the highlighted order to advance.')
  }
  if (g.orbit?.entry && g.elapsed < 7)
    hint =
      (g.orbit.alert ? 'Hidden aft · ' + g.orbit.alert.toFixed(1) + ' s · Salvo to fire' : 'Tracked') +
      ' · ' +
      (a.z < -0.5 ? 'Below' : a.z > 0.5 ? 'Above' : 'On') +
      ' fleet plane'
  const warning = plane.prediction.threat
  if (g.dest?.safe) hint = 'Sector edge · Return burn'
  else if (warning?.closing > 18) hint = 'Impact in ' + warning.seconds.toFixed(1) + ' s'
  else if (g.bump && g.elapsed - g.bump.when < 1.4) hint = 'Contact · ' + flightSpeed(g, g.bump.speed)
  update('feedback', scopeSide ? 'Drag to rotate · Pick a section' : hint)
}
function loop(t) {
  if (!g) return
  const dt = paused ? 0 : max(0, min(0.1, (t - stamp) / 1000)) * 0.84 * rate
  stamp = t
  const axis = (a, b) => Number(keys.has(a)) - Number(keys.has(b))
  const x = axis('KeyD', 'KeyA') || axis('ArrowRight', 'ArrowLeft'),
    y = axis('KeyS', 'KeyW') || axis('ArrowDown', 'ArrowUp')
  const local = plane.volume ? lens.relative(x, y) : { x: plane.rotate ? -y : x, y: plane.rotate ? x : y }
  const stick = g.direct
    ? {
        throttle: axis('KeyW', 'KeyS'),
        spin: axis('KeyD', 'KeyA'),
        pitch: axis('ArrowUp', 'ArrowDown'),
        slide: axis('ArrowRight', 'ArrowLeft'),
      }
    : local
  g.steering = { ...stick, brake: keys.has('KeyX'), boost: armed || keys.has('ShiftLeft') }
  if (g.boost <= 0) armed = false
  clock += dt
  while (clock >= STEP) {
    g.tick()
    clock -= STEP
  }
  for (const e of g.drain()) plane.fx(e)
  if (!plane.prediction || g.elapsed - plane.prediction.at >= 0.066) plane.prediction = guidance(g)
  if (!scopeSide) plane.draw(dt)
  updateFlight()
  if (g.phase !== 'active') {
    result()
    return
  }
  raf = requestAnimationFrame(loop)
}
function command(key) {
  const [action, arg] = key.split(':')
  if (navigation) return navigation.command(arg)
  if (action === 'orbit' || action === 'flank') {
    if (action === 'flank' && interceptBlocker(game) != null) return openService()
    page = 'orbit'
    canvas.classList.add('rotates')
    el('tabs').replaceChildren()
    canvas.setAttribute('aria-label', 'Orbit plot. Amber marks the flip. Dashes predict unpowered flight.')
    navigation = widgetOrbit(
      game,
      selected,
      ctx,
      drawImage,
      el('details'),
      btn,
      row,
      note,
      commit,
      returnMap,
      action === 'flank',
      (entry, state) => begin(entry.practice ? 'ambush' : 'fight', entry, state),
    )
    return fill()
  }
  if (g) {
    if (action === 'home') {
      returnMap()
      return
    }
    if (action === 'abort') {
      if (g.mode === 'ambush') return returnMap()
      if (g.test) {
        resetScene()
        return display('yard')
      }
      paused = true
      keys.clear()
      rename('abort', g.combat ? 'Withdraw · 1d?' : 'Leave?')
      if (g.combat) feedback('Damage will carry over. No salvage on withdrawal.')
      byAction('abort').dataset.do = 'exit'
      return
    }
    if (action === 'exit') {
      if (g.combat) {
        if (!commit('withdraw', g)) return
        resetScene()
        if (survivors(game).length) {
          pilotId = undefined
          return display('pilots')
        }
        if (game.damage) return openService()
      }
      returnMap()
      return
    }
    if (byAction('exit')) {
      rename('exit', g.combat ? 'Withdraw' : 'Leave')
      feedback('')
      byAction('exit').dataset.do = 'abort'
    }
    if (g.combat && (action === 'scope' || action === 'endScope')) {
      if (scopeSide) {
        scopeSide = null
        el('scope').hidden = true
        rename('scope', 'Fire control')
        if (!surveyWasPaused && paused) command('pause')
        return
      }
      if (!g.target) return
      surveyWasPaused = paused
      if (!paused) command('pause')
      viewer.reset()
      rename('scope', 'Close control')
      return showScope(g.target, g.part)
    }
    if (action === 'pause' && scopeSide) {
      surveyWasPaused = false
      return command('scope')
    }
    if (scopeSide) {
      if (action === 'look') return showScope(g[arg], arg === 'target' ? g.part : 0)
      if (action === 'aim') return showScope(scopeSide, +arg)
      if (action === 'patch') {
        g.priority = { ship: scopeSide, q: scopeSide.sections[selectedSection] }
        if (!g.cds[2] && !g.offline(2)) pending.add(2)
        return showScope(scopeSide, selectedSection)
      }
    }
    if (action === 'pause') {
      paused = !paused
      keys.clear()
      if (!paused) {
        for (const i of pending) g.command(i)
        pending.clear()
        stamp = performance.now()
      }
    }
    if (action === 'rate') rate = rate === 1 ? 2 : rate === 2 ? 0.5 : 1
    if (action === 'boost') armed = !armed
    if (action === 'cut' || action === 'helm' || action === 'brake') keys.clear()
    if (action === 'helm') g.direct = !g.direct
    if (action === 'cut' || action === 'helm') g.cut()
    if (action === 'brake') g.brake()
    if (action === 'watch' && g.combat && g.target) {
      lens.watch = !lens.watch
      lens.subject = lens.linger = null
      lens.setMode(lens.watch ? 0 : currentView)
      rename('watch', lens.watch ? 'Stop tracking' : 'Track target')
      canvas.classList.toggle('rotates', !!plane.volume)
    }
    if (action === 'camera') {
      if (lens.watch) {
        lens.watch = false
        rename('watch', 'Track target')
      }
      currentView = (currentView + 1) % 3
      lens.setMode(currentView)
      canvas.classList.toggle('rotates', !!plane.volume)
    }
    if (action === 'zero') g.level(0)
    if (action === 'center') lens.reset()
    if (action === 'raise' || action === 'lower') g.level(action === 'raise' ? 1 : -1)
    if (action === 'target') g.cycle()
    if (action === 'part') g.subsystem()
    if (scopeSide && (action === 'part' || action === 'target')) showScope(g.target, g.part)
    if (action === 'formation') g.form = (g.form + 1) % 3
    if (action === 'approach') g.approach()
    if (action === 'rescue') return dispatch(g)
    if (action === 'recall' || action === 'cycleWing') {
      if (action === 'recall') pending.delete(1)
      g.air.order(g, action === 'recall' ? 'recall' : 'cycle', g.air.units)
    }
    if (action === 'fire') {
      if (!paused) g.command(+arg)
      else if (pending.has(+arg)) pending.delete(+arg)
      else if (!g.cds[+arg]) pending.add(+arg)
    }
    return
  }
  if (travel) {
    if (action === 'skip') returnMap()
    return
  }
  if (action === 'pilots') {
    if (page !== 'bench') pilotId = undefined
    return display('pilots')
  }
  if (page === 'pilots' && (action === 'rescuePilots' || action === 'assignPilot')) {
    const result = commit(
      action,
      action === 'assignPilot' ? { id: pilotId, post: +el('cockpit').value } : undefined,
    )
    display('pilots')
    if (result)
      feedback(
        result.pilots
          ? 'Recovered · ' + result.pilots.length
          : callsign(pilotId) + ' assigned to ' + result.tail,
      )
    return
  }
  if (action === 'bench') {
    subject = +arg
    ticket = { id: subject, index: 'all', where: port(game) ? 'yard' : 'carrier', kits: false }
    reviewing = false
    return display('bench')
  }
  if (page === 'bench' && ['site', 'tail', 'bookWing', 'backWing', 'payWing', 'useKit'].includes(action)) {
    let r
    if (action === 'site') ticket.where = arg
    if (action === 'tail') ticket.index = arg === 'all' ? arg : +arg
    if (action === 'useKit') ticket.kits = !ticket.kits
    if (action === 'payWing' && reviewing) {
      r = commit('serviceWing', ticket)
      ticket.index = 'all'
      ticket.kits = false
    }
    reviewing = action === 'bookWing'
    display('bench')
    if (r) feedback(wingLog(r))
    return
  }
  if (action === 'air') {
    subject = +arg
    smallCraft = fitFor(game, subject).wing?.[0] || game.hangar?.[0] || presets[1]
    return display('air')
  }
  if (page === 'air' && ['pickCraft', 'scrapCraft', 'embark', 'land', 'fileCraft'].includes(action)) {
    if (action === 'pickCraft') smallCraft = game.hangar[+arg]
    else if (action === 'scrapCraft') commit(action, +arg)
    else if (['embark', 'land', 'fileCraft'].includes(action)) {
      const list = copyWing(fitFor(game, subject).wing || [])
      if (action === 'land') {
        if (!--list[+arg].n) list.splice(+arg, 1)
      } else {
        const c = {
          name: el('pilot').value.trim(),
          kit: Array.from({ length: 6 }, (_, i) => el('air' + i).value).join(''),
        }
        if (action === 'fileCraft') {
          if (!commit('craft', c)) return feedback('Check name or design limit')
          smallCraft = c
          return display('air')
        }
        const other = list[designIndex(list, c)]
        if (!other) list.push({ ...c, n: 1 })
        else if (other.kit === c.kit) other.n++
        else other.kit = c.kit
        if (!remapWing(game, subject, list)) return feedback('Use Wing service before refitting.')
        if (!commit('assignWing', { id: subject, wing: list }))
          return feedback('Check berths and craft name')
        smallCraft = c
        return display('air')
      }
      if (!commit('assignWing', { id: subject, wing: list }))
        return feedback('Use Wing service before removing this craft.')
    }
    return display('air')
  }
  if (page === 'yard' && draftActions(key, action, arg) !== false) return
  if (action === 'drill') {
    drillHome ??= game
    game = readSave(JSON.stringify(disabledDrill))
    return openService()
  }
  if (action === 'exitDrill' && drillHome) {
    game = drillHome
    drillHome = null
    return returnMap()
  }
  if (action === 'service') return openService(arg == null ? undefined : +arg)
  if (['serviceJob', 'fitPart', 'reconnect', 'tow', 'recoverHere'].includes(action))
    return serviceCommand(action, arg)
  if (action === 'forge') return openYard(null, null, newGrid(game))
  if (action === 'yard') return openYard(arg === 'new' ? null : arg == null ? game.hull : +arg)
  if (action === 'install') {
    if (condition(game))
      return openService(
        game.hull,
        vessel(game).sections.find((q) => q.lost && q.slot === parts[arg]?.slot)?.i,
        '',
        arg,
      )
    return openYard(game.hull, arg)
  }
  if (action === 'scrap') {
    subject = +arg
    return display('scrap')
  }
  if (action === 'recycle') {
    commit('recycle', subject)
    return display('fleet')
  }
  if (['map', 'fleet', 'research', 'log', 'confirm', 'codes'].includes(action)) return display(action)
  if (action === 'inspect') {
    subject = +arg
    if (condition(game, subject)) return openService(subject)
    viewer.reset()
    return display('inspect')
  }
  if (action === 'selectCode') {
    el('code').select()
    return
  }
  if (action === 'restore') {
    imported = unpackSave(el('code').value)
    if (imported) display('restore')
    else feedback('That campaign code is invalid. No progress changed.')
    return
  }
  if (action === 'reset' || action === 'load') {
    game = action === 'reset' ? newCampaign() : imported
    persist()
    returnMap()
    return
  }
  if (action === 'home') return returnMap()
  if (action === 'next') {
    const goal = objective(game)
    if (goal.kind === 'explore') return display('frontier')
    selected = goal.id
    display(goal.kind === 'research' ? 'research' : 'map')
    return
  }
  if (action === 'gate') {
    const [key, id] = gate(game, selected)
    if (key === 'tech') display('research')
    else {
      selected = id
      display('map')
    }
    return
  }
  if (action === 'select') {
    selected = arg
    display('map')
    return
  }
  if (action === 'fly' || action === 'fast') return transfer(action === 'fast')
  if (['fight', 'salvage', 'free', 'extract', 'drift'].includes(action)) return begin(action)
  if (['commission', 'flag', 'escort', 'solo'].includes(action)) {
    commit(action === 'solo' ? 'escort' : action, action === 'solo' ? null : +arg)
    return display('fleet')
  }
  if (action === 'study') {
    commit('research', arg)
    returnMap()
    feedback(techs[arg].name + ' installed')
    return
  }
  if (action === 'recover' || action === 'auto' || action === 'build' || action === 'defend') {
    if (action === 'auto' && barred(game, 'extract')) return openService(game.hull)
    const r = action === 'auto' ? commit('extract', [0, 0, 0]) : commit(action, arg)
    returnMap()
    if (r?.loot?.length) el('details').insertAdjacentHTML('afterbegin', lootUI(r))
    if (r)
      feedback(
        r.gain
          ? 'Recovered ' + prices(...r.gain)
          : r.amount
            ? 'Refined ' + r.amount + ' alloy'
            : action === 'build'
              ? 'Mine online'
              : 'Raid intercepted',
      )
  }
}
root.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-do]')
  if (b && !b.disabled) command(b.dataset.do)
})
root.addEventListener('input', (e) => {
  if (page === 'yard' && e.target === el('name')) {
    draft.name = e.target.value
    discard = null
    el('order').innerHTML = yardOrder()
  }
})
root.addEventListener('change', (e) => {
  if (navigation) return navigation.command(e.target.dataset.nav, e.target.value)
  if (page === 'pilots' && e.target === el('person')) {
    pilotId = +e.target.value
    return display('pilots')
  }
  if (page === 'service' && e.target === el('mount')) return openService(subject, +e.target.value)
  if (page === 'service' && e.target === el('servicing')) return openService(+e.target.value)
  if (scopeSide && e.target === el('focus')) return command('aim:' + e.target.value)
  if (page === 'yard' && e.target.tagName === 'SELECT') {
    const key = e.target.id
    if (designer) {
      hullAction(key.slice(3), e.target.value)
      root.querySelector('#' + key)?.focus({ preventScroll: true })
      return
    }
    if (e.target === el('part')) draft[slot] = e.target.value === 'null' ? null : e.target.value
    if (e.target === el('frame')) draft.frame = +e.target.value
    if (e.target === el('paint')) draft.paint = +e.target.value
    discard = null
    display('yard')
    root.querySelector('#' + e.target.id)?.focus({ preventScroll: true })
    return
  }
  if (e.target === el('site')) command('select:' + e.target.value)
})
canvas.addEventListener('click', (e) => {
  const bounds = canvas.getBoundingClientRect()
  const x = e.clientX - bounds.left,
    y = e.clientY - bounds.top
  if (page === 'map' && !g && !travel) {
    const d = (a) => hypot(a.x - x, a.y - y)
    const p = hitAreas.filter((a) => d(a) < max(22, a.r + 15)).sort((a, b) => d(a) - d(b))[0]
    if (p) {
      selected = p.id
      display('map')
    }
  }
})
window.addEventListener('keydown', (e) => {
  if (!g || e.ctrlKey || e.altKey || e.metaKey || e.repeat) return
  if (e.code.startsWith('Arrow')) e.preventDefault()
  const combo = {
    KeyB: 'rescue',
    KeyX: 'brake',
    KeyY: 'helm',
    KeyN: 'cut',
    KeyI: 'scope',
    KeyJ: 'watch',
    KeyC: 'part',
    KeyT: 'target',
    KeyG: 'formation',
    KeyQ: 'lower',
    KeyE: 'raise',
    KeyZ: 'zero',
    KeyV: 'camera',
    Home: 'center',
    Enter: 'approach',
    Space: 'pause',
    KeyP: 'pause',
  }[e.code]
  if (e.code === 'Enter' && e.target.tagName === 'BUTTON') return
  if (combo) {
    e.preventDefault()
    command(combo)
  }
  if (e.code.startsWith('Arrow')) e.preventDefault()
  keys.add(e.code)
  const i = labelCode.indexOf(e.key.toUpperCase())
  if (i >= 0 && byAction('fire:' + i)) command('fire:' + i)
})
window.addEventListener('keyup', (e) => keys.delete(e.code))
window.addEventListener('blur', () => {
  navigation?.pause()
  keys.clear()
  if (g) paused = true
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) navigation?.pause()
  if (document.hidden && g) paused = true
})
new ResizeObserver(fill).observe(canvas)
display('map')
Promise.all(
  Object.keys(assets).map((key) =>
    picture(key)
      .decode()
      .catch(() => null),
  ),
).then(() => {
  if (!g) fill()
})
