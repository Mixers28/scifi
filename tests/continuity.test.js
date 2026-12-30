import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { act, canFastBurn, done, newCampaign, readSave, route, SAVE_KEY } from '../src/sol/campaign.js'
import { Flight, orderReadout, STEP } from '../src/sol/flight.js'
import { openProfile } from '../src/sol/profile.js'
import { packSave, unpackSave, portable } from '../src/sol/portable.js'
import { wounded } from '../src/sol/integrity.js'
import { showcase } from '../src/sol/ships.js'
import { fromPlan, newGrid, plans, trialState } from '../src/sol/yard.js'
import { sortie, tour } from '../tools/sol-tour.js'

const fixture = (path) => readSave(readFileSync('examples/' + path + '.json', 'utf8'))
const storage = () => {
  const records = new Map()
  return {
    getItem: (key) => records.get(key) ?? null,
    setItem: (key, value) => records.set(key, value),
  }
}

test('A stale profile cannot overwrite a same-day edit, even without Web Locks', async () => {
  const host = { localStorage: storage() }
  const first = openProfile(SAVE_KEY, newCampaign, host)
  const second = openProfile(SAVE_KEY, newCampaign, host)
  const workshop = openProfile('ov-sol-workshop-v1', newCampaign, host)
  act(first.state, 'plan', newGrid(first.state))
  await first.save()
  assert.match(second.warning, /Another tab/)
  assert.equal(workshop.warning, '')
  act(second.state, 'plan', { ...newGrid(second.state), name: 'Alternate' })
  await second.save()
  assert.deepEqual(readSave(host.localStorage.getItem(SAVE_KEY)), first.state)
  assert.equal(plans(unpackSave(packSave(second.state)))[0].name, 'Alternate')
  assert.equal(plans(first.state)[0].name, 'Kestrel')
  await workshop.save()
  assert.deepEqual(readSave(host.localStorage.getItem(workshop.key)), workshop.state)
  assert.equal(openProfile(SAVE_KEY, newCampaign, host).warning, '')
})

test('A queued profile write compares revisions inside the lock and writes the captured state', async () => {
  const queue = []
  const host = {
    localStorage: storage(),
    navigator: {
      locks: {
        request: (key, write) => {
          assert.equal(key, SAVE_KEY)
          return new Promise((resolve) => queue.push(() => resolve(write())))
        },
      },
    },
  }
  const a = openProfile(SAVE_KEY, newCampaign, host)
  const b = openProfile(SAVE_KEY, newCampaign, host)
  act(a.state, 'plan', newGrid(a.state))
  const expected = structuredClone(a.state)
  const writes = [a.save(), b.save()]
  act(a.state, 'forget', 0)
  for (const write of queue) write()
  await Promise.all(writes)
  assert.deepEqual(readSave(host.localStorage.getItem(SAVE_KEY)), expected)
  assert.match(b.warning, /Another tab/)
})

test('Page exit flushes the latest transfer once, even if a lock is still pending', async () => {
  let leave, unlock
  const host = {
    localStorage: storage(),
    addEventListener(event, fn) {
      if (event === 'pagehide') leave = fn
    },
    navigator: { locks: { request: () => new Promise((resolve) => (unlock = resolve)) } },
  }
  const profile = openProfile(SAVE_KEY, newCampaign, host)
  act(profile.state, 'win')
  act(profile.state, 'fly', { id: 'luna' })
  const pending = profile.save()
  assert.ok(profile.saving)
  leave()
  assert.equal(profile.saving, false)
  assert.equal(readSave(host.localStorage.getItem(SAVE_KEY)).here, 'luna')
  unlock()
  await pending
})

test('Blocked or full storage leaves an exportable campaign and warns the player', async () => {
  const fail = () => {
    throw Error('Storage blocked')
  }
  for (const localStorage of [{ getItem: fail }, { getItem: () => null, setItem: fail }]) {
    const profile = openProfile(SAVE_KEY, newCampaign, { localStorage })
    act(profile.state, 'win')
    await profile.save()
    assert.match(profile.warning, /Export save/)
    assert.deepEqual(unpackSave(packSave(profile.state)), portable(profile.state))
  }
})

test('A carrier shows available fighters and cannot queue a second launch while they are out', () => {
  const g = new Flight(fixture('wing/before'))
  assert.equal(orderReadout(g, 1).label, '3 ready')
  assert.ok(g.command(1))
  assert.equal(orderReadout(g, 1).label, 'Queued')
  assert.equal(g.command(1), false)
  for (let i = 0; i < 60 && !g.air.units.some((d) => d.airborne); i++) g.tick()
  assert.equal(orderReadout(g, 1).label, 'Away')
  assert.equal(g.command(1), false)
})

