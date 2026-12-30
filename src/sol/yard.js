import { validName, validWing, copyWing, occupied } from './airframe.js'
import { refitCrew, relief } from './pilots.js'
import { remapWing, saveWing } from './airCondition.js'
export { validName }
// One equipment ledger for the campaign, the 3D yard, live flight and the
// portable edition. Hull ids 0–3 are the original carriers. A commissioned
// custom ship owns an independent id, even on the same type of truss.
import { condition, mounts } from './integrity.js'
import { fleet } from '../fleet.js'
import {
  isGrid,
  validForm,
  formOf,
  forms,
  structure as shapes,
  validGrid,
  decode,
  gridFit,
  installed,
  cell,
  platformCost,
  hazards,
  limit,
  modelSpan,
  pitch,
} from './grid.js'
import { gridBus, gridProfile } from './balance.js'
import { byId, hullPlans, techs } from './atlas.js'

export const sockets = [
  ['gun', 'Weapons', 'crosshair', 'battery'],
  ['engine', 'Engines', 'engine', 'main'],
  ['bay', 'Drone bay', 'drone', 'mixed'],
  ['power', 'Power', 'arc', 'solar'],
  ['extra', 'Utility', 'base', 'bare'],
].map(([id, name, icon, standard]) => ({ id, name, icon, standard }))
export const paint = ['#fb812e', '#36d3e2', '#ee475e', '#ffc840', '#ac87ff', '#74d795']
export const maxShips = 12
export const maxPlans = 8
// A playable worked example, independent of anyone's save or current tech.
export const asteria = {
  frame: 0,
  name: 'Asteria',
  paint: 4,
  gun: 'spinal',
  engine: 'vector',
  bay: 'hive',
  power: 'double',
  extra: 'ring',
}
export const stock = Object.fromEntries(sockets.map((o) => [o.id, o.standard]))

// Positive draw consumes bus capacity. A negative value supplies it.
// Mass is an offset from the stock ship's dry mass of 100 game units.
// A numeric prerequisite is lifetime recovered cores, never unspent balance.
const choices = {
  gun: [
    ['battery', 'Fleet battery', 'Autocannons plus all researched railguns and lances.', 3, 0, 0],
    ['rotary', 'Rotary cannon', '+50% gun damage and more heat. Kinetic fire only.', 3, 2, 6],
    ['bastion', 'Flak battery', 'Twice the flak and point defense rate. Six missiles per salvo.', 3, 3, 8],
    [
      'spinal',
      'Mass driver',
      'Piercing rail slugs hit 36% harder. Twin research adds a barrel.',
      5,
      6,
      24,
      2,
      12,
    ],
    [
      'prism',
      'Prism lance',
      'A focused lance hits 25% harder and uses 40 heat. No railgun.',
      6,
      4,
      28,
      2,
      'beam',
    ],
  ],
  engine: [
    ['main', 'Fleet engines', 'Standard thrust and travel time. Uses the latest fleet drive.', 2, 0, 0],
    ['boost', 'Torch cluster', '+45% thrust. Transfer time increases by 16%.', 2, 3, 7],
    [
      'vector',
      'Vector drive',
      '+25% thrust and 12% shorter transfers. Recovered steering vanes.',
      3,
      1,
      16,
      1,
      2,
    ],
    ['cruise', 'Ion array', '35% shorter transfers. Thrust drops by 10%.', 3, -2, 16, 1, 'ion'],
    [
      'rift',
      'Inertial core',
      '+50% thrust and 40% shorter transfers. High power draw.',
      5,
      2,
      32,
      2,
      'fold',
    ],
  ],
  bay: [
    ['mixed', 'Multi-role bay', 'Balanced strike, repair, reconnaissance and jamming wings.', 2, 0, 0],
    ['strike', 'Strike deck', 'Two more fighters per launch. Repairs are 25% weaker.', 3, 4, 8],
    ['drill', 'Prospector bay', '+4 alloy per deposit. Mines faster. One fewer fighter.', 2, 3, 6],
    ['hospital', 'Tender bay', '+55% repair output and 35% faster jammer reloads.', 3, 2, 10],
    ['hive', 'Swarm forge', 'Two extra fighters. All drone reloads are 24% shorter.', 4, 4, 24, 2, 6],
  ],
  power: [
    ['solar', 'Solar wings', 'Ten power units. Standard photovoltaic wings.', -10, 0, 0],
    ['slim', 'Folding panels', 'A lighter hull with seven power units.', -7, -8, 5],
    ['double', 'Split arrays', 'Fifteen power units from two banks of solar cells.', -15, 9, 12],
    ['core', 'Flux reactor', 'Eighteen power units from a captured field generator.', -18, 2, 36, 3, 20],
  ],
  extra: [
    ['bare', 'Open collar', 'Leave the service collar clear to minimize mass.', 0, 0, 0],
    ['armor', 'Armor plates', 'Add 340 hull points. Slower under thrust.', 1, 12, 12],
    ['radiator', 'Cooling fins', 'Increase heat dissipation by 50%.', 2, 3, 9],
    [
      'ring',
      'Habitat ring',
      'Phalanx crew quarters. +150 hull and 40% stronger repairs.',
      2,
      8,
      22,
      0,
      'mars',
    ],
    [
      'veil',
      'Shield coils',
      'Add a regenerating shield worth 26% of hull on top of fleet shielding.',
      4,
      5,
      24,
      2,
      'screen',
    ],
  ],
}
export const modules = Object.values(sockets).flatMap(({ id: slot }) =>
  choices[slot].map(([id, name, text, draw, mass, alloy, cores = 0, need]) => ({
    id,
    slot,
    name,
    text,
    draw,
    mass,
    alloy,
    cores,
    need,
  })),
)
export const parts = Object.fromEntries(modules.map((p) => [p.id, p]))
export const salvageParts = modules
  .filter((p) => typeof p.need === 'number')
  .sort((a, b) => a.need - b.need)
