// Check every combination of mounts against an independently summed bus,
// buyable parts, actual flight setup and serialization. No play history is
// changed. Each candidate starts from the same earned Neptune snapshot.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { readSave, act } from '../src/sol/campaign.js'
import { sockets, modules, frameCost, fitFor, order, profile } from '../src/sol/yard.js'
import { packSave, unpackSave } from '../src/sol/portable.js'
import { fleet } from '../src/fleet.js'
import { Flight } from '../src/sol/flight.js'

const base = readSave(readFileSync('examples/07-Shipyard.json', 'utf8'))
// Use the same equipment and resources as the practice profile, with empty
// blueprint slots. No inventory, research or frame unlocks are injected.
while (base.yard?.plans?.length) assert.ok(act(base, 'forget', 0))
assert.equal(base.tech.length, 9)
const catalog = sockets.map((socket) => modules.filter((part) => part.slot === socket.id))
const frameReport = []
function* kits(mount = 0, equipment = []) {
  if (mount === sockets.length) yield equipment
  else for (const part of catalog[mount]) yield* kits(mount + 1, [...equipment, part])
}
let longest = 0
for (const [frame, item] of fleet.entries()) {
  let powered = 0,
    overload = 0
  const signatures = new Set()
  for (const parts of kits()) {
    const key = parts.map((p) => p.id).join('/')
    const fit = {
      frame,
      name: 'Rendezvous',
      paint: 2,
      ...Object.fromEntries(parts.map((p) => [p.slot, p.id])),
    }
    const state = structuredClone(base)
    const draw = parts.reduce((total, p) => total + Math.max(p.draw, 0), 0)
    const supply = parts.reduce((total, p) => total + Math.max(-p.draw, 0), 0)
    const mass = parts.reduce((total, p) => total + p.mass, 100)
    const priced = parts.filter((p) => typeof p.need !== 'number')
    const alloy = priced.reduce((total, p) => total + p.alloy, frameCost(frame))
    const cores = priced.reduce((total, p) => total + p.cores, 0)
    assert.ok(!signatures.has(key))
    signatures.add(key)
    const bill = order(state, null, fit)
    assert.equal(bill.draw, draw, key)
    assert.equal(bill.supply, supply, key)
    assert.equal(bill.alloy, alloy, key)
    assert.equal(bill.cores, cores, key)
    assert.equal(bill.trial, draw <= supply, key)
    const action = act(state, 'outfit', { id: null, fit })
    if (draw > supply) {
      assert.equal(action, null, key)
      assert.match(bill.error, /more power/)
      assert.deepEqual(state, base)
      overload++
      continue
    }
    assert.ok(action?.build, key)
    assert.equal(bill.error, '', key)
    const code = packSave(state)
    longest = Math.max(code.length, longest)
    const restored = unpackSave(code)
    assert.deepEqual(fitFor(restored), fit)
    const flight = new Flight(restored, 'free')
    assert.equal(flight.ship.index, frame)
    const z = flight.ship.stats
    assert.equal(z.mass, mass)
    assert.equal(
      z.fighters,
      (frame === 2 ? 5 : 3) + (fit.bay === 'drill' ? -1 : ['strike', 'hive'].includes(fit.bay) ? 2 : 0),
    )
    assert.equal(z.rail, ['spinal', 'battery'].includes(fit.gun))
    assert.equal(z.lance, ['prism', 'battery'].includes(fit.gun))
    assert.ok(z.thrust > 0 && z.transit > 0 && z.cooling > 0)
    assert.equal(z.thrust, profile(restored).thrust)
    powered++
  }
  assert.equal(signatures.size, 2500)
  frameReport.push({ frame: item.name, powered, overload })
}
const powered = frameReport.reduce((n, f) => n + f.powered, 0)
const blocked = frameReport.reduce((n, f) => n + f.overload, 0)
assert.equal(powered + blocked, 10000)
console.log(
  JSON.stringify(
    {
      build: createHash('sha256').update(readFileSync('dist/index.html')).digest('hex'),
      counts: catalog.map((c) => c.length),
      source: '07-Shipyard',
      frameReport,
      powered,
      blocked,
      longestSaveCode: longest,
      checks: [
        'Unique parts',
        'Power and inventory price',
        'Atomic rejection on power shortfall',
        'Confirm, round-trip and initialize free flight for every powered combination',
        'Mass, railgun, lance, drone complement and finite movement values',
      ],
    },
    null,
    2,
  ),
)
