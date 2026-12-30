import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  Flight,
  STEP,
  altitudeStep,
  ceiling,
  dist,
  speed,
  lead,
  unit,
  rayHit,
  towards,
} from '../src/sol/flight.js'
import { sites, byId, techs, research, campaign } from '../src/sol/atlas.js'
import {
  newCampaign,
  readSave,
  gate,
  act,
  route,
  weekly,
  hostile,
  raid,
  availableSalvage,
  blocked,
  done,
  objective,
} from '../src/sol/campaign.js'
import { orbitRadius, localOrbits, position, size, arc } from '../src/sol/ephemeris.js'
import { packSave, unpackSave, portable } from '../src/sol/portable.js'
import { sortie, tour } from '../tools/sol-tour.js'
const approx = (a, b, tol = 1e-5) => assert.ok(Math.abs(a - b) < tol, a + ' ≠ ' + b)
const run = (g, n) => {
  for (let i = 0; i < n; i++) g.tick()
}
function emptyRoom() {
  const g = new Flight(newCampaign(), 'free')
  g.rocks = []
  g.ship.x = g.ship.y = 0
  return g
}
const later = (map, tech = []) => ({ ...newCampaign(), here: map, tech })
test('Earth is isolated at launch and the initial loadout uses human equipment', () => {
  const s = newCampaign(),
    g = new Flight(s)
  assert.deepEqual(
    sites.filter((n) => !gate(s, n.id)).map((n) => n.id),
    ['earth'],
  )
  for (const n of sites.slice(0, 4)) assert.equal(act(s, 'fly', { id: n.id }), null)
  assert.equal(act(s, 'build'), null)
  assert.equal(act(s, 'research', 'beam'), null)
  assert.equal(act(s, 'commission', 1), null)
  assert.equal(act(s, 'dock'), null)
  for (const i of [5, 7, 2]) assert.equal(g.command(i), false)
  for (const i of [0, 1, 3, 4, 6]) assert.equal(g.command(i), true)
  assert.ok(g.cds[6] > 0 && !g.command(6))
  assert.equal(g.ship.maxShield, 0)
})
test('A thrust followed by a coast preserves momentum until a flip and retro burn', () => {
  const g = emptyRoom()
  g.steering.x = 1
  run(g, 47)
  const vx = g.ship.vx,
    x = g.ship.x
  assert.ok(vx > 80)
  g.steering.x = 0
  run(g, 60)
  approx(g.ship.x, x + vx)
  approx(g.ship.vx, vx)
  g.brake()
  g.tick()
  assert.ok(g.flip)
  run(g, 165)
  approx(speed(g.ship), 0)
  assert.equal(g.dest, null)
  assert.ok(Math.cos(g.ship.angle) < -0.7)
})
test('Main drive, boost, vertical trim and cargo mass produce different maneuvers', () => {
  const a = emptyRoom(),
    b = emptyRoom(),
    c = emptyRoom()
  b.steering.boost = true
  c.mass = 1.7
  for (const g of [a, b, c]) {
    g.steering.x = 1
    g.level(1)
    run(g, 31)
  }
  assert.ok(b.boost < 100)
  assert.ok(b.ship.vx > a.ship.vx && c.ship.vx < a.ship.vx)
  assert.ok(b.ship.z > a.ship.z && a.ship.z > c.ship.z)
  a.steering.x = 0
  run(a, 200)
  approx(a.ship.z, altitudeStep, 0.1)
  for (let i = 0; i < 5; i++) a.level(1)
  assert.equal(a.altitude, ceiling)
  run(a, 230)
  approx(a.ship.z, ceiling, 0.1)
  a.level(0)
  run(a, 250)
  approx(a.ship.z, 0, 0.1)
})
test('A 3D intercept accounts for altitude and inherits the firing ship velocity', () => {
  const a = { x: 1, y: 3, z: -18, vx: 42, vy: 16, vz: 6 }
  const b = { x: 325, y: 65, z: 108, vx: -7, vy: 26, vz: 31 }
  const direction = lead(a, b, 500)
  approx(Math.hypot(direction.x, direction.y, direction.z), 1)
  const t = (b.x - a.x) / (direction.x * 500 + a.vx - b.vx)
  for (const k of ['x', 'y', 'z'])
    approx(a[k] + (a['v' + k] + direction[k] * 500) * t, b[k] + b['v' + k] * t)
  const rock = { x: 100, y: 0, z: 100, r: 40 },
    origin = { x: 0, y: 0, z: 0 }
  assert.equal(rayHit(origin, unit(1, 0, 0), rock), Infinity)
  approx(rayHit(origin, towards(origin, rock), rock), Math.sqrt(20000) - 40)
  assert.equal(rayHit(rock, unit(1, 0, 0), rock), 0)
})
test('Altitude lets ships overfly obstacles, avoid collisions and evade a locked beam', () => {
  const dodge = emptyRoom()
  const r = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 45 }
  dodge.rocks = [r]
  dodge.ship.x = -125
  dodge.ship.vx = 100
  dodge.ship.z = dodge.altitude = 120
  run(dodge, 120)
  approx(dodge.ship.x, 75)
  const ram = emptyRoom()
  ram.rocks = [r]
  ram.ship.x = -125
  ram.ship.vx = 100
  run(ram, 120)
  assert.ok(ram.ship.x < -80 && ram.ship.vx <= 0)
  const g = new Flight(later('ceres')),
    e = g.enemies[0],
    a = g.ship
  g.rocks = []
  const u = towards(e, a)
  a.z = 100
  g.ray(e, u, 250, false)
  assert.equal(a.hp, a.max)
  g.ray(e, towards(e, a), 250, false)
  assert.equal(a.hp, a.max - 250)
})
test('Flak destroys a salvo within the cloud but leaves distant missiles alone', () => {
  const g = new Flight(newCampaign()),
    a = g.ship
  g.flakCurtain()
  assert.equal(g.flak.length, 9)
  const p = g.flak[4]
  for (const z of [0, 183])
    g.missiles.push({ x: a.x + p.vx * p.fuse, y: a.y + p.vy * p.fuse, z, human: false, wait: 0, life: 8 })
  for (let i = 0; i < 54; i++) g.kinetics(STEP)
  assert.equal(g.missiles[0].life, 0)
  assert.ok(g.missiles[1].life > 0 && g.intercepts === 1)
})
test('Railgun has a charge period, piercing kinetic rounds, heat limits and recoil', () => {
  const g = new Flight(later('earth', ['coil', 'twin', 'sink']))
  g.heat = 85
  assert.equal(g.command(7), false)
  g.heat = 0
  assert.equal(g.command(7), true)
  for (let i = 0; i < 40; i++) g.kinetics(STEP)
  assert.equal(g.rounds.length, 0)
  for (let i = 0; i < 39; i++) g.kinetics(STEP)
  assert.equal(g.rounds.length, 2)
  assert.ok(g.rounds.every((p) => p.rail && p.vx > 0))
  assert.ok(g.ship.vx < 0)
  assert.equal(g.cds[7], 4)
  const [a, b] = g.enemies
  b.x = a.x + 95
  b.y = a.y
  b.z = a.z
  g.rocks = []
  for (let i = 0; i < 72; i++) g.moveShots(STEP)
  assert.ok(a.hp === 0 && b.hp < b.max)
})
test('Gunfire and lance are stopped by the first foreground asteroid', () => {
  const g = new Flight(later('earth', ['beam']))
  const a = g.ship,
    b = g.enemies[0]
  g.rocks = [{ x: 0, y: 0, z: 0, r: 52 }]
  b.vy = b.vx = 0
  g.fire(a, b, true)
  assert.ok(g.command(5))
  for (let i = 0; i < 140; i++) g.moveShots(STEP)
  assert.equal(b.hp, b.max)
  g.rocks[0].z = 142
  g.fire(a, b, true)
  for (let i = 0; i < 140; i++) g.moveShots(STEP)
  assert.ok(b.hp < b.max)
})
test('A damaged launcher, shield recovery, boarding and extra salvage change outcomes', () => {
  const s = newCampaign()
  const g = new Flight({ ...s, tech: ['screen'] })
  const e = g.enemies[0],
    a = g.ship
  g.hit(a, 130)
  assert.ok(a.shield < a.maxShield && a.hp === a.max)
  for (let i = 0; i < 300; i++) g.turrets(STEP)
  assert.ok(a.shield > a.maxShield - 130)
  g.hit(e, e.max * 0.23, 1)
  assert.ok(e.disabled[1] && !e.captured)
  g.hit(e, e.max * 0.23, 2)
  assert.ok(e.captured && !g.alive.includes(e))
  act(s, 'win', { boarded: g.boarded })
  assert.equal(s.wreck.earth[1], byId.earth.reward[1] + 1)
  assert.equal(act(s, 'win'), null)
  assert.ok(act(s, 'dock'))
  assert.equal(act(s, 'dock'), null)
})
test('Ignoring the first attack loses the carrier and a retry is clean', () => {
  const s = newCampaign()
  const { g } = sortie(s, 'fight', null)
  assert.equal(g.phase, 'defeat')
  const { g: fresh } = sortie(s)
  assert.equal(fresh.phase, 'victory')
  assert.deepEqual(s, newCampaign())
})
test('All mining targets and the derelict are reachable from the launch position', () => {
  for (const mirrored of [0, 1])
    for (let i = 0; i < 7; i++) {
      const s = later('bennu')
      s.mined.bennu = mirrored
      const g = new Flight(s, 'extract')
      g.approach(g.jobs[i])
      for (let j = 0; j < 2400 && !g.collected.length; j++) g.tick()
      assert.ok(g.collected.length && g.jobs[i].taken, 'deposit ' + i + ' mirror ' + mirrored)
      assert.ok(g.mass > 1)
    }
  const g = new Flight(newCampaign(), 'salvage')
  g.level(-1)
  run(g, 130)
  g.approach()
  run(g, 1250)
  assert.equal(g.phase, 'victory')
  assert.equal(g.collected.length, 1)
})