test('Breaking radar cancels pending launches and leaves airborne missiles on their last heading', () => {
  const g = new Flight(newCampaign())
  for (let i = 0; i < 600 && !g.missiles.length; i++) g.tick()
  assert.equal(g.missiles.length, 3)
  const [first, ...waiting] = g.missiles
  assert.ok(first.wait <= 0 && waiting.every((m) => m.wait > 0))
  const { angle, pitch, x, from } = first
  g.hit(from, from.sections[3].hp, 3, 0, true)
  assert.ok(from.disabled[3])
  g.level(1)
  for (let i = 0; i < 90; i++) g.tick()
  assert.ok(g.missiles.includes(first) && first.x !== x)
  assert.ok(waiting.every((m) => m.life === 0))
  assert.deepEqual([first.angle, first.pitch], [angle, pitch])
  g.salvo(from, g.ship, 3)
  assert.equal(g.missiles.length, 1)
  // A ship can still be hit by crossing the unguided missile's path.
  Object.assign(first, { x: g.ship.x, y: g.ship.y, z: g.ship.z })
  const hp = g.ship.hp
  g.moveShots(STEP)
  assert.ok(g.ship.hp < hp && !g.missiles.length)
})

test('Power loss changes the countdown, while friendly missiles retain guidance', () => {
  const g = new Flight(newCampaign())
  assert.ok(g.command(0))
  const [first] = g.missiles
  const heading = first.angle
  g.hit(g.ship, g.ship.sections[3].max, 3)
  assert.equal(g.ship.bus, 0.32)
  assert.equal(orderReadout(g, 0).label, '24s')
  for (const i of [4, 1, 2, 3]) g.command(i)
  g.tick()
  assert.notEqual(first.angle, heading)
  assert.equal(g.missiles.length, 4)
  while (g.elapsed < 25 && g.phase === 'active' && g.cds[0]) g.tick()
  assert.ok(Math.abs(g.elapsed - 23.75) < STEP)
  assert.equal(orderReadout(g, 0).label, 'Ready')
  assert.ok(g.command(0))
})

test('Breakwater never shows Ready while the railgun or lance is locked by overheating', () => {
  const s = fixture('07-Shipyard')
  delete s.yard
  const g = new Flight(trialState(s, null, fromPlan(s, null, showcase[1])), 'trial')
  g.part = 5
  assert.ok(g.command(7) && g.command(5))
  const blocked = new Set()
  for (let t = 0; t < 600; t++) {
    g.tick()
    for (const i of [7, 5]) {
      if (!g.hot || g.cds[i] || g.heat > (i === 7 ? 74 : 100 - g.ship.stats.lanceHeat)) continue
      assert.deepEqual(orderReadout(g, i), { label: 'Hot', lost: false, waiting: true })
      assert.equal(g.command(i), false)
      blocked.add(i)
    }
  }
  assert.deepEqual([...blocked], [7, 5])
  assert.equal(orderReadout(g, 7).label, 'Ready')
  assert.ok(g.command(7))
})

test('Commissioning Magpie makes the fast Bennu burn unaffordable without blocking standard travel', () => {
  const s = fixture('breach/Magpie')
  assert.ok(canFastBurn(s, route(s, 'bennu')))
  assert.ok(act(s, 'outfit', { id: null, fit: fromPlan(s, null, plans(s)[0]) }))
  assert.equal(s.alloy, 2)
  assert.ok(!canFastBurn(s, route(s, 'bennu')))
  const before = structuredClone(s)
  assert.equal(act(s, 'fly', { id: 'bennu', fast: true }), null)
  assert.deepEqual(s, before)
  assert.ok(act(s, 'fly', { id: 'bennu' }))
  assert.equal(s.here, 'bennu')
})

test('The campaign continues after Pluto through repeated patrol, salvage and travel cycles', () => {
  const { state } = tour({ recovery: true })
  const start = state.patrols
  for (const site of ['earth', 'mars', 'earth']) {
    assert.ok(act(state, 'fly', { id: site }))
    const { g } = sortie(state)
    assert.equal(g.phase, 'victory')
    const win = act(state, 'battle', g)
    assert.equal(win.battle.type, 'patrol')
    assert.equal(win.ending, false)
    assert.ok(act(state, 'recover'))
    assert.equal(act(state, 'recover'), null)
    for (const id of wounded(state)) assert.ok(act(state, 'service', { id, mode: 'dock' }))
    assert.ok(done(state))
    assert.deepEqual(readSave(JSON.stringify(state)), state)
    assert.deepEqual(unpackSave(packSave(state)), portable(state))
  }
  assert.equal(state.patrols, start + 3)
})

test('The recovery drill never writes into the campaign or workshop', async () => {
  const host = { localStorage: storage(), sessionStorage: storage() }
  const drill = openProfile('ov-sol-drill-v1', newCampaign, host, true)
  await drill.save()
  assert.equal(host.localStorage.getItem(drill.key), null)
  assert.deepEqual(readSave(host.sessionStorage.getItem(drill.key)), drill.state)
})
