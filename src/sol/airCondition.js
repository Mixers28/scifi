// The plan describes a flight. Only the carrier owns individual hulls.
// Omit pristine wings from saves and record remaining HP in flight / tail order.
// A zero is an empty reserved berth, distinct from an unassigned berth.
import { performanceOf } from './airframe.js'

export function manifest(wing = [], health) {
  const list = []
  for (const { name, kit, n } of wing) {
    const spec = performanceOf(kit)
    for (let number = 1; number <= n; number++) {
      const index = list.length
      list.push({ name, kit, spec, number, index, hp: health?.[index] ?? spec.hp, max: spec.hp })
    }
  }
  return list
}

export const assigned = (s, id) => manifest(s.yard?.ships[id]?.wing, s.airDamage?.[id])
export const tail = (d) => d.name + ' ' + String(d.number).padStart(2, '0')
export const grounded = (d) => d.hp <= d.max * 0.35
export const needsWork = (d) => d.hp < d.max
// Keep a damaged craft distinct from a full one. A flyable craft always
// reads above the recall threshold, including on small rounded gauges.
export const craftPercent = (d) =>
  !d.hp
    ? 0
    : !needsWork(d)
      ? 100
      : Math.min(99, Math.max(grounded(d) ? 1 : 36, Math.round((d.hp * 100) / d.max)))
export const airStatus = (d) =>
  !d.hp ? 'Lost' : grounded(d) ? 'Grounded' : needsWork(d) ? 'Damaged' : 'Ready'
export const airSummary = (units) => ({
  damaged: units.filter((d) => d.hp && needsWork(d)).length,
  lost: units.filter((d) => !d.hp).length,
})

export function validAirDamage(s) {
  const data = s.airDamage
  if (!data || Object.getPrototypeOf(data) !== Object.prototype) return false
  const entries = Object.entries(data)
  return (
    entries.length > 0 &&
    entries.every(([k, values]) => {
      if (String(+k) !== k || !s.owned.includes(+k) || !Array.isArray(values)) return false
      const units = manifest(s.yard?.ships[k]?.wing)
      return (
        values.length === units.length &&
        values.every((hp, i) => Number.isInteger(hp) && hp >= 0 && hp <= units[i].max) &&
        values.some((hp, i) => hp < units[i].max)
      )
    })
  )
}

export function saveWing(s, id, units) {
  if (units.some(needsWork)) {
    s.airDamage ??= {}
    s.airDamage[id] = units.map((d) => d.hp)
  } else if (s.airDamage) {
    delete s.airDamage[id]
    if (!Object.keys(s.airDamage).length) delete s.airDamage
  }
}

// Reordering other flights, adding healthy hulls and repainting must not
// scramble tail numbers. Never let a free refit erase a casualty.
export function remapWing(s, id, wing) {
  const next = manifest(wing)
  if (!s.airDamage?.[id]) return next
  for (const d of assigned(s, id).filter(needsWork)) {
    const match = next.find(
      (c) =>
        c.number === d.number &&
        c.name.toUpperCase() === d.name.toUpperCase() &&
        c.kit.slice(0, 5) === d.kit.slice(0, 5),
    )
    if (!match) return null
    match.hp = d.hp
  }
  return next
}

// Validate the whole formation before committing any ship or fighter.
// Guns do integral damage. Round fractional work on a live craft once,
// at settlement, and keep a surviving craft at a minimum of one HP.
export function airLosses(s, g) {
  const changes = []
  for (const a of g.humans) {
    const id = a.fleetId
    const before = assigned(s, id)
    const live = g.air?.for(a) || []
    if (before.length !== live.length) return null
    for (const d of before) {
      const f = live[d.index]
      if (
        !f ||
        f.kit !== d.kit ||
        f.name !== d.name ||
        f.number !== d.number ||
        f.max !== d.max ||
        f.start !== d.hp ||
        !Number.isFinite(f.hp) ||
        f.hp < 0 ||
        f.hp > d.hp
      )
        return null
      d.hp = f.hp ? Math.max(1, Math.round(f.hp)) : 0
    }
    if (before.length) changes.push({ id, units: before })
  }
  return changes
}
