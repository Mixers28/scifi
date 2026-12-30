// Earn a full pilot career using the same Saturn checkpoint as Wing service.
// No editing statistics, rolling for ejections or supplying free replacements.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { act, readSave } from '../src/sol/campaign.js'
import { packSave, unpackSave, portable } from '../src/sol/portable.js'
import { crew, ranks, grade, rateBonus, callsign, post, survivors } from '../src/sol/pilots.js'
import { dispatch } from '../src/sol/lifeboat.js'
import { pilot, sortie } from './sol-tour.js'

const checkpoint = (s) => {
  const copy = portable(s)
  assert.deepEqual(readSave(JSON.stringify(s)), s)
  assert.deepEqual(unpackSave(packSave(s)), copy)
  return structuredClone(copy)
}
export function pilotDrill() {
  let s = readSave(readFileSync('examples/wing/after.json', 'utf8'))
  const id = 2,
    seat = post(s.hull, 2)
  const echo = () => crew(s)[id]
  assert.equal(callsign(id), 'Echo')
  const history = [],
    trace = { orbit: s.here, start: s.day, pilot: callsign(id), history }
  const log = (n, earned, rescue) => {
    const p = echo()
    history.push({
      battle: n,
      day: s.day,
      xp: p.xp,
      earned,
      rank: ranks[grade(p.xp)],
      bonus: rateBonus(p),
      launches: p.sorties,
      rescues: p.rescues,
      rescue,
    })
  }
  log(1, echo().xp, 'Beacon')
  function recover() {
    if (survivors(s).length) {
      const prev = s.day
      assert(act(s, 'rescuePilots'))
      assert.equal(s.day, prev + 1)
      assert(!act(s, 'rescuePilots'))
    }
  }
  function restore() {
    for (const id of s.owned) if (s.damage?.[id]) assert(act(s, 'service', { id, mode: 'dock' }))
    if (s.airDamage) assert(act(s, 'serviceWing', { id: s.hull, where: 'yard', index: 'all', kits: true }))
    if (echo().post < 0) assert(act(s, 'assignPilot', { id, post: seat }))
    assert.equal(echo().post, seat)
    assert(!s.airDamage && !s.damage)
    s = checkpoint(s)
  }
  recover()
  const recovered = checkpoint(s)
  restore()
  const assigned = checkpoint(s)
  let secured = 0,
    returned = 0
  for (let n = 2; n <= 11; n++) {
    const before = echo()
    const { g, counts } = sortie(s, 'fight', (g) => {
      dispatch(g)
      pilot(g)
    })
    const unit = g.air.units.find((d) => d.pilot?.id === id)
    assert.equal(unit.pilot.xp, before.xp)
    assert(unit.sorties > 0)
    assert.equal(g.phase, 'victory')
    assert(act(s, 'battle', g))
    assert(!act(s, 'battle', g))
    const delta = g.pilotReport.find((r) => r.id === id)
    assert(delta.earned > 0)
    assert.equal(echo().xp, before.xp + delta.earned)
    assert.equal(echo().missions, n)
    secured += counts.secured || 0
    returned += counts.rescued || 0
    log(n, delta.earned, delta.status)
    assert(act(s, 'recover'))
    recover()
    restore()
  }
  assert.equal(grade(echo().xp), 4)
  assert.deepEqual([...new Set(history.map((h) => h.rank))], ranks)
  assert(secured > 0 && returned > 0)
  assert(echo().rescues > 1)
  trace.dronePickups = secured
  trace.returnedInCombat = returned
  trace.end = s.day
  const captain = checkpoint(s)
  return { recovered, assigned, captain, trace }
}
if (fileURLToPath(import.meta.url) === resolve(process.argv[1] || '')) {
  const out = 'examples/pilots/'
  const write = process.argv.includes('--write')
  if (write) mkdirSync(out, { recursive: true })
  const run = pilotDrill()
  for (const [name, info] of Object.entries(run)) {
    const file = out + name + '.json'
    if (write) writeFileSync(file, JSON.stringify(info, null, 2) + '\n')
    else assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), info, file)
  }
  console.log(JSON.stringify(run.trace, null, 2))
}
