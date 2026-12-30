// The list index is a permanent service number. A post is a carrier and
// numbered position, independent of the blueprint or its current occupant.
import { assigned, manifest, tail } from './airCondition.js'

const capacity = 384
export const post = (ship, index) => ship * 16 + index
export const shipOf = (seat) => Math.floor(seat / 16)
export const indexOfPost = (seat) => seat % 16
export const ranks = ['Ensign', 'Lieutenant', 'Lt. Commander', 'Commander', 'Captain']
export const thresholds = [0, 25, 70, 145, 250]
export const grade = (xp) => thresholds.filter((n) => xp >= n).length - 1
export const rateBonus = (p) => (p ? 3 * grade(p.xp) : 0)
const calls =
  'Vega Atlas Echo Rook Kestrel Ember Ghost Nova Bishop Mira Arrow Orbit Comet Reef Lynx Flint'.split(' ')
const names =
  'Mara Velez/Daniel Okafor/Hana Sato/Evan Reid/Arun Shah/Nora Quinn/Jin Park/Imani Ward/Rafael Costa/Anika Rao/Kai Weber/Lucia Silva/Zara Mensah/Teo Hale/Astrid Dahl/Malcolm Cole'.split(
    '/',
  )
export const callsign = (id) => calls[id % 16] + (id >= 16 ? ' ' + (Math.floor(id / 16) + 1) : '')
export const pilotName = (id) => {
  const [first] = names[id % 16].split(' ')
  return first + ' ' + names[(id + Math.floor(id / 16)) % 16].split(' ')[1]
}
export const seatList = (s) =>
  s.owned.flatMap((ship) => assigned(s, ship).map((d) => ({ ...d, ship, post: post(ship, d.index) })))
const available = (s) =>
  new Set(
    seatList(s)
      .filter((d) => d.hp)
      .map((d) => d.post),
  )

// Save in tuple form for the compact edition. Expand to fresh objects so
// opening a roster or previewing a trial can never edit a campaign in place.
function unpack(s) {
  return (s.pilots || []).map(([post, xp, missions, sorties, rescues, last, at], id) => ({
    id,
    post,
    xp,
    missions,
    sorties,
    rescues,
    last,
    at,
  }))
}
function fill(s, list) {
  const open = available(s)
  for (const p of list) {
    if (p.post < 0) continue
    if (!open.delete(p.post)) p.post = -1
  }
  for (const seat of open) {
    // A replacement launches with a relief ensign. A survivor in reserve
    // stays available for an explicit reassignment by the player.
    let p = list.find((p) => p.post < 0 && !p.at && !p.missions && !p.rescues)
    if (!p && list.length < capacity) {
      p = { id: list.length, xp: 0, missions: 0, sorties: 0, rescues: 0, last: -1 }
      list.push(p)
    }
    p ??= list.find((p) => p.post < 0 && !p.at)
    if (p) {
      p.post = seat
      p.last = -1
    }
  }
  return list
}
export const crew = (s) => fill(s, unpack(s))
export const survivors = (s, site = s.here) => unpack(s).filter((p) => p.at === site)
export function saveCrew(s, list) {
  if (!list.length) {
    delete s.pilots
    return
  }
  s.pilots = list.map(({ post, xp, missions, sorties, rescues, last, at }) => [
    post,
    xp,
    missions,
    sorties,
    rescues,
    last,
    ...(at ? [at] : []),
  ])
}
export function relief(s) {
  if (s.pilots) saveCrew(s, crew(s))
}
export function validCrew(s) {
  const data = s.pilots
  if (!Array.isArray(data) || !data.length || data.length > capacity) return false
  const open = available(s)
  const reserved = new Set(seatList(s).map((d) => d.post))
  const validSeat = (n) => n === -1 || reserved.has(n)
  for (const row of data) {
    if (!Array.isArray(row) || ![6, 7].includes(row.length) || !row.slice(0, 6).every(Number.isSafeInteger))
      return false
    const [post, xp, missions, sorties, rescues, last, site] = row
    if (
      !validSeat(post) ||
      !validSeat(last) ||
      xp < 10 * missions ||
      xp > 25 * missions ||
      missions < 0 ||
      sorties < missions ||
      sorties > 1e9 ||
      rescues < 0 ||
      rescues > missions
    )
      return false
    if (post >= 0 && (!open.delete(post) || last !== -1)) return false
    if (row.length === 7 && (post !== -1 || !s.visited.includes(site) || rescues >= missions)) return false
    if (last !== -1 && !site && !rescues) return false
  }
  return (
    !open.size || (data.length === capacity && data.every(([seat, , , , , , site]) => seat >= 0 || site))
  )
}

