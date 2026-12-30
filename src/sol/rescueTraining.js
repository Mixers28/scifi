// The instructor uses regular orders. No bonus damage, scripted losses
// or free pilots. The campaign never invokes this assistant.
import { dist } from './flight.js'

export function pilot(g) {
  g.command(4)
  g.command(0)
  g.command(1)
  if (g.humans.some((a) => a.hp > 0 && a.hp < a.max * 0.8)) g.command(2)
  if (g.alive.some((b) => b.charge > 0 && b.charge < 1.46)) g.command(3)
  if (g.missiles.some((m) => !m.human && m.wait <= 0 && dist(m, g.ship) < 427)) g.command(6)
  g.command(7)
  g.command(5)
}

// Repeat the Saturn approach used to earn the post-battle drill save.
// Advance in fixed simulation ticks so pausing and rendering don't affect
// the decisions. The player retains maneuver and rescue control.
export function approachOrders(g, tick) {
  if (tick < 210 || tick % 30 || !g.target) return
  if (tick === 210) g.air.order(g, 'cycle', g.air.units)
  // Launch on the initial hull lock, then pin the pursuit by targeting
  // engines. This leaves the deck clear to recover the first damaged wing.
  if (tick >= 240 && !g.target.disabled[2]) while (g.part !== 2) g.subsystem()
  pilot(g)
}
