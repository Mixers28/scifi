import test from 'node:test'
import assert from 'node:assert/strict'
import { newCampaign } from '../src/sol/campaign.js'
import { Expedition } from '../src/sol/rings/expedition.js'
import { v, gate, contacts, home, center, arc } from '../src/sol/rings/sector.js'

function until(g, test, controls = {}, ticks = 2400) {
  for (let i = 0; i < ticks && !test(); i++) g.tick(controls)
  assert.ok(test(), `${g.phase} at ${g.p.toArray()} en route to ${g.target.name}`)
}
function launch(g) {
  g.launch()
  until(g, () => g.active)
}
function collect(g, item) {
  g.guideTo(item)
  until(g, () => !g.guide)
  assert.ok(g.ready)
  assert(g.distance > 12, 'Leave space between the fighter and its target')
  assert.equal(g.target, item)
  g.interact()
  assert(g.cargo.has(item.id))
}
function returnToDeck(g) {
  g.recall()
  until(g, () => g.phase === 'bay')
  assert(g.hp === g.spec.hp && g.ammo === g.spec.ammo)
}

test('Every practice fighter can visit all three sites in any order and dock', () => {
  for (const fighter of [0, 1, 2]) {
    for (const route of [
      [0, 1, 2],
      [0, 2, 1],
      [1, 0, 2],
      [1, 2, 0],
      [2, 1, 0],
      [2, 0, 1],
    ]) {
      const g = new Expedition(newCampaign())
      g.select('fighter', fighter)
      launch(g)
      g.scan()
      assert.equal(g.found.size, 3)
      for (const i of route) collect(g, contacts[i])
      assert(g.inside)
      assert.equal(g.target, home)
      assert.equal(g.ammo, g.spec.ammo)
      returnToDeck(g)
      assert.equal(g.stored.size, 3)
      assert.equal(g.receipt.items.length, 3)
      launch(g)
      assert(!g.available.length)
      returnToDeck(g)
      assert.equal(g.receipt.items.length, 0)
      g.reset()
      assert.equal(g.receipt, null)
      assert.equal(g.available.length, 3)
    }
  }
})
test('A pilot can boost the length of the wreck and dock again without any pickups', () => {
  const g = new Expedition(newCampaign())
  launch(g)
  until(g, () => g.p.z < -935, { boost: true, power: 1 })
  assert(g.inside)
  assert(!g.guide)
  assert.equal(g.hp, g.spec.hp)
  assert.equal(g.cargo.size, 0)
  returnToDeck(g)
  assert.equal(g.stored.size, 0)
  assert.equal(g.available.length, 3)
})
test('A launch borrows the selected hull and fighter without writing through to the career', () => {
  const s = newCampaign()
  s.hangar = [{ name: 'Pulse', kit: '110220' }]
  const baseline = structuredClone(s)
  const g = new Expedition(s)
  g.select('carrier', 1)
  assert.equal(g.carrier.name, 'Leviathan-L')
  assert.equal(g.fighter.name, 'Pulse')
  launch(g)
  g.tick({ fire: true })
  assert.equal(g.ammo, g.spec.ammo - 1)
  collect(g, contacts[0])
  returnToDeck(g)
  g.select('fighter', -1)
  launch(g)
  collect(g, contacts[1])
  g.damage(g.spec.hp)
  assert.equal(g.phase, 'lost')
  g.recover()
  assert.deepEqual([...g.stored], ['pod'])
  assert.equal(g.available.length, 2)
  assert.equal(g.cargo.size, 0)
  launch(g)
  collect(g, contacts[1])
  returnToDeck(g)
  assert.deepEqual([...g.stored], ['pod', 'core'])
  assert.deepEqual(s, baseline)
})
test('Guidance yields to the helm. The fighter can coast, boost, stop and call for docking', () => {
  const g = new Expedition(newCampaign())
  launch(g)
  g.guideTo(contacts[0])
  g.tick({ power: 1 })
  assert.equal(g.guide, null)
  for (let i = 0; i < 19; i++) g.tick({ yaw: 1, pitch: 1, boost: true })
  assert(g.yaw > 0.25 && g.pitch > 0.2 && g.charge < 1 && g.speed > 10)
  const velocity = g.velocity.clone()
  for (let i = 0; i < 30; i++) g.tick()
  assert(g.velocity.equals(velocity))
  until(g, () => g.speed === 0, { brake: true }, 150)
  assert.equal(g.speed, 0)
  returnToDeck(g)
})
test('A fighter fits through the wreck, but cannot fly through a bulkhead or collect at speed', () => {
  const g = new Expedition(newCampaign())
  launch(g)
  assert(g.sector.clear(gate, v(0, 0, -940), g.radius))
  assert(g.sector.clear(contacts[1].p, contacts[2].p, g.radius))
  assert(!g.sector.clear(v(0, 0, -425), v(220, 0, -425), g.radius))
  g.p.set(0, 0, -425)
  g.velocity.set(132, 0, 0)
  until(g, () => g.hp < g.spec.hp, {}, 50)
  assert(g.p.x < 35 && g.velocity.x < 0)
  g.p.copy(contacts[0].p)
  g.velocity.set(32, 0, 0)
  g.interact()
  assert(!g.cargo.size)
  assert.equal(g.ready, false)
  g.p.copy(center).add(v(0, arc + 5, 0))
  g.tick({ pitch: 1 })
  assert(g.p.distanceTo(center) < arc && g.velocity.y < 0)
})
test('A boosted interceptor bounces before crossing the face of a thin launch rail', () => {
  const g = new Expedition(newCampaign())
  g.select('fighter', 1)
  launch(g)
  g.p.set(11.1, -1.1, 5)
  g.velocity.set(223, 0, 0)
  g.tick()
  assert(g.p.x < 13.5 - g.radius && g.velocity.x < 0)
  assert(g.hp < g.spec.hp)
})

