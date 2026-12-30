// Run a controlled cut on an isolated copy. The yard and the library both
// use the same module health, attachments and loss of systems as a flight.
import { commission, breach } from './damage.js'
import { hardware, profile, validPlan } from './yard.js'
import { isGrid, gridFit, decode, released } from './grid.js'

export function readHull(text) {
  try {
    if (typeof text !== 'string' || text.length > 4096) return null
    const value = JSON.parse(text)
    if (isGrid(value) && validPlan(value)) return gridFit(value, decode(value.grid))
  } catch {}
  return null
}

// Only the draft crosses the local file boundary. A fragment is never sent
// to the web server. No crew, inventory, technology or save data travels.
export function draftRoute(plan) {
  if (!isGrid(plan) || !validPlan(plan)) return null
  const clean = gridFit(plan, decode(plan.grid))
  return '#workshop/plan/' + encodeURIComponent(JSON.stringify(clean))
}
export function readDraftRoute(hash) {
  const prefix = '#workshop/plan/'
  if (!hash.startsWith(prefix) || hash.length > 4096) return null
  try {
    return readHull(decodeURIComponent(hash.slice(prefix.length)))
  } catch {
    return null
  }
}

export function impactTest(design, tech) {
  const state = { tech: [...tech] },
    sim = { state, elapsed: 0, debris: [], event() {} },
    fit = hardware(state, design),
    stats = profile(state, fit)
  const ship = {
    human: true,
    fit,
    stats,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    ax: 0,
    ay: 0,
    angle: Math.PI,
    d: 92,
    max: stats.hull,
    hp: stats.hull,
    shield: 0,
  }
  commission(state, ship)
  return {
    ship,
    get changed() {
      return sim.debris.length > 0
    },
    get remaining() {
      return gridFit(
        design,
        ship.sections.filter((q) => !q.lost).map((q) => q.cell),
      )
    },
    critical() {
      // The branch can change after a second hit removes a redundant path.
      let best,
        count = -1
      for (const q of ship.sections) {
        if (q.lost || !q.i) continue
        const n = released(ship.sections, q.i).length
        if (n > count) {
          best = q
          count = n
        }
      }
      return best
    },
    fire(q) {
      if (!q?.i || q.lost || ship.sections[q.i] !== q) return []
      const before = sim.debris.length
      breach(sim, ship, q, q.max)
      return sim.debris.slice(before)
    },
  }
}
