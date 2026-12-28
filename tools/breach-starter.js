// Build using only the earnings from the first battle recorded in breach-browser.py.
// The save contains a blueprint and the parts in storage. The player still chooses to build.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { packSave, unpackSave } from '../src/sol/portable.js'
import { newCampaign, readSave, act } from '../src/sol/campaign.js'
import { systems } from '../src/sol/damage.js'
import { sortie } from './sol-tour.js'
import { Draft } from '../src/sol/drafting.js'
import { positionId } from '../src/sol/grid.js'
import { order, parts, spare } from '../src/sol/yard.js'
import { draftRoute, readDraftRoute } from '../src/sol/impact.js'

const base = fileURLToPath(new URL('../', import.meta.url))
const source = resolve(base, 'game-dev/slices/breach/evidence/pending-salvage.ov')
const input = readFileSync(source, 'utf8')
const s = unpackSave(input)
assert.equal(s.battles, 1)
assert.deepEqual(s.cleared, ['earth'])
assert.deepEqual(s.tech, [])
const recovered = act(s, 'recover')
assert.deepEqual(recovered.intact, { boost: 1, strike: 1 })
assert.equal(s.alloy, 24)
assert.equal(s.cores, 3)
const d = new Draft(s)
d.load({ ...d.fit, name: 'Magpie', paint: 3 })
for (const [x, k, dir] of [
  [0, 'drum', 0],
  [-1, 'battery', 0],
  [0, 'orb', 1],
  [1, 'boost', 1],
  [1, 'strike', 4],
  [0, 'solar', 5],
  [0, 'truss', 4],
]) {
  d.select(positionId({ x, y: 0, z: 0 }))
  d.brush(k)
  assert.equal(d.step(dir), '')
  assert.equal(d.selection.k, k)
}
const fit = d.fit
assert.equal(d.cells.length, 8)
assert.equal(d.bill.error, '')
assert.deepEqual(d.bill.make, [])
assert.deepEqual([d.bill.alloy, d.bill.cores, d.bill.days], [24, 0, 8])
assert.deepEqual(readDraftRoute(draftRoute(fit)), fit)
// Repeat the first engagement with six choices and identical input timing.
// Commands 4, 0, 1 are the actions on number keys 5, 1, 2. The pilot does not
// repeat them, retarget or make steering inputs. All work after that is automatic.
const shots = systems.map((name, index) => {
  const state = newCampaign()
  const { g } = sortie(state, 'fight', (f, tick) => {
    if (tick !== 0) return
    for (let j = 0; j < index; j++) f.subsystem()
    assert.equal(f.part, index)
    for (const k of [4, 0, 1]) f.command(k)
  })
  assert.equal(g.phase, 'victory')
  const victory = act(state, 'win', {
    loss: 1 - g.ship.hp / g.ship.max,
    prizes: g.prizes,
    boarded: g.boarded,
    lost: g.lost,
  })
  assert(victory)
  if (name === 'Spine') assert.deepEqual(state, unpackSave(input))
  const reward = act(state, 'recover')
  const cost = order(state, null, fit)
  assert.equal(state.alloy, 24)
  return {
    target: name,
    seconds: +g.elapsed.toFixed(2),
    hp: Math.round(g.ship.hp),
    captures: g.boarded,
    cores: state.cores,
    intact: Object.entries(reward.intact).map(([k, n]) => ({ key: k, name: parts[k].name, count: n })),
    price: cost.alloy,
    affordable: !cost.error,
  }
})
assert.deepEqual(
  shots.map((t) => t.price),
  [39, 39, 31, 39, 39, 24],
)
assert.deepEqual(
  shots.filter((t) => t.affordable).map((t) => t.target),
  ['Spine'],
)
const results = resolve(base, 'game-dev/slices/breach/evidence/first-salvo.json')
const log =
  JSON.stringify(
    {
      scenario: 'Earth',
      commands: [5, 1, 2],
      tick: 0,
      recovery: 'drones',
      design: fit.name,
      alloy: 24,
      shots,
    },
    null,
    2,
  ) + '\n'
if (process.argv.includes('--verify')) assert.equal(readFileSync(results, 'utf8'), log)
else writeFileSync(results, log)
assert.equal(act(s, 'plan', fit).index, 0)
const checkpoint = JSON.stringify(s, null, 2)
const portable = packSave(s)
assert.deepEqual(readSave(checkpoint), s)
assert.deepEqual(unpackSave(portable), s)
for (const k of ['boost', 'strike']) assert.equal(spare(s, parts[k]), 1)
const built = act(s, 'outfit', { id: null, fit })
assert.equal(built.name, 'Magpie')
assert.equal(s.hull, built.id)
assert.equal(s.alloy, built.extra)
assert.equal(s.cores, 3)
for (const k of ['boost', 'strike']) assert.equal(spare(s, parts[k]), 0)
assert.deepEqual(unpackSave(packSave(s)), s)
for (const [suffix, value] of [
  ['json', checkpoint],
  ['txt', portable],
  ['ovhull', JSON.stringify(fit, null, 2)],
]) {
  const out = resolve(base, 'examples/breach/Magpie.' + suffix)
  if (process.argv.includes('--verify')) assert.equal(readFileSync(out, 'utf8'), value + '\n')
  else writeFileSync(out, value + '\n')
}
console.log('Magpie · Earth · 8 modules · Torch cluster and Strike deck · 24 alloy · 3 cores retained')