test('Recall brakes before plotting, and replots after a glancing hit or drifting ice', () => {
  const g = new Expedition(newCampaign())
  for (const [n, time, start, speed] of [
    [2, 206, [404, -296, -944], [-1, 7, -5]],
    [1, 328, [-689, 188, -435], [1, 6, -12]],
    [0, 339, [40.87, 51.31, -533.55], [43.23, -27.25, -35.21]],
    [2, 491, [-60.24, 51.51, -612.1], [19.79, 51.33, -58.07]],
    [2, 1151, [164.77, 8.56, -708.72], [-54.61, 20.03, 63.9]],
  ]) {
    g.fighterIndex = n
    g.reset()
    launch(g)
    g.time = time * 31
    g.p.set(...start)
    g.velocity.set(...speed)
    g.sentries = []
    returnToDeck(g)
    if (time < 330) assert.equal(g.receipt.hp, 0, 'Allow for ice drift on the planned course')
    else assert(g.receipt.hp > 0, 'The approach does not grant invulnerability')
  }
})

test('A railgun lock leads a distant sentry but cannot target through the Caldera', () => {
  const g = new Expedition(newCampaign())
  launch(g)
  g.p.copy(contacts[1].p)
  g.velocity.set(0, 0, 0)
  g.yaw = Math.PI / 2
  const guard = g.aim()
  assert(guard && g.p.distanceTo(guard.p) > 250)
  g.fire()
  until(g, () => !guard.hp, {}, 70)
  assert.equal(g.ammo, g.spec.ammo - 1)
  g.p.set(0, 0, -425)
  const survivor = g.sentries.find((s) => s.hp > 0)
  const d = survivor.p.clone().sub(g.p).normalize()
  g.yaw = Math.atan2(d.x, -d.z)
  g.pitch = Math.asin(d.y)
  assert.equal(g.aim(), null)
})

test('Sentries leave slow pilots alone, retaliate under fire and can be disabled', () => {
  const g = new Expedition(newCampaign())
  launch(g)
  g.p.copy(contacts[2].p)
  g.velocity.set(0, 0, 0)
  for (let i = 0; i < 300; i++) g.tick()
  assert(!g.threat && g.hp === g.spec.hp)
  const guard = g.sentries[0]
  for (let i = 0; i < 230 && guard.hp; i++) {
    const dir = guard.p.clone().sub(g.p).normalize()
    g.yaw = Math.atan2(dir.x, -dir.z)
    g.pitch = Math.asin(dir.y)
    g.tick({ fire: true })
    if (!i) assert(g.threat)
  }
  assert.equal(guard.hp, 0)
  assert(g.ammo < g.spec.ammo)
})
