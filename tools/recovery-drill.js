// Recreate a forced withdrawal with ordinary campaign orders and controls.
// No edits to HP, inventory or navigation. This profile never overwrites a player's saves.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { pilot, sortie } from './sol-tour.js'
import { newCampaign, act, readSave, towRoutes } from '../src/sol/campaign.js'
import { Flight } from '../src/sol/flight.js'
import { vessel } from '../src/sol/damage.js'
import { spare, parts, fitFor } from '../src/sol/yard.js'
import { showcase } from '../src/sol/ships.js'
import { condition } from '../src/sol/integrity.js'
import { packSave, portable, unpackSave } from '../src/sol/portable.js'

export function scenario() {
  let s = newCampaign()
  const trace = []
  function take(action, arg) {
    const r = act(s, action, arg)
    assert(r, action)
    const after = readSave(JSON.stringify(s))
    assert.deepEqual(after, s)
    assert.deepEqual(unpackSave(packSave(s)), portable(s))
    const a = vessel(s)
    trace.push({
      day: s.day,
      site: s.here,
      action,
      name: a.name,
      hp: Math.round(a.hp * 100) / 100,
      max: a.max,
      missing: a.sections.filter((q) => q.lost).map((q) => q.k),
      remaining: condition(s),
      drive: a.disabled[2] ? 'offline' : fitFor(s).engine,
      thrust: +a.stats.thrust.toFixed(2),
      alloy: s.alloy,
      spares: spare(s, parts.boost),
      frames: s.yard?.frames || 0,
      spend: r.alloy,
      earn: r.extra,
      days: r.days,
    })
    return r
  }
  const { g } = sortie(s, 'fight', (f, i) => {
    if (i !== 0) return
    for (let i = 0; i < 5; i++) f.subsystem()
    for (const k of [4, 0, 1]) f.command(k)
  })
  assert.equal(g.phase, 'victory')
  take('battle', g)
  const win = structuredClone(s)
  assert.equal(take('recover').intact.boost, 1)
  take('service', { id: 0, mode: 'dock' })
  take('fly', { id: 'luna' })
  for (let i = 0; i < 3; i++) take('extract', [0, 0, 0])
  take('research', 'ion')
  take('outfit', { id: null, fit: showcase[0] })
  take('escort', null)
  take('fly', { id: 'mars' })
  const before = structuredClone(s)
  const mars = new Flight(s)
  mars.steering.x = -1
  // Break away, switch to direct helm and slide to port. The ship keeps
  // drifting with its drive exposed to the pursuers after the jets cut.
  for (let tick = 0; tick < 399; tick++) {
    if (tick === 182) {
      mars.direct = true
      mars.cut()
      mars.steering = { slide: -1 }
    }
    if (tick === 342) mars.steering = {}
    if (tick >= 240 && tick % 30 === 0) pilot(mars)
    mars.tick()
  }
  assert.equal(mars.phase, 'active')
  assert.equal(mars.lost, 1)
  assert(mars.ship.disabled[2])
  take('withdraw', mars)
  const adrift = structuredClone(s)
  s = unpackSave(packSave(s))
  const check = new Flight(s)
  assert.equal(check.ship.disabled[2], true)
  assert.equal(check.lost, 1)
  assert(Math.abs(check.ship.hp - mars.ship.hp) < 0.002)
  assert.equal(act(s, 'fly', { id: 'earth' }), null)
  const id = s.hull
  const pressure = check.ship.sections.find((p) => p.k === 'orb' && p.hp < p.max)
  assert(pressure)
  const patch = take('service', { id, mode: 'drones', i: pressure.i })
  assert.equal(patch.work[0], pressure.i)
  assert.equal(vessel(s).hp, vessel(s).max)
  assert.equal(vessel(s).disabled[2], true)
  const patched = structuredClone(s)
  const tow = towRoutes(s)[0]
  assert.equal(tow.to, 'earth')
  take('tow', { id, dest: tow.to })
  const berthed = structuredClone(s)
  const mount = vessel(s).sections.find((p) => p.lost)
  const fitted = take('service', { id, mode: 'part', i: mount.i, k: 'boost' })
  assert.equal(fitted.alloy, 0)
  assert.equal(spare(s, parts.boost), 0)
  assert.equal(condition(s, id), undefined)
  assert.equal(new Flight(s).ship.fit.engine, 'boost')
  assert.equal(vessel(s).disabled[2], false)
  const fixed = structuredClone(s)
  take('fly', { id: 'mars' })
  const { g: back } = sortie(s)
  assert.equal(back.phase, 'victory')
  take('battle', back)
  take('recover')
  return { trace, profiles: { win, before, adrift, patched, berthed, fixed, after: s } }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { trace, profiles } = scenario()
  const folder = resolve('examples/recovery')
  const test = process.argv.includes('--verify')
  if (!test) mkdirSync(folder, { recursive: true })
  function file(name, body) {
    const path = resolve(folder, name)
    if (test) assert.equal(readFileSync(path, 'utf8'), body, name)
    else writeFileSync(path, body)
  }
  for (const [key, s] of Object.entries(profiles)) {
    file(key + '.json', JSON.stringify(s, null, 2) + '\n')
    if (key === 'adrift') file('adrift.txt', packSave(s) + '\n')
  }
  file('trace.json', JSON.stringify(trace, null, 2) + '\n')
  console.table(
    trace.map(({ day, site, action, hp, drive, spares, alloy }) => ({
      day,
      site,
      action,
      hp,
      drive,
      spares,
      alloy,
    })),
  )
}
