import {
  byId,
  sites,
  gates,
  hullPlans,
  techs,
  research,
  campaign,
  swingBodies,
  systemFor,
} from './atlas.js'
import { saveCraft, forgetCraft, validLibrary, design } from './airframe.js'
import { fleet } from '../fleet.js'
import { serviceWing, wingLog } from './wingService.js'
import { validCrew, relief, rescuePilots, assignPilot, callsign, ranks, refitCrew } from './pilots.js'
import { validAirDamage, airSummary } from './airCondition.js'
import { condition, disabledHull, wounded } from './integrity.js'
import {
  activeStats,
  barred,
  servicePorts,
  port,
  recordLosses,
  validFleet,
  performRepair,
  jobLog,
} from './recovery.js'
import {
  assignWing,
  recordPlan,
  forgetPlan,
  fitShip,
  fitFor,
  maxShips,
  locked,
  newLoot,
  parts,
  profile,
  readYard,
  shipName,
  chassisCost,
} from './yard.js'

export const SAVE_KEY = 'ov-sol-v1'
export function newCampaign() {
  return {
    version: 1,
    day: 0,
    here: 'earth',
    alloy: 10,
    cores: 0,
    hull: 0,
    escort: null,
    owned: [0],
    tech: [],
    cleared: [],
    visited: ['earth'],
    wreck: {},
    mined: {},
    bases: [],
    raiders: [],
    battles: 0,
    patrols: 0,
    drops: 0,
    log: [
      {
        day: 0,
        text: 'An unknown fleet broke lunar radar contact. Earth has one modular carrier ready for launch.',
      },
    ],
  }
}
export const has = (s, id) => s.tech.includes(id)
export const clear = (s, id) => s.cleared.includes(id)
export const done = (s) => clear(s, 'neptune')
export const date = (day) =>
  new Date(Date.UTC(2032, 3, 12 + day)).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
export const canPay = (s, [m, c = 0]) => s.alloy >= m && s.cores >= c
export const canStudy = (s, t) => !has(s, t.id) && clear(s, t.need) && (!t.prev || has(s, t.prev))
export const availableTech = (s) => research.filter((t) => canStudy(s, t) && canPay(s, t.cost))
export const gate = (s, id) => {
  const lock = gates[byId[id].band]
  if (!lock) return null
  return (lock[0] === 'tech' ? has(s, lock[1]) : clear(s, lock[1])) ? null : lock
}
export const gateHint = (lock) =>
  lock ? (lock[0] === 'tech' ? 'Research ' + techs[lock[1]].name : 'Secure ' + byId[lock[1]].name) : ''
export const raid = (s, id) => s.raiders.find((r) => r.id === id)
export const blocked = (s, id) => !!s.raiders.find((r) => r.id === id && r.eta <= s.day)
export const hostile = (s, id) => !!(byId[id].fight && !clear(s, id)) || blocked(s, id)
export const availableSalvage = (s, id) =>
  s.wreck[id] || (byId[id].cache && !clear(s, id) ? byId[id].cache : null)
export const production = (s, id) =>
  s.bases.includes(id)
    ? (byId[id].rich + 2) * (has(s, 'fab') ? 1.5 : 1)
    : id === 'earth' && clear(s, id)
      ? 2
      : 0
export const weekly = (s) => sites.reduce((sum, n) => sum + (blocked(s, n.id) ? 0 : production(s, n.id)), 0)
export const BASE_COST = 26
export const DEFENSE_COST = 28
export const NAV_DAYS = 7
export const drive = (s) =>
  condition(s) && activeStats(s).grid?.engines.length
    ? parts[activeStats(s).grid.engines.find((c) => c.d % 6 === 1)?.k]?.name || 'Maneuvering jets'
    : fitFor(s).engine !== 'main'
      ? parts[fitFor(s).engine].name
      : has(s, 'fold')
        ? 'Inertial drive'
        : has(s, 'fusion')
          ? 'Fusion drive'
          : has(s, 'ion')
            ? 'Ion drive'
            : 'Chemical rockets'
export const yieldRange = (s, id) => {
  const base = 7 + byId[id].rich + sailingStats(s).mining
  return [base * 3, (base + 9) * 3]
}
export function yieldFor(id, quality) {
  return 7 + byId[id].rich + [0, 4, 9][quality]
}
export const orbitalAngle = (s, n) =>
  (n.phase ?? byId[n.group]?.phase ?? 0) + (s.day * 2 * Math.PI) / (365.256 * n.au ** 1.5)