test('Following the next order can always fund progression using basic drone returns', () => {
  const s = newCampaign()
  for (let i = 0; i < 60 && !done(s); i++) {
    const o = objective(s)
    const result =
      o.id !== s.here
        ? act(s, 'fly', { id: o.id })
        : o.kind === 'research'
          ? act(s, 'research', o.project)
          : o.kind === 'mine'
            ? act(s, 'extract', [0, 0, 0])
            : o.kind === 'recover'
              ? act(s, 'recover')
              : act(s, 'win')
    assert.ok(result, o.task)
    assert.deepEqual(readSave(JSON.stringify(s)), s)
  }
  assert.ok(done(s))
  assert.ok(campaign.every((id) => s.cleared.includes(id)))
})
test('Transfers use separation, drive capability and burn cost with no unlocked dead-end', () => {
  const s = newCampaign()
  act(s, 'win')
  act(s, 'recover')
  assert.equal(route(s, 'earth').au, 0)
  approx(route(s, 'luna').au, 0.00257)
  const course = route(s, 'bennu')
  assert.ok(course.quick < course.days && course.cost > 0)
  const original = s.alloy
  s.alloy = 0
  assert.equal(act(s, 'fly', { id: 'bennu', fast: true }), null)
  const r = act(s, 'fly', { id: 'bennu' })
  assert.equal(r.days, course.days)
  s.alloy += original
  const fuel = s.alloy,
    back = route(s, 'earth')
  const t = act(s, 'fly', { id: 'earth', fast: true })
  assert.equal(t.days, back.quick)
  assert.equal(s.alloy, fuel + t.extra - back.cost)
  assert.equal(act(s, 'fly', { id: 'missing' }), null)
  for (const a of sites)
    for (const b of sites)
      if (a !== b) {
        const path = route({ ...s, here: a.id }, b.id)
        assert.ok(path.au > 0 && path.days > 0 && path.quick > 0, a.id + ' to ' + b.id)
      }
})
test('Portable codes keep recent logs and reject damaged or unknown saves', () => {
  const s = newCampaign()
  s.log.push(...Array(28).fill({ day: 0, text: '航海 · Δv 🚀' }))
  assert.deepEqual(unpackSave(packSave(s)), portable(s))
  assert.equal(unpackSave(packSave(s)).log.length, 15)
  for (const bad of ['OV1.?', 'A', 'OV1.' + 'a'.repeat(65535), 'bad map', '{}', null]) {
    assert.equal(unpackSave(bad), null)
    assert.equal(readSave(bad), null)
  }
  for (const change of [
    { here: 'venus' },
    { here: '__proto__' },
    { alloy: -1 },
    { tech: ['beam'] },
    { escort: 0 },
    { bases: ['mars'] },
    { wreck: { earth: [1.2, 2] } },
    { visited: [] },
    { day: Infinity },
  ]) {
    assert.equal(readSave(JSON.stringify({ ...s, ...change })), null)
  }
})
let earned
test('Full kinetic-only tour earns every destination, technology and hull without a beam', () => {
  earned = tour()
  const { state, steps, checkpoints } = earned
  assert.equal(state.visited.length, 21)
  assert.equal(state.tech.length, research.length)
  assert.equal(state.owned.length, 4)
  assert.ok(done(state))
  const victories = steps.filter((s) => s.type === 'win')
  assert.ok(victories.every((v) => !v.events.lance && v.hull > 0))
  assert.ok(victories.some((v) => v.events.blocked > 0) && victories.some((v) => v.events.rail > 5))
  assert.ok(!checkpoints.won.tech.includes('beam'))
  assert.equal(state.battles, 10)
})
test('An alternative campaign clears the main and optional bosses with the particle lance', () => {
  const { steps, checkpoints } = tour({ energy: true })
  const v = steps.filter((s) => s.type === 'win')
  assert.ok(v.some((s) => s.events.lance > 0))
  assert.ok(!checkpoints.won.tech.includes('twin'))
  assert.equal(v.at(-1).site, 'pluto')
})
test('Raids can be intercepted in flight or allowed to blockade and recaptured', () => {
  const { checkpoints } = earned || tour()
  for (const late of [false, true]) {
    const s = structuredClone(checkpoints.raiders)
    const home = raid(s, 'luna'),
      original = weekly(s)
    if (late) {
      while (s.day < home.eta) act(s, 'fly', { id: s.here === 'earth' ? 'mars' : 'earth' })
      assert.ok(blocked(s, 'luna') && hostile(s, 'luna'))
      assert.ok(weekly(s) < original)
      assert.equal(act(s, 'defend', 'luna'), null)
    }
    act(s, 'fly', { id: 'luna' })
    if (late) assert.equal(act(s, 'extract', [0, 0, 0]), null)
    const { g } = sortie(s)
    assert.equal(g.phase, 'victory')
    const result = act(s, 'win')
    assert.equal(result.battle.type, 'raid')
    assert.equal(raid(s, 'luna'), undefined)
    assert.equal(weekly(s), original)
  }
})
test('Outposts, projects, and hulls cannot be purchased twice', () => {
  const { checkpoints } = earned || tour()
  const s = structuredClone(checkpoints['all-sites'])
  for (const t of Object.keys(techs)) assert.equal(act(s, 'research', t), null)
  for (let i = 0; i < 4; i++) assert.equal(act(s, 'commission', i), null)
  act(s, 'fly', { id: 'luna' })
  assert.equal(act(s, 'build'), null)
  assert.ok(act(s, 'escort', null))
  assert.equal(act(s, 'escort', s.hull), null)
})

