// A headless commander that uses the same orders exposed by the UI.
// Every checkpoint is earned by playing an earlier sortie from a new game.
import assert from 'node:assert/strict'
import { writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Flight, dist } from '../src/sol/flight.js'
import { sites, techs, hullPlans } from '../src/sol/atlas.js'
import { wounded, condition, healthOf } from '../src/sol/integrity.js'
import { port, repairOrder } from '../src/sol/recovery.js'
import {
  towRoutes,
  newCampaign,
  readSave,
  gate,
  act,
  raid,
  availableSalvage,
  done,
  has,
} from '../src/sol/campaign.js'
import { packSave, unpackSave, portable } from '../src/sol/portable.js'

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
export function sortie(s, mode = 'fight', run = pilot) {
  const g = new Flight(s, mode)
  const counts = {}
  for (let i = 0; i < 60 * 150 && g.phase === 'active'; i++) {
    if (g.combat && !(i % 30)) run?.(g, i)
    if (!g.combat && g.job && !g.dest) g.approach()
    g.tick()
    for (const evt of g.drain()) counts[evt.type] = (counts[evt.type] || 0) + 1
    for (const a of g.craft) assert.ok(Number.isFinite(a.x + a.y + a.z + a.hp + a.angle + a.vz))
  }
  return { g, counts }
}
// Historic blueprint examples need the original clock and encounters.
// Recovery runs use full outcomes and pay for every repair, even for escorts.
export function tour({ energy = false, output = null, recovery = false } = {}) {
  let state = newCampaign()
  const steps = [],
    checkpoints = {}
  function checkpoint(tag) {
    assert.deepEqual(readSave(JSON.stringify(state)), state)
    const code = packSave(state)
    assert.deepEqual(unpackSave(code), portable(state))
    assert.ok(Buffer.byteLength(JSON.stringify(portable(state))) < 15000)
    checkpoints[tag] = structuredClone(state)
    if (output) writeFileSync(resolve(output, tag + '.json'), JSON.stringify(state, null, 2))
  }
  const doIt = (type, arg) => {
    const before = state.day
    const r = act(state, type, arg)
    if (type === 'battle') {
      arg = { wounded: wounded(state), missing: r?.missing }
    }
    assert.ok(
      r,
      'Rejected ' +
        type +
        ' ' +
        JSON.stringify(arg) +
        ' at ' +
        state.here +
        ' / ' +
        state.alloy +
        ' alloy, ' +
        state.cores +
        ' cores',
    )
    steps.push({ day: state.day, site: state.here, type, arg, alloy: state.alloy, cores: state.cores })
    if (recovery) {
      const row = steps.at(-1)
      row.days = state.day - before
      if (type === 'service')
        Object.assign(row, {
          spent: r.alloy,
          spares: r.spares,
          kits: r.frames,
          hp: r.hull,
          sections: r.work.length,
        })
      state = readSave(JSON.stringify(state))
      assert.ok(state)
      assert.deepEqual(unpackSave(packSave(state)), portable(state))
    }
    assert.deepEqual(readSave(JSON.stringify(state)), state)
    return r
  }
  const fly = (id, fast = false) => {
    if (id !== state.here) doIt('fly', { id, fast })
  }
  function maintain() {
    if (!recovery) return
    const from = state.here
    for (const id of wounded(state)) {
      if (!port(state)) {
        for (let visits = 0; visits < 8 && condition(state, id); visits++) {
          const patch = { id, mode: 'drones' }
          const r = repairOrder(state, patch)
          if (r.error) break
          doIt('service', patch)
        }
        if (!condition(state, id)) continue
        const route = towRoutes(state)[0]
        assert.ok(route, 'Rescue corridor from ' + state.here)
        doIt('tow', { id, dest: route.to })
      }
      if (port(state)) {
        const job = { id, mode: 'dock' }
        if (repairOrder(state, job).error) job.mode = 'reserve'
        doIt('service', job)
        assert.equal(condition(state, id), undefined)
      }
    }
    assert(!state.damage)
    if (from !== state.here) fly(from)
  }
  const fight = () => {
    const { g, counts } = sortie(state)
    assert.equal(g.phase, 'victory', 'Battle at ' + state.here)
    assert.ok(g.kills + g.boarded === g.enemies.length)
    const r = recovery
      ? doIt('battle', g)
      : doIt('win', {
          loss: 1 - g.ship.hp / g.ship.max,
          boarded: g.boarded,
          prizes: g.prizes,
          lost: g.lost,
        })
    Object.assign(steps.at(-1), {
      seconds: +g.elapsed.toFixed(2),
      hull: Math.ceil(g.ship.hp),
      kills: g.kills,
      intercepted: g.intercepts,
      events: counts,
    })
    return r
  }
  function recover() {
    const { g } = sortie(state, 'salvage')
    assert.equal(g.phase, 'victory')
    assert.equal(g.collected.length, 1)
    if (recovery)
      for (const a of g.humans)
        if (condition(state, a.fleetId)) {
          const live = new Flight(state, 'salvage').humans.find((p) => p.fleetId === a.fleetId)
          assert.deepEqual(healthOf(live), condition(state, a.fleetId))
        }
    const r = doIt('dock')
    maintain()
    return r
  }
  function mine() {
    const { g } = sortie(state, 'extract')
    assert.equal(g.phase, 'victory')
    assert.equal(g.collected.length, 3)
    const r = doIt('extract', g.collected)
    assert.equal(g.cargo, r.amount)
  }
  function fund(amount) {
    if (state.alloy >= amount) return
    const here = state.here
    fly('bennu')
    while (state.alloy < amount) mine()
    fly(here)
  }
  function research(id) {
    const t = techs[id]
    if (has(state, id)) return
    if (state.cores < t.cost[1]) {
      const here = state.here
      fly('earth')
      while (state.cores < t.cost[1]) {
        fight()
        doIt('recover')
        maintain()
      }
      fly(here)
    }
    fund(t.cost[0])
    doIt('research', id)
  }
  function commission(id) {
    fund(hullPlans[id].cost)
    doIt('commission', id)
  }
  if (output) mkdirSync(output, { recursive: true })
  checkpoint('earth')
  fight()
  checkpoint('earth-wreck')
  const firstLoot = recover()
  assert.deepEqual(firstLoot.gain, [24, 3])
  fly('l1')
  doIt('recover')
  fly('luna')
  checkpoint('luna')
  mine()
  doIt('build')
  fly('bennu')
  mine()
  research('ion')
  research('coil')
  fly('mars')
  checkpoint('mars')
  fight()
  recover()
  assert.ok(raid(state, 'luna'))
  checkpoint('raiders')
  doIt('defend', 'luna')
  commission(1)
  assert.equal(state.escort, 0)
  fly('venus')
  fight()
  recover()
  fly('mercury', true)
  mine()
  doIt('build')
  fly('phobos')
  mine()
  research('fab')
  research('screen')
  fly('vesta')
  recover()
  fly('psyche')
  mine()
  fly('ceres')
  checkpoint('ceres')
  fight()
  recover()
  research('fusion')
  fly('jupiter')
  checkpoint('jupiter')
  fight()
  recover()
  research(energy ? 'beam' : 'twin')
  fly('io')
  fight()
  recover()
  fly('europa')
  doIt('recover')
  fly('saturn')
  checkpoint('saturn')
  fight()
  recover()
  research('fold')
  research('sink')
  fly('titan')
  mine()
  fly('uranus')
  checkpoint('uranus')
  fight()
  recover()
  fly('miranda')
  doIt('recover')
  fly('neptune')
  checkpoint('neptune')
  const final = fight()
  assert.ok(done(state) && final.ending)
  assert.equal(state.raiders.length, 0)
  recover()
  checkpoint('won')
  fly('triton')
  mine()
  fly('pluto')
  checkpoint('pluto')
  fight()
  recover()
  assert.equal(state.visited.length, sites.length)
  assert.ok(sites.every((site) => !gate(state, site.id)))
  assert.ok(!sites.some((site) => availableSalvage(state, site.id)))
  research(energy ? 'twin' : 'beam')
  commission(2)
  commission(3)
  doIt('flag', 1)
  doIt('escort', null)
  doIt('escort', 2)
  checkpoint('all-sites')
  return { energy, steps, state, checkpoints }
}
if (fileURLToPath(import.meta.url) === resolve(process.argv[1] || '')) {
  const result = tour({
    energy: process.argv.includes('--energy'),
    recovery: process.argv.includes('--recovery'),
    output: process.env.CHECKPOINTS || null,
  })
  const { energy, steps, state } = result
  console.log(
    JSON.stringify(
      {
        energy,
        steps,
        finished: {
          day: state.day,
          sites: state.visited.length,
          tech: state.tech,
          hulls: state.owned,
          battles: state.battles,
        },
      },
      null,
      2,
    ),
  )
}