// Circular orbit separation at departure. Time is intentionally compressed.
// Each drive can always reach an unlocked destination. No fuel softlocks.
const sailingStats = (s) => (condition(s) ? activeStats(s) : profile(s))
export function route(s, id) {
  const a = byId[s.here],
    b = byId[id]
  const au =
    s.here === id
      ? 0
      : a.group === b.group && a.au === b.au
        ? Math.abs((a.local || 0) - (b.local || 0))
        : Math.sqrt(
            a.au * a.au + b.au * b.au - 2 * a.au * b.au * Math.cos(orbitalAngle(s, a) - orbitalAngle(s, b)),
          )
  const factor = has(s, 'fold') ? 10 : has(s, 'fusion') ? 18 : has(s, 'ion') ? 30 : 64
  const days = au ? Math.ceil(1 + Math.sqrt(au) * factor * sailingStats(s).transit) : 0
  return { au, days, quick: Math.ceil(0.54 * days), cost: Math.ceil(au * 1.1 + 3) }
}
export const canFastBurn = (s, plan) => plan.quick < plan.days && s.alloy >= plan.cost
// A solar flyby books two transfer legs. Estimate the second at the
// intermediate epoch for each engine mode. A local pass still fits within
// the same departure and arrival slots as local quick travel.
export function flightRoute(s, id, via) {
  if (!via || systemFor(s.here, id) !== 'sun') return route(s, id)
  const a = route(s, via)
  const second = (days) => route({ ...s, day: s.day + days, here: via }, id)
  const b = second(a.days),
    quick = second(a.quick)
  return { days: a.days + b.days, quick: a.quick + quick.quick, cost: a.cost + quick.cost }
}
// A tug uses the fleet's drive research and its own engines. The disabled
// carrier and its consorts travel together. The order never spends alloy.
export function towRoutes(s) {
  if (!s.damage || port(s)) return []
  const factor = has(s, 'fold') ? 10 : has(s, 'fusion') ? 18 : has(s, 'ion') ? 30 : 64
  return servicePorts(s)
    .filter((id) => !gate(s, id))
    .map((id) => {
      const { au } = route(s, id)
      return { from: s.here, to: id, au, days: 2 + Math.ceil(Math.sqrt(au) * factor * 1.25) }
    })
    .filter((r) => r.to === 'earth' || !(raid(s, r.to)?.eta <= s.day + r.days))
    .sort((a, b) => a.days - b.days)
}
export function distance(au) {
  return au < 0.01 ? Math.round(au * 149597870.7).toLocaleString('en-US') + ' km' : au.toFixed(2) + ' AU'
}
function event(s, text) {
  s.log.unshift({ day: s.day, text })
  if (s.log.length > 90) s.log.length = 90
}
function tick(s, days) {
  let extra = 0
  const news = []
  for (let i = 0; i < days; i++) {
    s.day++
    for (const r of s.raiders) {
      if (r.eta === s.day) {
        const msg = byId[r.id].name + ' is blockaded. Liberate the site to restore alloy production.'
        news.push(msg)
        event(s, msg)
      }
    }
    if (s.day % NAV_DAYS === 0) {
      const built = weekly(s)
      extra += Math.floor(built + (s.day % 14 === 0 ? 0.5 : 0))
    }
  }
  s.alloy += extra
  return { extra, news }
}
function warn(s, id) {
  if (!['mars', 'jupiter', 'saturn'].includes(id)) return
  const site =
    [...s.bases].reverse().find((n) => n !== 'earth' && !raid(s, n)) || (!raid(s, 'earth') ? 'earth' : null)
  if (!site) return
  const eta = s.day + (id === 'mars' ? 90 : id === 'jupiter' ? 115 : 125)
  const grade = id === 'mars' ? 2 : id === 'jupiter' ? 3 : 4
  s.raiders.push({ id: site, eta, grade })
  event(
    s,
    'Attack detected at ' + byId[site].name + '. Intercept by ' + date(eta) + ' or fund the defense grid.',
  )
}
function credit(s, pay) {
  s.alloy += pay[0]
  s.cores += pay[1]
}
function pay(s, cost) {
  s.alloy -= cost[0]
  s.cores -= cost[1] || 0
}
const received = ([m, c]) => m + ' alloy and ' + c + ' alien core' + (c === 1 ? '' : 's')
export function encounter(s, id = s.here) {
  const site = byId[id]
  if (raid(s, id)) {
    const r = raid(s, id)
    return {
      type: 'raid',
      grade: r.grade,
      title: blocked(s, id) ? 'Lift the blockade' : 'Intercept raiders',
      reward: [20 + r.grade * 3, 3],
    }
  }
  if (!site.fight) return null
  if (!clear(s, id)) return { type: 'siege', grade: site.fight, title: site.title, reward: site.reward }
  const grade = Math.min(site.fight + (s.patrols > 3 ? 1 : 0), 8)
  return {
    type: 'patrol',
    grade,
    title: 'Sector patrol',
    reward: [10 + grade * 4, 1 + Math.floor(grade / 2)],
  }
}
export const manifest = (crates) =>
  Object.entries(crates || {})
    .map(([k, n]) => (n > 1 ? n + '× ' : '') + parts[k].name)
    .join(', ')
