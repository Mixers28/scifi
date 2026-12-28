// Earn the sample flights from the same launch point as the player.
// Include JSON for the standalone game and short codes for the Page.
import { asteria, order, plans, maxPlans } from '../src/sol/yard.js'
import { designs as modular } from '../src/sol/ships.js'
import { act, readSave } from '../src/sol/campaign.js'
import { packSave, portable, unpackSave } from '../src/sol/portable.js'
import { tour } from './sol-tour.js'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
const kinetic = tour().checkpoints
const energy = tour({ energy: true }).checkpoints
const yard = structuredClone(kinetic.saturn)
const commission = act(yard, 'outfit', { id: null, fit: asteria })
assert.ok(commission?.build && commission.alloy === 54 && commission.cores === 0 && commission.days === 8)
// These are the equipment choices made in the 3D designer, transcribed
// from the eight GLB exports. Recreate each with legal campaign actions.
const shop = structuredClone(energy.neptune)
const designs = JSON.parse(readFileSync('examples/ships.json', 'utf8'))
assert.equal(designs.length, maxPlans)
assert.deepEqual(designs[0], asteria)
assert.ok(act(shop, 'research', 'twin'))
for (const [index, design] of designs.entries()) {
  assert.deepEqual(act(shop, 'plan', design), { index })
  assert.equal(order(shop, null, design).error, '')
}
assert.deepEqual(plans(shop), designs)
// Assembling the last two in this order leaves Peregrine as escort.
const armada = structuredClone(shop)
for (const fit of [...designs.slice(1), designs[0]]) {
  assert.equal(order(armada, null, fit).error, '')
  assert.ok(act(armada, 'outfit', { id: null, fit })?.build)
}
assert.equal(armada.yard.ships[armada.hull].name, 'Asteria')
assert.equal(armada.yard.ships[armada.escort].name, 'Peregrine')
// The practice workshop starts with no pre-filled plan slots. Use its
// earned stock for two new carriers and leave the system battle unplayed.
const pair = structuredClone(shop)
delete pair.yard
for (const fit of [modular[1], modular[3]]) {
  assert.equal(order(pair, null, fit).error, '')
  assert.ok(act(pair, 'outfit', { id: null, fit })?.build)
}
assert.equal(pair.yard.ships[pair.escort].name, 'Harrier')
assert.equal(pair.yard.ships[pair.hull].name, 'Auriga')
const examples = {
  '01-Luna': kinetic.luna,
  '02-Mars': kinetic.mars,
  '03-Saturn': kinetic.saturn,
  '04-Neptune': energy.neptune,
  '05-Pluto': kinetic.pluto,
  '06-Asteria': yard,
  '07-Shipyard': shop,
  '08-Fleet': armada,
  '09-Formation': pair,
}
const checking = process.argv.includes('--verify')
const out = process.env.EXAMPLES || 'examples/breach'
if (!checking) mkdirSync(out, { recursive: true })
for (const [k, v] of Object.entries(examples)) {
  const full = JSON.stringify(v, null, 2) + '\n'
  const code = packSave(v) + '\n'
  assert.deepEqual(readSave(full), v)
  assert.deepEqual(unpackSave(code), portable(v))
  for (const [ext, val] of [
    ['.json', full],
    ['.txt', code],
  ]) {
    const path = out + '/' + k + ext
    if (checking) assert.equal(readFileSync(path, 'utf8'), val, path)
    else if (process.argv.includes('--formation')) {
      if (k === '09-Formation') writeFileSync(path, val)
    } else writeFileSync(path, val)
  }
  console.log(k, v.here, v.day)
}
