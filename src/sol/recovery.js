// The fitting is the design of record. Damage marks its vacant sockets.
// Quotes are pure. Only a successful campaign action can spend inventory.
import { decode, gridFit, isFighterDeck, isGrid, limit } from './grid.js'
import { bus, designRoom, fitFor, locked, modules, parts, spare, writeOff } from './yard.js'
import {
  condition,
  disabledHull,
  full,
  healthOf,
  mounts,
  points,
  validHealth,
  wounded,
  writeHealth,
} from './integrity.js'
import { vessel } from './damage.js'
import { crew, flightAwards, post, saveCrew } from './pilots.js'
import { airLosses, saveWing, assigned, grounded } from './airCondition.js'

export function validFleet(s) {
  if (!('damage' in s)) return true
  if (!s.damage || Object.getPrototypeOf(s.damage) !== Object.prototype) return false
  const keys = Object.keys(s.damage)
  return (
    keys.length > 0 &&
    keys.every((k) => String(+k) === k && s.owned.includes(+k) && validHealth(fitFor(s, +k), s.damage[k]))
  )
}

// No raw flight object goes in a save. A cut can leave a perfectly good
// unit adrift, but the carrier no longer owns it until the wreck is cleared.
export function recordLosses(s, g) {
  const wings = airLosses(s, g)
  if (!wings) return null
  const awards = g.air ? flightAwards(s, g) : null
  if (g.air && !awards) return null
  const updates = []
  const returns = {}
  let frames = g.boarded,
    missing = 0
  for (const a of g.humans) {
    const id = a.fleetId
    const h = healthOf(a)
    const old = condition(s, id)
    const fit = fitFor(s, id)
    if (h.some((x) => x !== full) && !validHealth(fit, h)) return null
    const layout = mounts(fit)
    const gone = []
    for (const q of a.sections) {
      if (layout[q.i] !== q.k) return null
      if (old?.[q.i + 1] === 0) {
        if (h[q.i + 1]) return null
        continue
      }
      if (h[q.i + 1]) continue
      gone.push(q.k)
      missing++
      if (q.i && q.brokenAt != null && q.hp === q.max) {
        if (parts[q.k]?.alloy) returns[q.k] = (returns[q.k] || 0) + 1
        else frames++
      }
    }
    updates.push({ id, h, gone })
  }
  for (const { id, h, gone } of updates) {
    for (const k of gone) writeOff(s, k)
    writeHealth(s, id, h)
  }
  for (const { id, units } of wings) saveWing(s, id, units)
  if (awards) {
    saveCrew(s, awards.list)
    g.pilotReport = awards.report
  }
  return { missing, frames, returns }
}

export const port = (s, site = s.here) =>
  site === 'earth' ||
  ((s.bases.includes(site) || (['mars', 'jupiter', 'saturn'].includes(site) && s.cleared.includes(site))) &&
    !s.raiders.some((r) => r.id === site && r.eta <= s.day))
export const servicePorts = (s) => s.visited.filter((id) => port(s, id))
export const stranded = (s) => wounded(s).find((id) => disabledHull(s, id) || vessel(s, id).disabled[2])
export const activeStats = (s, id = s.hull) => vessel(s, id).stats
function armed(s, a) {
  if (!a.disabled[1]) return true
  if (a.disabled[4]) return false
  // Embarking a custom wing replaces the default strike drones. At least
  // one occupied cockpit must be flyable from the remaining flight ports.
  if (a.fit?.wing?.length) {
    const pilots = crew(s)
    return assigned(s, a.fleetId).some(
      (d) =>
        !grounded(d) &&
        d.spec.cost <= a.stats.fighters &&
        pilots.some((p) => p.post === post(a.fleetId, d.index)),
    )
  }
  // Only dedicated escort decks launch stock strike drones automatically.
  return !a.escort || a.sections.some((p) => !p.lost && isFighterDeck(p.k))
}
export function barred(s, mode) {
  if (mode === 'trial') return false
  if (mode === 'fly') return stranded(s) != null
  if (disabledHull(s)) return true
  const a = condition(s) && vessel(s)
  if (!a) return false
  if (mode === 'extract') return a.disabled[4]
  if (mode === 'fight' && !armed(s, a))
    return s.escort == null || disabledHull(s, s.escort) || !armed(s, vessel(s, s.escort))
  return false
}
// Local defense can proceed on maneuvering jets. An orbital approach also
// needs the entire travelling formation, including ships in reserve.
export const interceptBlocker = (s) => stranded(s) ?? (barred(s, 'fight') ? s.hull : null)