// Capture associations before the designer writes the new fit. Keep people
// with their own tail numbers when other groups are added, removed or moved.
export function refitCrew(s, ship, wing) {
  if (!s.pilots && !s.owned.some((id) => s.yard?.ships[id]?.wing?.length)) return
  const list = crew(s)
  const old = assigned(s, ship),
    next = manifest(wing)
  for (const p of list)
    for (const key of ['post', 'last']) {
      if (shipOf(p[key]) !== ship) continue
      const d = old[indexOfPost(p[key])]
      const match = next.find(
        (t) => t.number === d?.number && t.name.toUpperCase() === d.name.toUpperCase(),
      )
      p[key] = match ? post(ship, match.index) : -1
    }
  saveCrew(s, list)
}

export function assignPilot(s, arg) {
  if (!Number.isInteger(arg?.id) || !Number.isInteger(arg.post) || arg.post < 0) return null
  const list = crew(s)
  const from = list[arg.id],
    to = list.find((p) => p.post === arg.post)
  if (!from || from.at || from === to || !available(s).has(arg.post)) return null
  if (to) to.post = from.post
  from.post = arg.post
  from.last = -1
  const seat = seatList(s).find((d) => d.post === arg.post)
  saveCrew(s, list)
  return { id: from.id, relieved: to?.id, ship: seat.ship, tail: tail(seat) }
}
export function rescuePilots(s) {
  const list = crew(s)
  const saved = list.filter((p) => p.at === s.here)
  if (!saved.length) return null
  for (const p of saved) {
    p.rescues++
    delete p.at
  }
  saveCrew(s, fill(s, list))
  return saved
}

export function gain(d) {
  if (!d.sorties || (!d.shots && d.hp >= d.start)) return 0
  return 10 + Math.min(10, 2 * d.shots) + (d.recoveries ? 5 : 0)
}

// All careers are staged before the fleet ledger changes. No awards for
// duplicate settlement, training, an unlaunched fighter, or a stale crew.
export function flightAwards(s, g) {
  const list = crew(s),
    report = []
  for (const d of g.air?.units || []) {
    const seat = post(d.source.fleetId, d.index)
    const p = list.find((p) => p.post === seat)
    if (
      p?.id !== d.pilot?.id ||
      p?.xp !== d.pilot?.xp ||
      (d.pod && (d.hp || !d.sorties || d.pod.pilot !== d.pilot || !g.air.pods.includes(d.pod)))
    )
      return null
    if (!p) continue
    if (
      ![d.sorties, d.recoveries, d.shots].every((i) => Number.isSafeInteger(i) && i >= 0 && i < 1e6) ||
      d.recoveries > d.sorties
    )
      return null
    const earned = gain(d)
    if (!d.hp) p.post = -1
    p.sorties += d.sorties
    if (p.sorties > 1e9) return null
    if (!earned) continue
    const former = grade(p.xp)
    p.xp += earned
    p.missions++
    const rank = grade(p.xp)
    let status = 'active'
    if (!d.hp) {
      p.last = seat
      if (d.pod?.secured) {
        p.rescues++
        status = 'rescued'
      } else {
        p.at = s.here
        status = 'adrift'
      }
    }
    report.push({ id: p.id, earned, rank, promoted: rank > former, status, tail: tail(d) })
  }
  return { list, report }
}