export const recovered = (s, p) => Number(typeof p.need === 'number' && s.drops >= p.need)
export const newLoot = (before, after) => salvageParts.filter((p) => p.need > before && p.need <= after)
export const locked = (s, p) => {
  const need = p.need
  if (!need) return ''
  if (typeof need === 'number') return s.drops < need ? 'Salvage ' + need + ' cores in total' : ''
  if (need === 'mars') return s.cleared.includes('mars') ? '' : 'Secure Mars'
  return s.tech.includes(need) ? '' : 'Research ' + techs[need].name
}
export const frameCost = (frame) => (frame === 0 ? 20 : hullPlans[frame].cost)
export const chassisCost = (f) => (isGrid(f) ? platformCost(decode(f.grid)) : frameCost(f.frame))
export const hullLabel = (f) => (isGrid(f) ? 'Custom hull' : fleet[f.frame].name)
export const hullSize = (f) =>
  isGrid(f) ? modelSpan(decode(f.grid)).length * pitch : fleet[f.frame].length
export const newGrid = (s) => gridFit(newFit(s), [cell()])
export const frameLock = (s, frame) => {
  const need = hullPlans[frame].need
  return need && !s.cleared.includes(need) ? 'Secure ' + byId[need].name : ''
}
export function fitFor(s, id = s.hull) {
  return s.yard?.ships[id] || { name: fleet[id].name, frame: id, paint: 0, ...stock }
}
export const frameOf = (s, id = s.hull) => s.yard?.ships[id]?.frame ?? id
export const shipName = (s, id = s.hull) => s.yard?.ships[id]?.name ?? fleet[id].name
export const shipIds = (s) => [0, 1, 2, 3, ...s.owned.filter((i) => i >= 4)]
export const emptyId = (s) =>
  Array.from({ length: maxShips - 4 }, (_, i) => i + 4).find((i) => !s.owned.includes(i))
export function newFit(s, frame = 0) {
  const names = [
    'Kestrel',
    'Meridian',
    'Artemis',
    'Pioneer',
    'Zenith',
    'Halcyon',
    'Odyssey',
    'Resolute',
    'Horizon',
    'Atlas',
    'Aurora',
    'Dauntless',
    'Kepler',
  ]
  const name = names.find((n) => !nameTaken(s, n))
  return { frame, name, paint: 1, gun: null, engine: null, bay: null, power: null, extra: 'bare' }
}
const nameTaken = (s, name, id) =>
  shipIds(s).some((k) => k !== id && shipName(s, k).toUpperCase() === name.toUpperCase())