export function support(s) {
  // Reserves travel with the convoy. A tender can patch a carrier whose
  // own flight deck was destroyed, but needs a working bay of its own.
  let best
  for (const id of s.owned) {
    const a = vessel(s, id, false)
    if (!a.hp || a.disabled[4]) continue
    const n = a.stats.grid?.bays.length || 1
    const rate = a.stats.repair * Math.sqrt(a.bus) * Math.min(1.55, 1 + (n - 1) * 0.18)
    if (!best || rate > best.rate) best = { id, name: a.name, rate }
  }
  return best
}
export function priorityPart(a) {
  return (
    a.sections.find((q) => q.lost && canReach(a, q)) ||
    a.sections.filter((q) => !q.lost && q.hp < q.max).sort((x, y) => x.hp / x.max - y.hp / y.max)[0] ||
    a.sections[0]
  )
}
export const canReach = (a, q) => q.i === 0 || q.links.some((i) => !a.sections[i].lost)
export function donorParts(s, q) {
  return q?.lost
    ? modules.filter((p) => q.slot === p.slot && p.id !== q.k && spare(s, p) > 0 && !locked(s, p))
    : []
}
export function repairFit(s, id, q, k) {
  const f = fitFor(s, id)
  if (k === q.k) return f
  if (!donorParts(s, q).some((p) => p.id === k)) return null
  if (!isGrid(f)) return { ...f, [q.slot]: k }
  const cells = decode(f.grid)
  if (cells[q.i].port) cells[q.i].port.k = k
  else cells[q.i].k = k
  return gridFit(f, cells)
}
const gain = (h, i, p, n) => {
  if (!h[i] || h[i] >= full || n <= 0) return 0
  const old = points(p, h[i])
  const add = Math.min(p.max - old, n)
  h[i] = Math.min(full, Math.round(((old + add) * full) / p.max))
  return add
}
const value = (x) => Math.ceil(x - 1e-8)
function fieldJob(s, a, q, h) {
  const tender = support(s)
  if (!a.hp) return { error: 'A derelict needs a shipyard.' }
  if (!tender) return { error: 'All flight decks are down. Get to a shipyard.' }
  let budget = Math.round(240 * tender.rate)
  const hull = gain(h, 0, a, budget)
  const work = []
  const ordered = a.sections
    .filter((t) => t.hp > 0 && t.hp < t.max)
    .sort((p, r) => (p === q ? -1 : r === q ? 1 : p.hp / p.max - r.hp / r.max))
  for (const part of ordered) {
    const n = gain(h, part.i + 1, part, budget)
    if (n) work.push(part.i)
    budget -= n
  }
  if (!work.length && !hull) return { error: 'Only missing sections remain. Replace them at a shipyard.' }
  return { h, days: 1, alloy: 1, cores: 0, work, hull: value(hull), tender }
}

