// Deterministic flight checks. Keep the longer sweep separate from npm test.
import assert from 'node:assert/strict'
import { newCampaign } from '../src/sol/campaign.js'
import { random } from '../src/sol/media.js'
import { Expedition } from '../src/sol/rings/expedition.js'
import { contacts } from '../src/sol/rings/sector.js'

function travel(g, done, description) {
  for (let i = 0; i < 4000 && !done() && g.flying; i++) g.tick()
  assert(done(), description + ' stopped at ' + g.p.toArray().map(Math.round).join(', ') + ' in ' + g.phase)
}
function launch(g) {
  g.launch()
  travel(g, () => g.active, 'Launch')
}
function dock(g, label) {
  g.recall()
  travel(g, () => g.phase === 'bay', label)
}

// The sixth digit selects paint. Cover all five performance-affecting
// choices with the patrol active and no shots fired by the pilot.
let lowest = Infinity
for (let k = 0; k < 3 ** 5; k++) {
  const kit = k.toString(3).padStart(5, '0') + '0'
  const state = newCampaign()
  state.hangar = [{ kit, name: 'Test craft' }]
  const g = new Expedition(state)
  assert.equal(g.fighter.kit, kit)
  launch(g)
  for (const item of contacts) {
    g.guideTo(item)
    travel(g, () => !g.guide, kit + ' seeking ' + item.id)
    assert(g.ready)
    g.interact()
  }
  dock(g, kit)
  assert.equal(g.stored.size, 3)
  lowest = Math.min(lowest, g.spec.hp - g.receipt.hp)
}
console.log('243 equipment combinations returned with all three finds. Lowest remaining hull', lowest)

// Isolate navigation from combat, randomizing position, drift phase,
// velocity and heading. Avoid starting inside an obstacle.
const g = new Expedition(newCampaign())
const next = random(97411)
const count = 1200
let damaged = 0
for (let i = 0; i < count; i++) {
  g.fighterIndex = i % 3
  g.reset()
  launch(g)
  g.time = i * 31
  g.tick()
  for (const sentry of g.sentries) sentry.hp = 0
  const p = g.p
  do {
    p.set((next() - 0.5) * 1420, (next() - 0.5) * 650, -480 + (next() - 0.5) * 1530)
  } while (
    g.sector.blocks.some(({ box }) => box.distanceToPoint(p) < g.radius + 0.2) ||
    g.sector.ice.some((b) => p.distanceTo(b.p) < b.r + g.radius + 0.2)
  )
  g.yaw = (next() - 0.5) * 6
  g.pitch = (next() - 0.5) * 2
  g.velocity.copy(g.forward).multiplyScalar(next() * g.spec.speed * 0.38)
  dock(g, 'Return ' + i)
  if (g.receipt.hp) damaged++
}
console.log(count, 'navigation trials returned to the deck.', damaged, 'needed repairs.')