test('Transfer trims oversized logs, discards unrecognized nested properties and fits the Page host', () => {
  const s = newCampaign()
  const entry = { day: 0, text: '行'.repeat(499), notes: 'x'.repeat(7200) }
  const raw = JSON.stringify({ ...s, log: Array(20).fill(entry) })
  const clean = readSave(raw)
  assert.equal(clean.log.length, 20)
  assert.equal(clean.log[0].notes, undefined)
  const result = unpackSave(packSave(clean))
  assert.ok(result.log.length > 0 && result.log.length < 15)
  assert.ok(Buffer.byteLength(JSON.stringify(result)) <= 14336)
  assert.equal(result.log[0].text, entry.text)
})

test('The orbit view has every destination, follows its solar period and keeps moon distances fixed', () => {
  for (const n of sites) {
    const { id } = n
    assert.ok(size[id] > 0)
    for (const day of [0, 301.73, 41551.138, 356000]) {
      const first = position(id, day)
      const parent = localOrbits[id] ? position(n.group, day) : { x: 0, y: 0, z: 0 }
      approx(
        Math.hypot(first.x - parent.x, first.y - parent.y, first.z - parent.z),
        localOrbits[id]?.[0] ?? orbitRadius[id],
      )
      if (!localOrbits[id]) {
        const end = position(id, day + 365.256 * n.au ** 1.5)
        approx(end.x, first.x)
        approx(end.y, first.y)
        approx(end.z, first.z)
      }
    }
  }
})
test('Earth–Moon L1 follows the Moon and Triton has a retrograde orbit', () => {
  function satellite(id, day) {
    const p = position(id, day),
      planet = position(byId[id].group, day)
    return { x: p.x - planet.x, z: p.z - planet.z }
  }
  for (const day of [0, 42, 322.5, 14533.72]) {
    const a = satellite('luna', day),
      b = satellite('l1', day)
    approx(a.x * b.z - a.z * b.x, 0)
    assert.ok(a.x * b.x + a.z * b.z > 0 && Math.hypot(a.x, a.z) > Math.hypot(b.x, b.z))
    for (const id of ['luna', 'europa', 'triton']) {
      const v = satellite(id, day),
        w = satellite(id, day + 0.2)
      assert.equal(Math.sign(v.x * w.z - v.z * w.x), id === 'triton' ? -1 : 1)
    }
  }
})
test('Every 3D transfer meets its moving destination on the planned day, including fast burns', () => {
  for (const from of sites)
    for (const to of sites) {
      const s = { ...newCampaign(), here: from.id, day: 517 }
      const r = route(s, to.id)
      for (const time of [r.days, r.quick]) {
        const last = s.day + time
        const curve = arc(from.id, to.id, s.day, last)
        assert.deepEqual(curve(0), position(from.id, s.day))
        assert.deepEqual(curve(1), position(to.id, last))
        const p = curve(0.57)
        assert.ok(Number.isFinite(p.x + p.y + p.z) && p.y >= curve(0).y * 0.43 + curve(1).y * 0.57 - 1e-8)
      }
    }
})