const validFrame = (f) => Number.isInteger(f) && !!fleet[f]
const validPaint = (p) => Number.isInteger(p) && !!paint[p]
const cleanFit = (f) => ({
  frame: f.frame,
  name: f.name,
  paint: f.paint,
  ...(isGrid(f) ? { grid: f.grid } : {}),
  ...(f.wing?.length ? { wing: copyWing(f.wing) } : {}),
  ...(f.form ? { form: f.form } : {}),
  ...Object.fromEntries(sockets.map(({ id }) => [id, f[id]])),
})
export const sameFit = (a, b) =>
  a.frame === b.frame &&
  a.grid === b.grid &&
  JSON.stringify(a.wing || []) === JSON.stringify(b.wing || []) &&
  formOf(a) === formOf(b) &&
  a.name === b.name &&
  a.paint === b.paint &&
  sockets.every(({ id }) => a[id] === b[id])
const isSlot = (p, id) => typeof p === 'string' && Object.hasOwn(parts, p) && parts[p].slot === id
// 'made' counts purchased and recovered hardware. The first example
// awarded at a research threshold exists once, even after it is destroyed.
const ownedPieces = (s, p) =>
  (s.yard?.made[p.id] || 0) + (s.yard?.retired?.includes(p.id) ? 0 : recovered(s, p))
