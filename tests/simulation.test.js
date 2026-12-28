import test from 'node:test'
import assert from 'node:assert/strict'
import { Battle, STEP, types } from '../src/battle.js'
import { play } from '../tools/probe.js'
function isolated(ship = 0) {
  const g = new Battle(ship)
  g.queue = [{ at: 1000, type: 'raider', bearing: 0 }]
  g.drain()
  return g
}
function run(g, seconds) {
  for (let i = 0; i < Math.round(seconds / STEP); i++) g.tick(STEP)
}
test('Initial conditions, absence of input and clean restart', () => {
  const g = new Battle()
  run(g, 35)
  assert.equal(g.hull, 0)
  assert.equal(g.phase, 'defeat')
  const events = g.drain()
  assert.equal(events.filter((e) => e.type === 'defeat').length, 1)
  run(g, 5)
  assert.deepEqual(g.drain(), [])
  assert.equal(g.command(0), false)
  assert.deepEqual(new Battle(), new Battle(0, false, 931))
  assert.equal(new Battle().hull, 1200)
})
test('Manual fire hits the selected scout and cannot double-award its score', () => {
  const g = isolated()
  const e = g.spawn({ type: 'scout', bearing: 0 })
  g.aim = { x: e.x, y: e.y }
  g.firing = true
  run(g, 0.25)
  assert.equal(g.kills, 1)
  assert.equal(g.hits, 3)
  assert.equal(g.score, 100)
  g.damage(e, 100)
  assert.equal(g.score, 100)
  assert.equal(g.ships.length, 0)
  assert.equal(g.drain().filter((f) => f.type === 'kill').length, 1)
})
test('A ray that crosses a ship connects, while off-axis shots pass', () => {
  const g = isolated()
  const e = g.spawn({ type: 'raider', bearing: 0 }, { x: 164, y: 0 })
  g.aim = { x: 562, y: -43 }
  assert.equal(g.target(), e)
  g.aim = { x: 223, y: 160 }
  assert.equal(g.target(), null)
  g.aim = { x: -164, y: 0 }
  assert.equal(g.target(), null)
})
test('Heat locks the gun and resumes after the complete cooling interval', () => {
  const g = isolated()
  g.firing = true
  run(g, 3)
  assert.equal(g.locked, true)
  const shots = g.shots
  run(g, 1)
  assert.equal(g.shots, shots)
  run(g, 1.6)
  assert.equal(g.locked, false)
  assert.ok(g.shots > shots)
})
test('A launch consumes its cooldown, the wing flies out and returns once', () => {
  const g = isolated()
  assert.equal(g.command(0), true)
  assert.equal(g.command(0), false)
  assert.equal(g.bots.length, 3)
  run(g, 0.6)
  for (const b of g.bots) assert.ok(Math.hypot(b.x, b.y) > 80)
  run(g, 7)
  assert.equal(g.bots.length, 0)
  assert.equal(g.command(0), false)
  run(g, 8.5)
  assert.equal(g.command(0), true)
  assert.equal(g.launches, 2)
})
test('Repair refuses a full hull, heals gradually and caps at max hull', () => {
  const g = isolated(1)
  assert.equal(g.command(1), false)
  assert.equal(g.orders[1].cool, 0)
  g.hull -= 315
  assert.equal(g.command(1), true)
  run(g, 1)
  assert.ok(Math.abs(g.hull - (g.maxHull - 205)) < 0.01)
  run(g, 9)
  assert.equal(g.hull, g.maxHull)
  assert.equal(g.bots.length, 0)
})
test('Recon doubles damage and jammer slows movement', () => {
  const a = isolated(),
    b = isolated()
  const sa = a.spawn({ type: 'raider', bearing: 0 }),
    sb = b.spawn({ type: 'raider', bearing: 0 })
  a.command(2)
  a.command(3)
  a.damage(sa, 11)
  b.damage(sb, 11)
  assert.equal(sa.max - sa.hp, 2 * (sb.max - sb.hp))
  const start = sa.x
  run(a, 1)
  run(b, 1)
  assert.ok(start - sa.x < (start - sb.x) * 0.25)
})
test('Jamming during charge suppresses the beam and awards an interrupt', () => {
  const a = isolated(),
    b = isolated()
  for (const g of [a, b]) {
    const e = g.spawn({ type: 'boss', bearing: 0 })
    e.shot = 30
    run(g, 4.5)
    assert.ok(e.charging)
  }
  a.command(2)
  run(a, 3)
  run(b, 3)
  assert.equal(a.hull, a.maxHull)
  assert.equal(a.score, 120)
  assert.equal(b.hull, b.maxHull - 195)
  assert.equal(a.drain().filter((e) => e.type === 'blocked').length, 1)
  assert.equal(b.drain().filter((e) => e.type === 'beam').length, 1)
})
test('Refits pause the simulation, apply once and reset drone timers', () => {
  const g = isolated()
  g.queue = []
  g.command(0)
  g.tick(STEP)
  assert.equal(g.phase, 'refit')
  const time = g.time
  run(g, 4)
  assert.equal(time, g.time)
  assert.equal(g.refit('fast'), false)
  assert.equal(g.refit('armor'), true)
  assert.equal(g.refit('armor'), false)
  assert.equal(g.maxHull, 1600)
  assert.equal(g.orders[0].cool, 0)
  assert.equal(g.bots.length, 0)
  assert.equal(g.wave, 1)
  assert.equal(g.phase, 'active')
})
test('All six upgrades have measurable effects', () => {
  for (const key of ['burst', 'wing', 'cool', 'fast', 'arc']) {
    const g = isolated()
    g.queue = []
    g.tick(STEP)
    if (!g.draft.includes(key)) {
      g.refit('armor')
      g.queue = []
      g.tick(STEP)
    }
    assert.ok(g.refit(key))
    if (key === 'burst') assert.equal(g.gun, g.ship.damage * 1.4)
    if (key === 'wing') {
      g.command(0)
      assert.equal(g.bots.length, 5)
    }
    if (key === 'cool') assert.equal(g.coolant, 0.5)
    if (key === 'fast') assert.equal(g.cycle, 7)
    if (key === 'arc') {
      const e = g.spawn({ type: 'raider', bearing: 1 })
      const other = g.spawn({ type: 'raider', bearing: 2 })
      g.aim = { x: e.x, y: e.y }
      g.firing = true
      g.tick(STEP)
      assert.equal(other.hp, types.raider.hp - 0.7 * g.gun)
    }
  }
})
test('All carriers can win both difficulties with heat management and drone launches', () => {
  for (let ship = 0; ship < 4; ship++)
    for (const hard of [false, true]) {
      const result = play({ ship, hard, mode: 'pilot' })
      assert.equal(result.phase, 'victory', JSON.stringify(result))
      assert.ok(result.kills > 50 && result.hits > 90 && result.launches > 6)
    }
})
test('Auto-aim alone fails on every hull at the baseline size', () => {
  for (let ship = 0; ship < 4; ship++) assert.equal(play({ ship, mode: 'held' }).phase, 'defeat')
})
test('Mobile dimensions support a complete defense', () => {
  for (const size of [
    [390, 844],
    [844, 390],
    [768, 1024],
    [1280, 720],
  ]) {
    const result = play({ size, mode: 'pilot' })
    assert.equal(result.phase, 'victory', JSON.stringify({ size, result }))
  }
})
