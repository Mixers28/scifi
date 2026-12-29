// A hull ID survives changes of command. The first entry is hull integrity,
// followed by section HP in canonical (sorted cell or fixed hardpoint) order.
// Millionths keep fractions stable when an escort changes its effective HP.
// Zero means a physical hole, even if the detached piece itself was unhurt.
import { decode, isGrid, installed, linked, loadPaths } from './grid.js'

export const full = 1_000_000
export const frameSlots = ['structure', 'gun', 'engine', 'power', 'bay', 'extra']
export const condition = (s, id = s.hull) => s.damage?.[id]
export const disabledHull = (s, id = s.hull) => condition(s, id)?.[0] === 0
export const wounded = (s) => s.owned.filter((id) => condition(s, id))
export const needed = (s, id) =>
  condition(s, id)
    ?.slice(1)
    .filter((n) => n === 0).length || 0
export const percent = (v) => Math.min(99, Math.max(1, Math.round((v * 100) / full)))
// Keep the same readout in tactical pause, after action and service.
export const partPercent = (q) =>
  q.lost || !q.hp ? 0 : q.hp >= q.max ? 100 : percent((q.hp / q.max) * full)
export const hullPercent = (s, id) => {
  const h = condition(s, id)?.[0] ?? full
  return h === full ? 100 : h ? percent(h) : 0
}

export function mounts(f) {
  if (isGrid(f)) return decode(f.grid).map(installed)
  return [
    'bridge',
    ...frameSlots
      .slice(1)
      .map((k) => f[k])
      .filter((k) => k !== 'bare'),
  ]
}
export function validHealth(f, h) {
  if (
    !Array.isArray(h) ||
    h.length !== mounts(f).length + 1 ||
    !h.every((n) => Number.isInteger(n) && n >= 0 && n <= full) ||
    !h.some((n) => n < full)
  )
    return false
  if (!h[0]) return h.every((n) => !n)
  if (!h[1]) return false
  if (!isGrid(f)) return true
  const nodes = loadPaths(decode(f.grid))
  for (const q of nodes) q.hp = h[q.i + 1]
  const live = linked(nodes)
  return nodes.every((q) => live.has(q.i) === !!q.hp)
}

export function healthOf(ship) {
  const rate = (p) =>
    p.lost || p.hp <= 0
      ? 0
      : p.hp >= p.max
        ? full
        : Math.max(1, Math.min(full - 1, Math.round((p.hp / p.max) * full)))
  return [rate(ship), ...ship.sections.map((p) => (ship.hp > 0 ? rate(p) : 0))]
}
export function writeHealth(s, id, h) {
  if (h.some((n) => n < full)) {
    s.damage ??= {}
    s.damage[id] = h
  } else if (s.damage) {
    delete s.damage[id]
    if (!Object.keys(s.damage).length) delete s.damage
  }
}
// Keep integral hit points integral when recovering quantized state.
export function points(p, value) {
  const n = (p.max * value) / full
  const v = Math.round(n)
  return !value || value === full
    ? n
    : v > 0 && v < p.max && Math.abs(n - v) <= p.max / (2 * full) + 1e-9
      ? v
      : n
}