export function writeOff(s, k) {
  if (!parts[k]?.alloy) return
  const y = s.yard
  if (y.made[k]) {
    if (!--y.made[k]) delete y.made[k]
  } else {
    y.retired ??= []
    y.retired.push(k)
  }
}
// The palette, bill and hover preview query every item against the same
// few layouts. Count each immutable grid string once, keeping the cache bounded.
const manifests = new Map()
export function carried(f, p) {
  if (!isGrid(f)) return Number(f[p.slot] === p.id)
  let counts = manifests.get(f.grid)
  if (!counts) {
    counts = new Map()
    for (const c of decode(f.grid)) {
      counts.set(c.k, (counts.get(c.k) || 0) + 1)
      if (c.port) counts.set(c.port.k, (counts.get(c.port.k) || 0) + 1)
    }
    if (manifests.size >= 48) manifests.delete(manifests.keys().next().value)
    manifests.set(f.grid, counts)
  }
  return counts.get(p.id) || 0
}
// Empty mounts reserve design capacity, never hardware. Even if every
// working copy is installed elsewhere, the yard can rebuild this ship.
export function designRoom(s, p, change) {
  if (!p.alloy || (!s.damage && !change)) return true
  return (
    Object.values(s.yard?.ships || {}).reduce((n, f) => n + carried(f, p), change) <=
    limit + recovered(s, p)
  )
}
export function spare(s, p) {
  if (!p.alloy) return 0
  let n = ownedPieces(s, p)
  for (const [id, f] of Object.entries(s.yard?.ships || {})) {
    const h = condition(s, id)
    if (!h) n -= carried(f, p)
    else
      mounts(f).forEach((k, i) => {
        if (k === p.id && h[i + 1]) n--
      })
  }
  return n
}
// Blueprints only describe a design. They may be unfinished or include tech
// still to be found. They reserve neither a berth nor any actual parts.
export const plans = (s) => s.yard?.plans || []
export function validPlan(f) {
  return (
    f &&
    validFrame(f.frame) &&
    validPaint(f.paint) &&
    validName(f.name) &&
    (f.wing === undefined || validWing(f.wing)) &&
    validForm(f) &&
    (!isGrid(f) || validGrid(f)) &&
    sockets.every(({ id }) => isSlot(f[id], id) || (id !== 'extra' && f[id] === null))
  )
}
export const planIndex = (s, f) => plans(s).findIndex((p) => p.name.toUpperCase() === f.name.toUpperCase())
export const onFile = (s, f) => plans(s).some((p) => sameFit(p, f))
export function recordPlan(s, f) {
  if (!validPlan(f)) return null
  const i = planIndex(s, f)
  if (i < 0 && plans(s).length >= maxPlans) return null
  s.yard ??= { ships: {}, made: {} }
  s.yard.plans ??= []
  const index = i === -1 ? s.yard.plans.length : i
  s.yard.plans[index] = cleanFit(f)
  return { index }
}
export function forgetPlan(s, i) {
  if (!Number.isInteger(i) || !plans(s)[i]) return null
  const [deleted] = s.yard.plans.splice(i, 1)
  if (!s.yard.plans.length) delete s.yard.plans
  return { deleted }
}
export function fromPlan(s, id, f) {
  if (!validPlan(f)) return null
  if (id !== null) {
    if (!s.owned.includes(id) || frameOf(s, id) !== f.frame || isGrid(f) !== isGrid(fitFor(s, id)))
      return null
    return { ...cleanFit(f), name: shipName(s, id) }
  }
  const name = nameTaken(s, f.name) ? newFit(s).name : f.name
  return { ...cleanFit(f), name }
}
export function bus(f) {
  if (isGrid(f)) return gridBus(decode(f.grid), parts, f.form)
  let draw = 0,
    supply = 0,
    mass = 100
  for (const { id } of sockets) {
    const p = parts[f[id]]
    if (!p) continue
    if (p.draw < 0) supply -= p.draw
    else draw += p.draw
    mass += p.mass
  }
  return { draw, supply, mass }
}
// The visible spec comparison and the battle both read this solution.
export function profile(s, f = fitFor(s)) {
  if (isGrid(f)) return gridProfile(s, f, parts)
  const type = f.frame,
    h = fleet[type]
  const { draw, supply, mass } = bus(f)
  const { gun, engine, bay, extra } = f
  const tech = (k) => s.tech.includes(k)
  const battery = gun === 'battery'
  const rail = gun === 'spinal' || (battery && tech('coil'))
  const twin = rail && tech('twin')
  const lance = gun === 'prism' || (battery && tech('beam'))
  const flight = (({ boost: 1.45, vector: 1.25, cruise: 0.9, rift: 1.5 }[engine] || 1) * 100) / mass
  const thrust =
    132 *
    (tech('fold') ? 1.56 : tech('fusion') ? 1.29 : 1) *
    (type === 3 ? 1.24 : type === 2 ? 0.75 : 1) *
    flight
  const transit =
    ({ boost: 1.16, vector: 0.88, cruise: 0.65, rift: 0.6 }[engine] || 1) * Math.sqrt(mass / 100)
  const hull = h.hull + (extra === 'armor' ? 340 : extra === 'ring' ? 150 : 0)
  const shield = (tech('screen') ? 0.22 : 0) + (extra === 'veil' ? 0.26 : 0)
  const fighters =
    (type === 2 ? 5 : 3) + (bay === 'strike' || bay === 'hive' ? 2 : bay === 'drill' ? -1 : 0)
  const reload = (tech('fab') ? 0.75 : 1) * (bay === 'hive' ? 0.76 : 1)
  const repair =
    (type === 1 ? 2 : 1) *
    (bay === 'hospital' ? 1.55 : bay === 'strike' ? 0.75 : 1) *
    (extra === 'ring' ? 1.4 : 1)
  const cooling = (9.4 * (tech('sink') ? 2 : 1) * (extra === 'radiator' ? 1.5 : 1)) / h.heat
  const damage = h.damage * (gun === 'rotary' ? 1.5 : 1)
  const firepower = 10.4 * (damage / 18) * (tech('coil') ? 1.14 : 1)
  const flak = gun === 'bastion'
  const mining = bay === 'drill' ? 4 : 0
  const railDamage = gun === 'spinal' ? 454 : 334
  const lanceDamage = gun === 'prism' ? 569 : 455
  const heat = gun === 'rotary' ? 3.25 : 2.03
  const lanceHeat = gun === 'prism' ? 40 : 58
  return {
    draw,
    supply,
    mass,
    thrust,
    flight,
    transit,
    hull,
    shield,
    fighters,
    reload,
    repair,
    cooling,
    damage,
    firepower,
    flak,
    mining,
    rail,
    twin,
    lance,
    railDamage,
    lanceDamage,
    heat,
    lanceHeat,
  }
}
export function hardware(s, fit) {
  const z = profile(s, fit)
  return {
    ...fit,
    rail: z.rail,
    twin: z.twin,
    lance: z.lance,
    ...(isGrid(fit) ? { batteryRail: s.tech.includes('coil'), batteryBeam: s.tech.includes('beam') } : {}),
  }
}
export function gunName(s, f = fitFor(s)) {
  const z = profile(s, f)
  if (z.grid) return z.grid.guns.length === 1 ? partName(s, parts[f.gun]) : z.grid.guns.length + ' weapons'
  return f.gun !== 'battery'
    ? parts[f.gun]?.name || 'No battery'
    : z.twin
      ? 'Twin railgun'
      : z.rail
        ? 'Railgun'
        : z.lance
          ? 'Particle lance'
          : 'Autocannons'
}
export function partName(s, p) {
  if (p.id === 'battery')
    return s.tech.includes('beam')
      ? 'Combined battery'
      : s.tech.includes('twin')
        ? 'Twin railgun'
        : s.tech.includes('coil')
          ? 'Railgun'
          : 'Autocannon'
  if (p.id === 'main')
    return s.tech.includes('fold')
      ? 'Inertial drive'
      : s.tech.includes('fusion')
        ? 'Fusion drive'
        : s.tech.includes('ion')
          ? 'Ion drive'
          : 'Chemical rockets'
  return p.name
}
export function formLocks(s, f, cells) {
  const requirements = new Set([forms[formOf(f)].need, ...cells.map((c) => shapes[c.k]?.need)])
  return [...requirements].filter((k) => k && !s.tech.includes(k)).map((k) => 'Research ' + techs[k].name)
}
function gridBill(s, id, f, old, invalid) {
  if (!validGrid(f)) return invalid
  const cells = decode(f.grid),
    build = id === null
  const missing = sockets.filter((a) => !f[a.id]).map((a) => a.id)
  const locks = formLocks(s, f, cells),
    stow = [],
    make = []
  const delta = chassisCost(f) - (old ? chassisCost(old) : 0)
  const refund = Math.floor(Math.max(-delta, 0) / 2)
  const structure = Math.max(0, delta)
  let alloy = structure,
    cores = 0
  for (const p of modules) {
    if (!p.alloy) continue
    const used = carried(f, p),
      before = old ? carried(old, p) : 0
    if (used && locked(s, p)) locks.push(locked(s, p) + ' · ' + p.name)
    const need = used - before - spare(s, p)
    for (let i = 0; i < before - used; i++) stow.push(p.id)
    for (let i = 0; i < need; i++) {
      make.push(p.id)
      alloy += p.alloy
      cores += p.cores
    }
    if ((s.yard?.made[p.id] || 0) + need > limit || (s.damage && !designRoom(s, p, used - before)))
      locks.push('Fleet limit reached · ' + p.name)
  }
  const { draw, supply } = gridBus(cells, parts)
  const issues = hazards(cells)
  let error = ''
  if (missing.length) error = 'Add ' + sockets.find((a) => a.id === missing[0]).name.toLowerCase()
  else if (issues.length) error = issues[0].reason
  else if (draw > supply) error = 'Need ' + (draw - supply) + ' more power'
  else if (!validName(f.name)) error = 'Enter a name of 1–18 characters'
  else if (nameTaken(s, f.name, id)) error = 'Name already in fleet'
  const trial = !error
  if (!error) {
    if (!build && condition(s, id)) error = 'Repair this ship in Damage control'
    else if (!build && s.airDamage?.[id] && !remapWing(s, id, f.wing))
      error = 'Service affected craft in Air wing first'
    else if (old && sameFit(old, f)) error = 'No changes to apply'
    else if (build && emptyId(s) == null) error = 'All 8 custom berths occupied'
    else if (locks.length) error = locks[0]
    else if (alloy > s.alloy + refund || cores > s.cores)
      error =
        'Need ' +
        [
          alloy > s.alloy + refund ? alloy - s.alloy - refund + ' alloy' : '',
          cores > s.cores ? cores - s.cores + ' cores' : '',
        ]
          .filter(Boolean)
          .join(' and ')
  }
  const days = build ? 8 : old.grid !== f.grid || formOf(f) !== formOf(old) ? 2 : 0
  return {
    alloy,
    cores,
    days,
    error,
    trial,
    missing,
    locks,
    make,
    stow,
    build,
    draw,
    supply,
    structure,
    refund,
    issues,
  }
}
export function order(s, id, f) {
  const build = id === null
  const invalid = { error: 'Invalid design', alloy: 0, cores: 0, days: 0, trial: false, missing: [] }
  if (
    !f ||
    (f.wing !== undefined && !validWing(f.wing)) ||
    !validForm(f) ||
    !validFrame(f.frame) ||
    !validPaint(f.paint) ||
    (!build && (!s.owned.includes(id) || frameOf(s, id) !== f.frame))
  )
    return invalid
  const missing = [],
    make = [],
    stow = [],
    locks = []
  const old = build ? null : fitFor(s, id)
  if (old && isGrid(f) !== isGrid(old)) return invalid
  if (isGrid(f)) return gridBill(s, id, f, old, invalid)
  let alloy = build ? frameCost(f.frame) : 0,
    cores = 0,
    changed = false
  if (build && frameLock(s, f.frame)) locks.push(frameLock(s, f.frame))
  for (const { id: key, name } of sockets) {
    const k = f[key]
    if (k === null) {
      missing.push(key)
      continue
    }
    if (!isSlot(k, key)) return invalid
    const p = parts[k],
      why = locked(s, p)
    if (why) locks.push(why + ' · ' + p.name)
    if (old?.[key] === k) continue
    changed = true
    if (old && parts[old[key]].alloy) stow.push(old[key])
    if (s.damage && !designRoom(s, p, 1)) locks.push('Fleet limit reached · ' + p.name)
    if (p.alloy && spare(s, p) <= 0) {
      make.push(k)
      alloy += p.alloy
      cores += p.cores
    }
  }
  const { draw, supply } = bus(f)
  const days = build ? 8 : changed ? 2 : 0
  let error = ''
  if (missing.length) error = 'Choose ' + sockets.find((v) => v.id === missing[0]).name.toLowerCase()
  else if (draw > supply) error = 'Need ' + (draw - supply) + ' more power'
  else if (!validName(f.name)) error = 'Use a name of 1–18 letters or digits'
  else if (nameTaken(s, f.name, id)) error = 'Name already in fleet'
  const trial = !error
  if (!error) {
    if (!build && condition(s, id)) error = 'Repair this ship in Damage control'
    else if (!build && s.airDamage?.[id] && !remapWing(s, id, f.wing))
      error = 'Service affected craft in Air wing first'
    else if (make.some((k) => (s.yard?.made[k] || 0) >= limit)) error = 'Fleet module limit reached'
    else if (old && sameFit(old, f)) error = 'Select a module to refit'
    else if (build && emptyId(s) == null) error = 'All 8 custom berths occupied'
    else if (locks.length) error = locks[0]
    else if (s.alloy < alloy || s.cores < cores)
      error =
        'Need ' +
        [
          alloy > s.alloy ? alloy - s.alloy + ' alloy' : '',
          cores > s.cores ? cores - s.cores + ' cores' : '',
        ]
          .filter(Boolean)
          .join(' and ')
  }
  return { alloy, cores, days, error, trial, missing, locks, make, stow, build, draw, supply }
}
// A transaction consumes loose stock first and fabricates only the deficit.
// Spares are derived from totals and installed equipment so that undoing a
// preview or opening the same save twice can never duplicate salvage.
export function fitShip(s, arg, simulate = false) {
  const { id, fit: f } = arg || {}
  const bill = order(s, id, f)
  if (simulate ? !bill.trial : bill.error) return null
  const key = id ?? (simulate ? maxShips : emptyId(s))
  s.yard ??= { ships: {}, made: {} }
  if (!simulate) {
    for (const k of bill.make) s.yard.made[k] = (s.yard.made[k] || 0) + 1
    s.alloy += (bill.refund || 0) - bill.alloy
    s.cores -= bill.cores
  }
  if (!simulate) refitCrew(s, key, f.wing)
  if (s.airDamage?.[key]) saveWing(s, key, simulate ? [] : remapWing(s, key, f.wing))
  s.yard.ships[key] = cleanFit(f)
  if (id === null) {
    s.owned.push(key)
    s.escort = s.hull
    s.hull = key
  }
  if (!simulate) relief(s)
  return { ...bill, id: key, name: f.name }
}
// Assignment draws from the carrier's existing strike capacity. It never
// fabricates hardware, consumes time or clears damaged carrier sections.
export function assignWing(s, { id, wing }, capacity) {
  if (!s.owned.includes(id) || !validWing(wing)) return null
  const fit = fitFor(s, id)
  const mapped = remapWing(s, id, wing)
  if (!mapped) return null
  if (occupied(wing) > capacity && occupied(wing) >= occupied(fit.wing || [])) return null
  s.yard ??= { ships: {}, made: {} }
  refitCrew(s, id, wing)
  saveWing(s, id, mapped)
  const next = cleanFit({ ...fit, wing })
  if (id < 4 && sameFit(next, { name: fleet[id].name, frame: id, paint: 0, ...stock }))
    delete s.yard.ships[id]
  else s.yard.ships[id] = next
  relief(s)
  return { id }
}
export function trialState(s, id, fit) {
  const copy = JSON.parse(JSON.stringify(s))
  const bill = fitShip(copy, { id, fit }, true)
  if (!bill) return null
  copy.hull = bill.id
  copy.escort = null
  return copy
}
// Read optional yard data without trusting calculated stats or arbitrary keys.
// Older saves with only the original four ids remain valid byte for byte.
export function readYard(s) {
  const src = s.yard
  if (!src) return null
  if (
    Object.getPrototypeOf(src.ships) !== Object.prototype ||
    Object.getPrototypeOf(src.made) !== Object.prototype
  )
    return null
  const yard = { ships: {}, made: {} }
  if ('retired' in src) {
    if (
      !Array.isArray(src.retired) ||
      new Set(src.retired).size !== src.retired.length ||
      !src.retired.every((k) => typeof k === 'string' && Object.hasOwn(parts, k) && recovered(s, parts[k]))
    )
      return null
    yard.retired = [...src.retired]
  }
  if ('frames' in src) {
    if (!Number.isInteger(src.frames) || src.frames < 1 || src.frames > limit) return null
    yard.frames = src.frames
  }
  if ('plans' in src) {
    if (!Array.isArray(src.plans) || src.plans.length > maxPlans || !src.plans.every(validPlan)) return null
    if (new Set(src.plans.map((f) => f.name.toUpperCase())).size !== src.plans.length) return null
    yard.plans = src.plans.map(cleanFit)
  }
  for (const [key, n] of Object.entries(src.made)) {
    if (
      !Object.hasOwn(parts, key) ||
      !parts[key].alloy ||
      !Number.isInteger(n) ||
      n <= 0 ||
      n > limit ||
      locked(s, parts[key])
    )
      return null
    yard.made[key] = n
  }
  for (const [key, f] of Object.entries(src.ships)) {
    const id = Number(key)
    if (
      String(id) !== key ||
      !s.owned.includes(id) ||
      !validFrame(f.frame) ||
      !validPaint(f.paint) ||
      !validForm(f) ||
      (f.wing !== undefined && !validWing(f.wing)) ||
      !validName(f.name)
    )
      return null
    if (id < 4 ? f.frame !== id : frameLock(s, f.frame)) return null
    if (isGrid(f)) {
      if (id < 4 || !validGrid(f)) return null
      const cells = decode(f.grid)
      if (
        formLocks(s, f, cells).length ||
        hazards(cells).length ||
        cells.some((c) => parts[installed(c)] && locked(s, parts[installed(c)]))
      )
        return null
    }
    if (sockets.some(({ id: k }) => !isSlot(f[k], k) || locked(s, parts[f[k]]))) return null
    const { draw, supply } = bus(f)
    if (draw > supply) return null
    yard.ships[key] = cleanFit(f)
  }
  const checked = { ...s, yard }
  if (s.owned.some((id) => id >= 4 && !yard.ships[id])) return null
  if (shipIds(s).some((id) => nameTaken(checked, shipName(checked, id), id))) return null
  if (modules.some((p) => spare(checked, p) < 0 || !designRoom(checked, p, 0))) return null
  return yard
}