function dockJob(s, a, q, h, mode, k) {
  const id = a.fleetId,
    all = mode !== 'part',
    slow = mode === 'reserve'
  if (!port(s)) return { error: 'Reach a shipyard first.' }
  if (!all && !q.lost) return { error: 'This part is still attached.' }
  if (!all && !canReach(a, q)) return { error: 'Replace a connecting section first.' }
  const fit = all ? fitFor(s, id) : repairFit(s, id, q, k)
  if (!fit) return { error: 'No compatible spare in storage.' }
  if (!all && k !== q.k && !designRoom(s, parts[k], 1)) return { error: 'Fleet limit reached.' }
  const { draw, supply } = bus(fit)
  if (draw > supply) return { error: 'Needs ' + (draw - supply) + ' more power.' }
  let alloy = 0,
    cores = 0,
    frames = 0,
    slots = 0,
    savings = 0
  const spares = {},
    make = {},
    work = []
  const hull = all || !q.i ? value(a.max - a.hp) : 0
  let patch = hull
  if (hull) h[0] = full
  for (const p of a.sections) {
    if (!all && p.i !== q.i) continue
    if (p.hp === p.max && !p.lost) continue
    h[p.i + 1] = full
    work.push(p.i)
    if (!p.lost) {
      patch += p.max - p.hp
      continue
    }
    slots++
    const key = all ? p.k : k,
      part = parts[key]
    if (part?.alloy) {
      if ((spares[key] || 0) < spare(s, part)) {
        spares[key] = (spares[key] || 0) + 1
        savings += part.alloy
      } else {
        if (key !== p.k) return { error: 'Spare already installed.' }
        make[key] = (make[key] || 0) + 1
        if ((s.yard?.made[key] || 0) + make[key] > limit + Number(!!s.yard?.retired?.includes(key)))
          return { error: 'Fleet limit reached.' }
        alloy += part.alloy
        cores += part.cores
      }
    } else if (p.i && frames < (s.yard?.frames || 0)) {
      frames++
      savings += 2
    } else alloy += p.i ? 2 : 4
  }
  if (!work.length && !hull) return { error: 'No service needed.' }
  // Emergency production is always possible, even before the first Earth
  // victory. The price is measured in lost campaign days, never real time.
  if (patch > 0 && a.hp) alloy += Math.ceil(patch / 540)
  const days = Math.max(1, Math.ceil((work.length + slots) / 4)) + (!a.hp ? 3 : 0)
  const extra = slow ? Math.max(1, alloy + cores * 5) : 0
  return {
    h,
    fit,
    draw,
    supply,
    work,
    hull,
    slots,
    frames,
    spares,
    savings,
    make,
    days: days + extra,
    alloy: slow ? 0 : alloy,
    cores: slow ? 0 : cores,
  }
}

export function repairOrder(s, { id, mode, i = 0, k } = {}) {
  const old = condition(s, id)
  if (
    !s.owned.includes(id) ||
    !old ||
    !Number.isInteger(i) ||
    !['drones', 'part', 'dock', 'reserve'].includes(mode)
  )
    return { error: 'Select a damaged ship.' }
  // All repair quotes use full-strength hull points, regardless of duty.
  const a = vessel(s, id, false),
    q = a.sections[i]
  if (!q) return { error: 'No such mount.' }
  const h = old.slice()
  const job = mode === 'drones' ? fieldJob(s, a, q, h) : dockJob(s, a, q, h, mode, k ?? q.k)
  if (job.error) return job
  if (job.alloy > s.alloy || job.cores > s.cores) job.error = 'Insufficient stores'
  return { ...job, id, mode, i, k: k ?? q.k, name: a.name }
}

export function performRepair(s, arg) {
  const r = repairOrder(s, arg)
  if (r.error) return null
  if (r.fit) {
    if (r.mode === 'part' && r.k !== mounts(fitFor(s, r.id))[r.i]) {
      s.yard ??= { ships: {}, made: {} }
      s.yard.ships[r.id] = r.fit
    }
    for (const [k, n] of Object.entries(r.make)) {
      const total = (s.yard.made[k] || 0) + n
      s.yard.made[k] = Math.min(limit, total)
      // A previously lost research award may be rebuilt into its own
      // allocation, at the normal fabrication cost, if 48 others exist.
      if (total > limit) {
        s.yard.retired = s.yard.retired.filter((id) => id !== k)
        if (!s.yard.retired.length) delete s.yard.retired
      }
    }
    if (r.frames && !(s.yard.frames -= r.frames)) delete s.yard.frames
  }
  writeHealth(s, r.id, r.h)
  s.alloy -= r.alloy
  s.cores -= r.cores
  return r
}
export function jobLog(r) {
  const note =
    r.mode === 'drones'
      ? r.tender.name + ' drones patched ' + r.name
      : r.mode === 'part'
        ? 'Replaced a section on ' + r.name + ' with ' + (parts[r.k]?.name || 'a hull section')
        : (r.mode === 'reserve' ? 'Reserve crews restored ' : 'Shipyard restored ') + r.name
  const count = (r.frames || 0) + Object.values(r.spares || {}).reduce((n, k) => n + k, 0)
  return (
    note +
    ' in ' +
    r.days +
    (r.days === 1 ? ' day' : ' days') +
    (count ? ' using ' + count + (count === 1 ? ' spare' : ' spares') : '') +
    '.'
  )
}
export const role = (s, id) => (id === s.hull ? 'Flagship' : id === s.escort ? 'Escort' : 'Reserve')
