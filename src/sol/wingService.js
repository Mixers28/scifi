// Flight plans and ammunition are free. Restoring a physical airframe uses
// the same alloy and optional salvaged hull kits as carrier reconstruction.
import { assigned, needsWork, airSummary, saveWing, tail } from './airCondition.js'
import { port } from './recovery.js'
import { vessel } from './damage.js'
import { shipName } from './yard.js'

export const deckOffline = (deck) => !deck.hp || deck.disabled[4] || !deck.stats.fighters

export function wingOrder(s, args) {
  const { id, where, index, kits = false } = args || {}
  if (
    !s.owned.includes(id) ||
    !['carrier', 'yard'].includes(where) ||
    typeof kits !== 'boolean' ||
    (index !== 'all' && !Number.isInteger(index))
  )
    return { error: 'Choose a carrier and a craft.' }
  const units = assigned(s, id)
  const targets = units.filter((d) => needsWork(d) && (index === 'all' || d.index === index))
  if (!targets.length) return { error: 'No work needed.' }

  const yard = where === 'yard'
  const deck = vessel(s, id, false)
  const { damaged, lost } = airSummary(targets)
  const frames = kits ? Math.min(lost, s.yard.frames || 0) : 0
  let alloy = 0,
    work = 0,
    longest = 0
  for (const d of targets) {
    const price = [2, 3, 5][d.spec.frame] + (yard ? 0 : 1)
    alloy += d.hp ? Math.ceil(((price - 1) * (d.max - d.hp)) / d.max) : price
    const time = d.hp ? d.spec.cost : 3 + d.spec.frame
    longest = Math.max(longest, time)
    work += time
  }
  alloy -= 2 * frames
  // Larger decks can run more jobs concurrently. The yard has dedicated
  // slips, including when every flight port on the carrier is offline.
  const lanes = yard ? 6 : Math.max(1, Math.ceil(deck.stats.fighters / 3))
  const days = Math.ceil(Math.max(longest, work / lanes) / (yard ? 2 : 1))
  const carrier = shipName(s, id)
  const group = /\bwing$/i.test(carrier) ? carrier : carrier + ' wing'
  const error =
    yard && !port(s)
      ? 'Reach an open shipyard.'
      : !yard && deckOffline(deck)
        ? 'Flight deck offline. Repair the carrier or use a shipyard.'
        : alloy > s.alloy
          ? 'Need ' + (alloy - s.alloy) + ' more alloy.'
          : ''
  return {
    id,
    where,
    index,
    alloy,
    days,
    frames,
    damaged,
    lost,
    name: targets.length === 1 ? tail(targets[0]) : group,
    error,
  }
}

export function serviceWing(s, args) {
  const job = wingOrder(s, args)
  if (job.error) return null
  const units = assigned(s, job.id)
  for (const d of units) if (job.index === 'all' || job.index === d.index) d.hp = d.max
  s.alloy -= job.alloy
  if (job.frames && !(s.yard.frames -= job.frames)) delete s.yard.frames
  saveWing(s, job.id, units)
  return job
}

export const wingBill = (r) =>
  r.alloy +
  ' alloy' +
  (r.frames ? ' + ' + r.frames + (r.frames === 1 ? ' kit' : ' kits') : '') +
  ' · ' +
  r.days +
  (r.days === 1 ? ' day' : ' days')
export const wingLog = (r) =>
  (r.where === 'yard' ? 'Shipyard' : 'Carrier') +
  ' · ' +
  r.name +
  ' · ' +
  [r.damaged && r.damaged + ' repaired', r.lost && r.lost + ' rebuilt'].filter(Boolean).join(' and ') +
  ' · ' +
  wingBill(r)
