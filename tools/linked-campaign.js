// One campaign, played with ordinary orders. Each step resumes from the same
// portable format that crosses from the full game to the compact edition.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { act, newCampaign, readSave, weekly } from '../src/sol/campaign.js'
import { packProfiles, readProfiles } from '../src/sol/cloud.js'
import { packSave, portable, unpackSave } from '../src/sol/portable.js'
import { fitFor, spare, parts } from '../src/sol/yard.js'
import { presets } from '../src/sol/airframe.js'
import { activeStats, port } from '../src/sol/recovery.js'
import { crew } from '../src/sol/pilots.js'
import { decks } from '../src/sol/departure.js'
import { vessel } from '../src/sol/damage.js'
import { fleetCourse, FleetRun } from '../src/sol/fleetCourse.js'
import { plotOrbit } from '../src/sol/intercept.js'
import { OrbitRun } from '../src/sol/orbitRun.js'
import { pilot, sortie } from './sol-tour.js'

export function resume(s) {
  const raw = JSON.stringify(s)
  assert.deepEqual(readSave(raw), s)
  assert.deepEqual(JSON.parse(readProfiles(packProfiles({ campaign: raw })).campaign), s)
  const moved = unpackSave(packSave(s))
  assert.deepEqual(moved, portable(s))
  return moved
}

export function arrive(s, { practice = false, coast = false, ...config } = {}) {
  const p = fleetCourse(s, config)
  const r = new FleetRun(p, practice)
  r.launch()
  r.arm()
  if (coast) {
    r.advance(p.cutoff)
    r.cut()
  }
  r.advance(2000)
  assert.equal(r.status, 'arrived')
  return r
}

export function campaign() {
  let s = newCampaign()
  const trace = []
  function save(action, detail = {}) {
    trace.push({ action, site: s.here, day: s.day, alloy: s.alloy, cores: s.cores, ...detail })
    s = resume(s)
  }
  function order(action, input) {
    const result = act(s, action, input)
    assert.ok(result, action)
    save(action)
    return result
  }
  function transfer(to, via, bank = 0) {
    const r = new OrbitRun(plotOrbit(s, to, { via, bank }), false)
    r.launch()
    r.arm()
    r.advance(9999)
    assert.ok(r.gain > 0)
    assert.ok(r.land(s))
    assert.equal(s.here, to)
    assert.equal(r.land(s), null)
    save('gravity assist', { via, bank, gain: r.gain })
  }
  function fight(type) {
    const entry = arrive(s, { coast: true, side: -1 }).transfer(s)
    const before = structuredClone(s)
    const { g, counts } = sortie(
      s,
      'fight',
      (g, i) => {
        if (!i && g.air) g.air.order(g, 'cycle', g.air.units)
        pilot(g)
      },
      entry,
    )
    assert.deepEqual(s, before)
    assert.equal(g.info.type, type)
    assert.equal(g.phase, 'victory')
    assert.equal(g.ship.fleetId, s.hull)
    assert.ok(entry.position.z < 0 && entry.position.vz > 0)
    assert.ok(act(s, 'battle', g))
    assert.equal(act(s, 'battle', g), null)
    assert.ok(s.wreck[s.here])
    save(type, {
      ship: g.ship.name,
      z: entry.position.z,
      vz: entry.position.vz,
      sorties: counts.sortie || 0,
      docked: counts.docked || 0,
      serviced: counts.serviced || 0,
    })
    return g
  }
  function salvage() {
    assert.equal(sortie(s, 'salvage').g.phase, 'victory')
    const loot = order('dock')
    assert.equal(act(s, 'recover'), null)
    return loot
  }
  function mine() {
    const { g } = sortie(s, 'extract')
    assert.equal(g.phase, 'victory')
    assert.equal(order('extract', g.collected).amount, g.cargo)
  }

  fight('siege')
  salvage()
  order('service', { mode: 'dock', id: s.hull })
  transfer('l1', 'luna', 30)
  salvage()
  order('fly', { id: 'luna' })
  mine()
  const income = weekly(s)
  order('build')
  assert.ok(weekly(s) > income && port(s))
  order('research', 'ion')
  for (let i = 0; i < 3; i++) mine()
  const fit = JSON.parse(readFileSync('examples/flightdeck/Wayfarer.ovhull', 'utf8'))
  order('outfit', { id: null, fit })
  const id = s.hull
  order('craft', presets[0])
  order('assignWing', { id, wing: [{ ...s.hangar[0], n: 2 }] })
  order('plan', fitFor(s))
  const seats = crew(s).map((p) => p.post)
  assert.ok(decks(vessel(s))[0].inset)
  transfer('mars', 'venus')
  const mars = fight('siege')
  assert.equal(mars.wing.fleetId, 0)
  assert.ok(mars.air.units.every((d) => d.shots > 0))
  assert.equal(s.raiders[0].id, 'luna')
  const loot = salvage()
  assert.ok(loot.intact.strike && loot.intact.rotary && loot.frames)
  const damaged = structuredClone(s)
  assert.equal(activeStats(s).fighters, 0)
  const job = { id, index: 'all', where: 'carrier' }
  assert.equal(act(s, 'serviceWing', job), null)

  // A lost connecting drum keeps both the flight port and the gun disconnected.
  const replace = (i, k) => ({ mode: 'part', id, i, k })
  assert.equal(act(s, 'service', replace(2, 'strike')), null)
  order('service', replace(3, 'drum'))
  assert.equal(spare(s, parts.strike), 1)
  order('service', replace(2, 'strike'))
  order('service', replace(1, 'rotary'))
  assert.equal(spare(s, parts.strike), 0)
  assert.equal(spare(s, parts.rotary), 0)
  assert.equal(activeStats(s).fighters, 5)
  assert.equal(decks(vessel(s))[0].k, 'strike')
  const rebuilt = structuredClone(s)
  order('serviceWing', job)
  for (const ship of [id, s.escort]) order('service', { id: ship, mode: 'drones' })
  order('fly', { id: 'luna' })
  const approach = structuredClone(s)
  const defense = fight('raid')
  assert.ok(defense.air.units.every((d) => d.bay.inset && d.bay.k === 'strike'))
  assert.equal(s.raiders.length, 0)
  order('recover')
  assert.deepEqual(
    crew(s).map((p) => p.post),
    seats,
  )
  return { damaged, rebuilt, approach, final: s, trace }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { damaged, rebuilt, approach, trace } = campaign()
  if (process.argv.includes('--exchange')) console.log(JSON.stringify({ damaged, rebuilt, approach }))
  else console.log(JSON.stringify(trace, null, 2))
}
