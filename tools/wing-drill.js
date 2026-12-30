// Reproduce the tutorial through normal campaign and flight orders. The
// checkpoint is earned from a new campaign, including its alloy and hull kits.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { pilot, sortie, tour } from './sol-tour.js'
import { act, readSave } from '../src/sol/campaign.js'
import { presets } from '../src/sol/airframe.js'
import { assigned, airStatus, tail } from '../src/sol/airCondition.js'
import { packSave, portable, unpackSave } from '../src/sol/portable.js'
import { wingOrder } from '../src/sol/wingService.js'

function snapshot(s) {
  const copy = structuredClone(portable(s))
  assert.deepEqual(readSave(JSON.stringify(copy)), copy)
  assert.deepEqual(unpackSave(packSave(s)), copy)
  return copy
}

export function wingDrill() {
  const s = tour({ recovery: true }).checkpoints.saturn
  const id = s.hull
  const wing = [
    { ...presets[1], n: 1 },
    { ...presets[0], n: 2 },
  ]
  assert(act(s, 'assignWing', { id, wing }))
  const before = snapshot(s)
  const { g, counts } = sortie(s, 'fight', (g, i) => {
    // Wait 3.5 seconds, then cycle the wing. Disable batteries and drives
    // in succession to capture ships and recover intact frames.
    if (i < 210) return
    if (i === 210) assert(g.air.order(g, 'cycle', g.air.units))
    const k = g.target.disabled[1] ? 2 : 1
    if (!g.target.disabled[k]) while (g.part !== k) g.subsystem()
    pilot(g)
  })
  assert.equal(g.phase, 'victory')
  assert.equal(counts.craftLost, 1)
  assert(act(s, 'battle', g))
  const salvage = act(s, 'recover')
  assert.equal(salvage.frames, 5)
  const after = snapshot(s)
  const ships = assigned(s, id)
  assert.deepEqual(ships.map(airStatus), ['Damaged', 'Grounded', 'Lost'])
  const order = (where, kits = false) => wingOrder(s, { id, where, kits, index: 'all' })
  const trace = {
    campaignDay: s.day,
    location: s.here,
    flightSeconds: +g.elapsed.toFixed(3),
    captures: g.boarded,
    salvage: { alloy: salvage.gain[0], kits: salvage.frames },
    roster: ships.map((d) => ({ tail: tail(d), status: airStatus(d), hp: d.hp, max: d.max })),
    onboard: order('carrier'),
    dock: order('yard'),
    dockWithKit: order('yard', true),
  }
  for (const [where, index, kits] of [
    ['carrier', 0, false],
    ['yard', 1, false],
    ['yard', 2, true],
  ]) {
    assert(act(s, 'serviceWing', { id, where, index, kits }))
    snapshot(s)
  }
  assert(!s.airDamage)
  assert.equal(s.yard.frames, 4)
  assert.deepEqual(s.damage, after.damage)
  const restored = snapshot(s)
  const next = sortie(s).g
  assert.equal(next.phase, 'victory')
  assert(next.air.units.every((d) => d.start === d.max && d.sorties))
  assert(act(s, 'battle', next))
  trace.followUp = {
    phase: next.phase,
    sorties: next.air.units.map((d) => d.sorties),
    hp: s.airDamage?.[id],
  }
  return { before, after, restored, trace }
}

if (fileURLToPath(import.meta.url) === resolve(process.argv[1] || '')) {
  const result = wingDrill()
  const dir = 'examples/wing'
  const write = process.argv.includes('--write')
  if (write) mkdirSync(dir, { recursive: true })
  for (const [key, data] of Object.entries(result)) {
    const path = dir + '/' + key + '.json'
    if (write) writeFileSync(path, JSON.stringify(data, null, 2) + '\n')
    else assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), data, path)
  }
  console.log(JSON.stringify(result.trace, null, 2))
}