function validCargo(s, bag) {
  if (!bag || Object.getPrototypeOf(bag) !== Object.prototype) return false
  let total = 0
  return Object.entries(bag).every(
    ([k, n]) =>
      Object.hasOwn(parts, k) &&
      ['gun', 'engine', 'bay'].includes(parts[k].slot) &&
      parts[k].alloy &&
      !locked(s, parts[k]) &&
      Number.isInteger(n) &&
      n > 0 &&
      n <= 7 &&
      (total += n) <= 21,
  )
}
function unload(s, id) {
  const debris = s.drift?.[id]
  const bag = { ...s.crates?.[id] }
  for (const [k, n] of Object.entries(debris?.returns || {})) bag[k] = (bag[k] || 0) + n
  const frames = Math.min(debris?.frames || 0, 48 - (s.yard?.frames || 0))
  const intact = {}
  let scrap = (debris?.frames || 0) - frames
  if (debris) {
    delete s.drift[id]
    if (!Object.keys(s.drift).length) delete s.drift
  }
  if (frames || Object.keys(bag).length) {
    s.yard ??= { ships: {}, made: {} }
    if (frames) s.yard.frames = (s.yard.frames || 0) + frames
    for (const [k, n] of Object.entries(bag)) {
      const have = s.yard.made[k] || 0,
        keep = Math.min(n, 48 - have)
      if (keep) intact[k] = keep
      s.yard.made[k] = have + keep
      scrap += n - keep
    }
    if (s.crates) {
      delete s.crates[id]
      if (!Object.keys(s.crates).length) delete s.crates
    }
  }
  return { intact, scrap, frames }
}
// Commands are synchronous. Long animations consume display time only. In
// particular closing a tab in transit cannot spend twice or change the arrival.
export function act(s, type, arg) {
  const id = s.here,
    n = byId[id]
  if (type === 'rescuePilots') {
    const pilots = rescuePilots(s)
    if (!pilots) return null
    const income = tick(s, 1)
    event(s, 'Rescue drones · ' + n.name + ' · ' + pilots.length + ' recovered. Assign in Pilots.')
    return { pilots, days: 1, ...income }
  }
  if (type === 'assignPilot') {
    const result = assignPilot(s, arg)
    if (result)
      event(s, callsign(result.id) + ' assigned to ' + result.tail + ' · ' + shipName(s, result.ship) + '.')
    return result
  }
  if (type === 'serviceWing') {
    const job = serviceWing(s, arg)
    if (!job) return null
    relief(s)
    const income = tick(s, job.days)
    event(s, wingLog(job))
    return { ...job, ...income }
  }
  if (type === 'service') {
    const order = performRepair(s, arg)
    if (!order) return null
    const income = tick(s, order.days)
    event(s, jobLog(order))
    return { ...order, ...income }
  }
  if (type === 'tow') {
    if (!s.owned.includes(arg?.id) || !condition(s, arg.id)) return null
    const quote = towRoutes(s).find((d) => d.to === arg.dest)
    if (!quote) return null
    const income = tick(s, quote.days)
    const to = quote.to
    s.here = to
    event(
      s,
      shipName(s, arg.id) +
        ' under tow from ' +
        n.name +
        ' to ' +
        byId[to].name +
        ' with the fleet. Transit took ' +
        quote.days +
        ' days.',
    )
    return { ...quote, ...income, tow: arg.id }
  }
  if (type === 'fly') {
    if (barred(s, 'fly')) return null
    const dest = arg?.id
    if (!Object.hasOwn(byId, dest) || dest === id || gate(s, dest)) return null
    const wait = arg.wait ?? 0
    if (!Number.isInteger(wait) || wait < 0 || wait > 60) return null
    if (arg.via && (!swingBodies(id, dest).includes(arg.via) || gate(s, arg.via))) return null
    const plan = flightRoute(wait ? { ...s, day: s.day + wait } : s, dest, arg.via)
    if (arg.fast) {
      if (!canFastBurn(s, plan)) return null
      s.alloy -= plan.cost
    }
    const days = wait + (arg.fast ? plan.quick : plan.days)
    const income = tick(s, days)
    s.here = dest
    if (!s.visited.includes(dest)) s.visited.push(dest)
    event(
      s,
      'Arrived at ' +
        byId[dest].name +
        ' from ' +
        n.name +
        (arg.via && !arg.diverted ? ' via ' + byId[arg.via].name : '') +
        ' after ' +
        days +
        ' days.' +
        (income.extra ? ' Outposts delivered ' + income.extra + ' alloy.' : ''),
    )
    return { from: id, to: dest, days, ...income }
  }
  if (type === 'battle' || type === 'withdraw') {
    const g = arg
    const leaving = type === 'withdraw'
    if (
      g?.state !== s ||
      g.site !== n ||
      g.mode !== 'fight' ||
      g.resolved ||
      !encounter(s) ||
      availableSalvage(s, id) ||
      !(leaving ? g.phase === 'active' : g.phase === 'victory' || g.phase === 'defeat') ||
      !validCargo(s, g.prizes) ||
      g.ship.fleetId !== s.hull ||
      disabledHull(s)
    )
      return null
    const loss = recordLosses(s, g)
    if (!loss) return null
    g.resolved = true
    if (g.pilotReport) {
      const rescue = g.pilotReport.filter((r) => r.status === 'rescued').length
      const waiting = g.pilotReport.filter((r) => r.status === 'adrift').length
      for (const r of g.pilotReport)
        if (r.promoted) event(s, callsign(r.id) + ' promoted to ' + ranks[r.rank] + '.')
      if (rescue) event(s, 'Drones recovered ' + rescue + ' pilot' + (rescue === 1 ? '' : 's') + '.')
      if (waiting)
        event(
          s,
          n.name +
            ' · ' +
            waiting +
            ' distress beacon' +
            (waiting === 1 ? '' : 's') +
            '. Send rescue drones in Pilots.',
        )
    }
    if (g.air) {
      const { damaged, lost } = airSummary(g.air.units)
      if (damaged || lost)
        event(
          s,
          'Air wing · ' + damaged + ' damaged · ' + lost + ' lost. Open Wing service to restore them.',
        )
    }
    if (g.phase === 'victory') {
      if (loss.frames || Object.keys(loss.returns).length) {
        s.drift ??= {}
        s.drift[id] = { frames: loss.frames, returns: loss.returns }
      }
      const victory = act(s, 'win', {
        sortie: true,
        prizes: g.prizes,
        boarded: g.boarded,
        lost: loss.missing,
      })
      return { ...victory, ...loss }
    }
    const income = tick(s, 1)
    event(
      s,
      leaving
        ? 'Withdrew from ' + n.name + '. Damage recorded.'
        : shipName(s) + ' disabled over ' + n.name + '. Request shipyard recovery.',
    )
    return { ...income, ...loss, days: 1 }
  }
  if (type === 'win') {
    const battle = encounter(s)
    if (!battle || s.wreck[id]) return null
    const losses = Math.max(0, Math.min(1, Number(arg?.loss ?? arg) || 0))
    const lost = Number.isInteger(arg?.lost) ? Math.max(0, Math.min(96, arg.lost)) : 0
    // Historical campaigns recorded only totals, with repair time baked
    // in. Preserve their timeline for replays. Actual flights use 'battle'.
    const days = arg?.sortie ? 1 : 1 + Math.round(losses * 5) + Math.ceil(lost / 3)
    if (arg?.prizes && !validCargo(s, arg.prizes)) return null
    const income = tick(s, days)
    s.battles++
    if (battle.type === 'siege') s.cleared.push(id)
    if (battle.type === 'patrol') s.patrols++
    if (battle.type === 'raid') s.raiders = s.raiders.filter((r) => r.id !== id)
    s.wreck[id] = [...battle.reward]
    if (arg?.prizes && Object.keys(arg.prizes).length) {
      s.crates ??= {}
      s.crates[id] = { ...arg.prizes }
    }
    if (Number.isInteger(arg?.boarded) && arg.boarded > 0) s.wreck[id][1] += Math.min(3, arg.boarded)
    const ending = battle.type === 'siege' && id === 'neptune'
    if (ending) s.raiders = []
    if (battle.type === 'siege') warn(s, id)
    event(
      s,
      arg?.sortie
        ? battle.title +
            ' complete.' +
            (wounded(s).length
              ? ' Damage control reports ' +
                wounded(s).length +
                ' damaged ship' +
                (wounded(s).length === 1 ? '' : 's') +
                '.'
              : s.airDamage
                ? ' Carrier hulls intact.'
                : ' Fleet intact.')
        : battle.title + ' complete. Repairs took ' + days + (days === 1 ? ' day.' : ' days.'),
    )
    if (battle.type === 'siege') event(s, n.after)
    return { battle, ending, days, lost, ...income }
  }
  if (type === 'recover' || type === 'dock') {
    const raw = availableSalvage(s, id)
    if (!raw) return null
    const { intact, scrap, frames } = unload(s, id)
    const gain = type === 'dock' ? [raw[0] + 10 + scrap, raw[1] + 1] : [raw[0] + scrap, raw[1]]
    const income = tick(s, 2)
    if (s.wreck[id]) delete s.wreck[id]
    else {
      s.cleared.push(id)
      event(s, n.after)
    }
    credit(s, gain)
    s.drops += gain[1]
    const loot = newLoot(s.drops - gain[1], s.drops).map((p) => p.id)
    event(s, 'Recovered ' + received(gain) + ' at ' + n.name + '.')
    if (Object.keys(intact).length) event(s, 'Stored intact modules · ' + manifest(intact) + '.')
    if (frames)
      event(
        s,
        'Salvaged ' + frames + ' hull kit' + (frames === 1 ? '' : 's') + ' for ships or replacement craft.',
      )
    if (scrap) event(s, 'Storage full. Recycled ' + scrap + ' spare parts for alloy.')
    return {
      gain,
      loot: [...new Set([...loot, ...Object.keys(intact)])],
      unlocks: loot,
      intact,
      scrap,
      frames,
      ...income,
    }
  }
  if (type === 'extract') {
    if (
      barred(s, 'extract') ||
      !n.ore ||
      hostile(s, id) ||
      !Array.isArray(arg) ||
      arg.length !== 3 ||
      !arg.every((k) => [0, 1, 2].includes(k))
    )
      return null
    const bonus = sailingStats(s).mining
    const amount = arg.reduce((a, q) => a + yieldFor(id, q) + bonus, 0)
    s.mined[id] = (s.mined[id] || 0) + 1
    const income = tick(s, 5)
    s.alloy += amount
    event(s, 'Mining drones refined ' + amount + ' alloy at ' + n.name + '.')
    return { amount, ...income }
  }
  if (type === 'build') {
    if (!n.ore || !s.mined[id] || hostile(s, id) || s.bases.includes(id) || s.alloy < BASE_COST) return null
    s.alloy -= BASE_COST
    const income = tick(s, 6)
    s.bases.push(id)
    event(s, 'Commissioned an automated mine at ' + n.name + '.')
    return income
  }
  if (type === 'defend') {
    if (!raid(s, arg) || blocked(s, arg) || s.alloy < DEFENSE_COST) return null
    s.alloy -= DEFENSE_COST
    s.raiders = s.raiders.filter((r) => r.id !== arg)
    event(s, 'Local defenses at ' + byId[arg].name + ' destroyed the incoming raiders.')
    return {}
  }
  if (type === 'research') {
    if (!Object.hasOwn(techs, arg)) return null
    const t = techs[arg]
    if (!canStudy(s, t) || !canPay(s, t.cost)) return null
    pay(s, t.cost)
    const income = tick(s, t.days)
    s.tech.push(arg)
    event(s, 'Research complete. ' + t.name + ' installed on the fleet.')
    return income
  }
  if (type === 'craft') return saveCraft(s, arg)
  if (type === 'scrapCraft') return forgetCraft(s, arg)
  if (type === 'assignWing')
    return s.owned.includes(arg?.id) ? assignWing(s, arg, activeStats(s, arg.id).fighters) : null
  if (type === 'plan') return recordPlan(s, arg)
  if (type === 'forget') return forgetPlan(s, arg)
  if (type === 'outfit') {
    const bill = fitShip(s, arg)
    if (!bill) return null
    const income = tick(s, bill.days)
    event(
      s,
      bill.name +
        (bill.build ? ' built in ' : ' refitted in ') +
        n.name +
        ' orbit. ' +
        bill.alloy +
        ' alloy and ' +
        bill.cores +
        ' cores spent.' +
        (bill.refund ? ' Recovered ' + bill.refund + ' hull alloy.' : ''),
    )
    return { ...bill, ...income }
  }
  if (type === 'recycle') {
    if (
      condition(s, arg) ||
      s.airDamage?.[arg] ||
      !Number.isInteger(arg) ||
      arg < 4 ||
      arg === s.hull ||
      arg === s.escort ||
      !s.owned.includes(arg)
    )
      return null
    const f = fitFor(s, arg)
    const amount = Math.floor(chassisCost(f) / 2)
    s.alloy += amount
    refitCrew(s, arg, [])
    delete s.yard.ships[arg]
    s.owned = s.owned.filter((k) => k !== arg)
    event(s, f.name + ' recycled. Recovered ' + amount + ' alloy. All modules returned to storage.')
    return { amount }
  }
  if (type === 'commission') {
    const p = hullPlans[arg]
    if (!Number.isInteger(arg) || !p || s.owned.includes(arg) || s.alloy < p.cost || !clear(s, p.need))
      return null
    s.alloy -= p.cost
    const income = tick(s, 10)
    s.owned.push(arg)
    s.escort = s.hull
    s.hull = arg
    event(
      s,
      fleet[arg].name + ' commissioned as flagship. ' + shipName(s, s.escort) + ' assigned to escort.',
    )
    return income
  }
  if (type === 'flag') {
    if (!s.owned.includes(arg) || arg === s.hull || disabledHull(s, arg)) return null
    if (s.escort === arg) s.escort = s.hull
    s.hull = arg
    return {}
  }
  if (type === 'escort') {
    if (
      arg === s.hull ||
      arg === s.escort ||
      disabledHull(s, arg) ||
      !(arg === null || s.owned.includes(arg))
    )
      return null
    s.escort = arg
    return {}
  }
  return null
}

function missionFor(id) {
  const n = byId[id]
  return { kind: 'siege', id, text: n.title, task: 'Secure ' + n.name }
}
function closest(s, nodes) {
  return nodes.sort((a, b) => route(s, a.id).days - route(s, b.id).days)[0]
}
function at(s, id, text, kind = 'visit') {
  return { kind, id, text, task: (s.here === id ? '' : byId[id].name + ' · ') + text }
}
export function objective(s) {
  const id = s.here
  if (!clear(s, 'earth')) return missionFor('earth')
  if (availableSalvage(s, id)) return at(s, id, 'Recover salvage', 'recover')
  const site = campaign.find((n) => !clear(s, n))
  if (!site) return { kind: 'explore', id, text: 'Solar system secured', task: 'Explore the frontier' }
  const lock = gate(s, site)
  if (!lock) return missionFor(site)
  if (lock[0] !== 'tech') return missionFor(lock[1])
  const t = techs[lock[1]]
  if (s.cores < t.cost[1]) {
    const wreck = closest(
      s,
      sites.filter((n) => !gate(s, n.id) && availableSalvage(s, n.id)),
    )
    if (wreck) return at(s, wreck.id, 'Recover salvage', 'recover')
    const patrol = closest(
      s,
      sites.filter((n) => !gate(s, n.id) && n.fight && clear(s, n.id)),
    )
    return at(s, patrol.id, 'Patrol for cores', 'patrol')
  }
  if (s.alloy < t.cost[0]) {
    const mine = closest(
      s,
      sites.filter((n) => n.ore && !gate(s, n.id) && !hostile(s, n.id)),
    )
    return at(s, mine.id, 'Mine alloy', 'mine')
  }
  return { id, kind: 'research', project: t.id, text: 'Research ' + t.name, task: 'Research ' + t.name }
}
// Reject malformed or foreign saves. Keep logs as plain text in the UI.
export function readSave(raw) {
  try {
    const s = JSON.parse(raw)
    const uint = (n, max = 1000000000) => Number.isSafeInteger(n) && n >= 0 && n <= max
    const valid = (id) => typeof id === 'string' && Object.hasOwn(byId, id)
    const unique = (list, f) => Array.isArray(list) && new Set(list).size === list.length && list.every(f)
    if (
      s.version !== 1 ||
      !valid(s.here) ||
      !uint(s.day, 2500000) ||
      ![s.alloy, s.cores, s.battles, s.patrols, s.drops].every((v) => uint(v)) ||
      !unique(s.owned, (i) => uint(i, maxShips - 1)) ||
      !s.owned.includes(0) ||
      !s.owned.includes(s.hull) ||
      !(s.escort === null || (s.owned.includes(s.escort) && s.hull !== s.escort)) ||
      !unique(s.tech, (i) => typeof i === 'string' && Object.hasOwn(techs, i)) ||
      !unique(s.cleared, valid) ||
      !unique(s.visited, valid) ||
      !s.visited.includes(s.here) ||
      !unique(s.bases, (i) => valid(i) && byId[i].ore && s.mined[i]) ||
      Object.getPrototypeOf(s.mined) !== Object.prototype ||
      Object.getPrototypeOf(s.wreck) !== Object.prototype ||
      !Object.entries(s.mined).every(([i, v]) => valid(i) && byId[i].ore && uint(v)) ||
      !Object.entries(s.wreck).every(
        ([i, v]) => valid(i) && Array.isArray(v) && v.length === 2 && v.every((n) => uint(n)),
      ) ||
      !Array.isArray(s.raiders) ||
      s.raiders.length > 3 ||
      !s.raiders.every((r) => valid(r.id) && uint(r.eta) && uint(r.grade, 8) && r.grade > 0) ||
      !Array.isArray(s.log) ||
      s.log.length > 90 ||
      !s.log.every((l) => uint(l.day) && typeof l.text === 'string' && l.text.length < 500)
    )
      return null
    if (
      gate(s, s.here) ||
      s.cleared.some((i) => gate(s, i) || !s.visited.includes(i)) ||
      s.tech.some((i) => !clear(s, techs[i].need) || (techs[i].prev && !has(s, techs[i].prev)))
    )
      return null
    const clean = Object.fromEntries(Object.keys(newCampaign()).map((k) => [k, s[k]]))
    clean.raiders = s.raiders.map(({ id, eta, grade }) => ({ id, eta, grade }))
    clean.log = s.log.map(({ day, text }) => ({ day, text }))
    if ('crates' in s) {
      if (
        Object.getPrototypeOf(s.crates) !== Object.prototype ||
        !Object.entries(s.crates).every(([id, bag]) => Object.hasOwn(s.wreck, id) && validCargo(s, bag))
      )
        return null
      clean.crates = s.crates
    }
    if ('drift' in s) {
      if (
        Object.getPrototypeOf(s.drift) !== Object.prototype ||
        !Object.entries(s.drift).every(
          ([k, o]) =>
            Object.hasOwn(s.wreck, k) &&
            Object.getPrototypeOf(o) === Object.prototype &&
            Object.keys(o).length === 2 &&
            uint(o.frames, 103) &&
            Object.getPrototypeOf(o.returns) === Object.prototype &&
            Object.entries(o.returns).every(
              ([p, n]) =>
                Object.hasOwn(parts, p) && parts[p].alloy && !locked(s, parts[p]) && uint(n, 96) && n,
            ) &&
            Object.values(o.returns).reduce((a, b) => a + b, 0) <= 96,
        )
      )
        return null
      clean.drift = s.drift
    }
    if ('hangar' in s) {
      if (!validLibrary(s.hangar)) return null
      clean.hangar = s.hangar.map(design)
    }
    if ('yard' in s) {
      clean.yard = readYard(s)
      if (!clean.yard) return null
    } else if (s.owned.some((i) => i >= 4)) return null
    if ('damage' in s) {
      clean.damage = s.damage
      if (!validFleet(clean)) return null
    }
    if ('airDamage' in s) {
      clean.airDamage = s.airDamage
      if (!validAirDamage(clean)) return null
    }
    if ('pilots' in s) {
      clean.pilots = s.pilots
      if (!validCrew(clean)) return null
    }
    return clean
  } catch {
    return null
  }
}
