import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { newCampaign, readSave } from '../src/sol/campaign.js'
import { Flight, STEP, speed, dist, bounds } from '../src/sol/flight.js'
import { EdgeMarkers } from '../src/sol/edgeMarkers.js'
import { DriftRun } from '../src/sol/drift.js'
import { guidance, relativeSpeed, stopPrediction } from '../src/sol/helm.js'
import {
  mass,
  contact,
  collide,
  contactPoints,
  clearance,
  hazard,
  extent,
  skim,
} from '../src/sol/contact.js'
import { trialState } from '../src/sol/yard.js'
import { designs, showcase, deckPlans } from '../src/sol/ships.js'
import { jets } from '../src/sol/inertialView.js'
import { location } from '../src/sol/damage.js'
import { dispatch, ejectPilot, rescueTick } from '../src/sol/lifeboat.js'

const near = (n, want, tol = 1e-7) => assert.ok(Math.abs(n - want) <= tol, n + ' vs ' + want)
const axes = ['x', 'y', 'z']
const at = (x, y, z, r = 20) => ({ x, y, z, r, vx: 0, vy: 0, vz: 0 })
const steer = (g, input, ticks = 1) => {
  g.steering = input
  for (let i = 0; i < ticks; i++) g.tick()
}
const open = (design) => {
  const s = design ? trialState(newCampaign(), null, design) : newCampaign()
  const g = new Flight(s, 'free')
  g.direct = true
  g.cut()
  g.rocks = []
  g.ship.x = 0
  return g
}

test('Coast, yaw and pitch are independent. Opposed attitude jets consume no main boost.', () => {
  const g = open(),
    a = g.ship
  steer(g, { throttle: 1 }, 30)
  const v = a.vx
  near(v, 66)
  steer(g, { spin: 1, pitch: 1, boost: true })
  assert(a.omega > 0 && a.omega < 0.2 && a.pitchRate > 0)
  assert.equal(g.boost, 100)
  const plume = jets(a, g.elapsed)
  assert.equal(plume.length, 4)
  for (const k of axes)
    near(
      plume.reduce((v, j) => v + j.dir[k] * j.strength, 0),
      0,
    )
  steer(g, { spin: 1, pitch: 1 }, 17)
  const x = a.x,
    angle = a.angle
  steer(g, {}, 60)
  assert(a.angle > angle, 'counter-thrust takes time')
  near(a.omega, 0)
  near(a.pitchRate, 0)
  near(a.x, x + v)
  for (const n of [a.vy, a.vz, a.y, a.z, a.main]) near(n, 0)
  assert.deepEqual(jets(a, g.elapsed), [])
  const pitch = a.pitch
  steer(g, { throttle: 1 })
  near(a.vz, g.boostRate * Math.sin(pitch) * STEP)
  near(a.vy, g.boostRate * Math.sin(a.angle) * Math.cos(pitch) * STEP)
})
test('Direct reverse and lateral jets have limited authority. They neither flip the ship nor spend boost.', () => {
  const g = open(),
    a = g.ship
  steer(g, { throttle: -1, slide: 1, boost: true }, 30)
  assert(a.vx < 0 && -a.vx < a.vy && a.vy < (0.25 * g.boostRate) / 2)
  near(a.angle, 0)
  near(g.boost, 100)
  assert(jets(a, g.elapsed).length >= 4)
})
test('A manual burn has no speed cap. Cut releases altitude hold and preserves all velocity components.', () => {
  const g = open()
  g.ship.x = -450
  g.level(1)
  steer(g, { throttle: 1 }, 120)
  assert(g.ship.vx > 220)
  g.level(1)
  steer(g, {}, 15)
  assert(g.ship.vz > 20)
  g.cut()
  const start = { ...g.ship }
  steer(g, {}, 30)
  for (const k of axes) {
    near(g.ship['v' + k], start['v' + k])
    near(g.ship[k], start[k] + start['v' + k] * 0.5)
  }
  assert(!g.altHold)
})
test('The flight computer waits through the flip, then stops at its prediction even with vertical slip, spin and a partial tank.', () => {
  for (const [vx, vy, vz, pitch, charge] of [
    [99, 0, 0, 0, 0],
    [36, -13, 26, 0.39, 19],
    [0, 0, 60, 0.4, 3],
    [-37, 18, -15, -0.28, 100],
    [2, -1, 17, 0, 0],
  ]) {
    const g = open(),
      a = g.ship
    Object.assign(a, { vx, vy, vz, pitch, omega: 0.4, pitchRate: -0.12 })
    g.boost = charge
    g.steering = { boost: charge > 0 }
    const before = { ...a }
    const predicted = stopPrediction(g)
    assert.deepEqual(a, before)
    assert(predicted.complete && predicted.seconds > 0)
    g.brake()
    let steps = 0,
      delay = 0
    while (speed(a) > 0.0001 && steps < 1200) {
      const v = speed(a)
      g.tick()
      if (g.flip) {
        near(speed(a), v)
        near(a.main, 0)
        delay += STEP
      }
      assert(speed(a) < v + 1e-7)
      steps++
    }
    near(speed(a), 0)
    near(steps * STEP, predicted.seconds)
    near(delay, predicted.delay)
    near(dist(predicted, a), 0)
    near(predicted.distance, dist(before, a))
    assert.equal(g.dest, null)
  }
})
test('A loaded hull accelerates and turns more slowly. Its braking run is longer at equal speed.', () => {
  const g = open(),
    h = open()
  h.mass = 1.85
  for (const f of [g, h]) steer(f, { throttle: 1, spin: 1 }, 12)
  assert(speed(g.ship) > speed(h.ship) && g.ship.angle > h.ship.angle)
  for (const f of [g, h]) Object.assign(f.ship, { vx: 86, vy: 0, angle: 0, omega: 0 })
  assert(stopPrediction(h).distance > stopPrediction(g).distance)
})
test('The sector edge starts a return burn without removing momentum or silently clipping position.', () => {
  const g = open(),
    a = g.ship
  Object.assign(a, { x: bounds.w / 2 - 1, vx: 121 })
  steer(g, {}, 1)
  assert(g.outside)
  near(a.vx, 121)
  let furthest = a.x
  for (let i = 0; i < 1800; i++) {
    const b = { ...a }
    g.tick()
    if (!i) assert(g.dest.safe)
    assert(relativeSpeed(a, b) <= g.boostRate * STEP * 1.18)
    near(a.x - b.x, a.vx * STEP)
    furthest = Math.max(furthest, a.x)
    if (!g.outside && !g.dest) break
  }
  assert(furthest > bounds.w / 2 + 80 && !g.outside && !g.dest && speed(a) < 0.1)
})
test('Closing speed and mass set the impulse. Momentum is conserved and tangential motion survives.', () => {
  const a = { ...at(-40, 0, 0, 21), vx: 86, vy: -25, vz: 17 }
  const b = { ...at(0, 0, 0, 20), vx: 11, vy: 10 }
  const momentum = (k) => mass(a) * a[k] + mass(b) * b[k]
  const before = momentum('vx')
  const hit = contact(a, b, 0)
  near(hit.normal, 75)
  near(momentum('vx'), before, 1e-6)
  near(a.vx - b.vx, -75 * 0.16)
  near(a.vy, -25)
  near(a.vz, 17)
  assert(b.vx > 11 && a.vx < 86)
  assert(!contact(a, b, 0))
})
test('The bow and panels have distinct extents. Altitude, attitude and a moving obstacle change the warning.', () => {
  const g = open(),
    a = g.ship
  a.inertial = true
  a.vx = 100
  const b = { ...at(200, 0, 0, 20), vx: -10 }
  g.rocks = [b]
  const nose = hazard(g)
  near(nose.seconds, (200 - 66.5 - 20) / 110)
  near(nose.x, 200 - 20 - 10 * nose.seconds)
  near(nose.closing, 110)
  a.angle = Math.PI / 2
  const abeam = hazard(g)
  assert(abeam && abeam.seconds > nose.seconds + 0.2)
  b.z = 90
  assert.equal(hazard(g), undefined)
  b.z = 0
  b.vx = 100
  assert.equal(hazard(g), undefined)
  b.vx = -10
  a.angle = 0
  let i = 0
  while (!g.impacts && i++ < 180) g.tick()
  near(g.elapsed, nose.seconds, STEP)
  assert(g.bump.speed > 100 && b.vx > -10)
})
test('A very fast crossing resolves on the entry face even when it ends inside the opposite half.', () => {
  for (const x of [2, 36]) {
    const a = { ...at(x, 0, 0, 2), vx: 4800 },
      b = at(0, 0, 0, 13)
    const hit = contact(a, b, 0, STEP)
    assert(hit && a.x < b.x && a.vx < b.vx)
    near(hit.normal, 4800)
    near(dist(a, b), 15.018)
  }
})
test('Off-axis collisions turn and pitch a ship. Gentle contact, glancing motion and closing speed give different damage.', () => {
  const run = (vx, vy) => {
    const g = new Flight(newCampaign()),
      a = g.ship
    Object.assign(a, { x: 0, y: 0, inertial: true, vx, vy })
    const b = at(126, 0, 0, 60)
    collide(g, a, b, STEP)
    return { g, a, b }
  }
  const soft = run(23, 192)
  near(soft.a.hp, soft.a.max)
  near(soft.a.vy, 192)
  const hard = run(244, 0)
  assert(hard.a.hp < hard.a.max)
  assert(hard.g.impacts === 1 && hard.g.bump.part === hard.a.sections[1].label)
  assert(hard.a.sections[1].hp < hard.a.sections[1].max)
  const g = open(),
    a = g.ship
  a.inertial = true
  Object.assign(a, { vx: 140 })
  // A near miss along the tapered bow. Two units closer is a glancing hit.
  assert(!contact(a, at(84, 12, 8, 21), 0))
  const h = contact(a, at(82, 12, 8, 21), 0)
  assert(h && Math.abs(a.omega) > 0.1 && Math.abs(a.pitchRate) > 0.1)
})
test('Both banks of tilted carrier arrays can strike an obstacle above or below the keel.', () => {
  for (const hull of [1, 2]) {
    const g = new Flight({ ...newCampaign(), hull, owned: [hull] }, 'free')
    const a = g.ship
    a.inertial = true
    const panels = contactPoints(a, 0).filter((p) => p.q?.i === 3)
    assert(panels.some((p) => p.x < -19) && panels.some((p) => p.x > 20))
    assert(panels.every((p) => p.y * p.z > 0))
    const top = panels.reduce((p, q) => (p.z > q.z ? p : q))
    const tip = at(a.x + top.x, a.y + top.y, a.z + top.z + top.r, 0.5)
    assert(top.z > 12)
    near(clearance(a, tip, 0), 0)
    const mirror = at(tip.x, tip.y, 2 * a.z - tip.z, tip.r)
    assert(clearance(a, mirror, 0) > 5)
    g.combat = true
    g.hit(a, top.q.max * 2, top.q.i, 0, false, tip, top.q)
    assert(top.q.lost)
    assert(contactPoints(a, 0).every((p) => p.q?.i !== 3))
    assert(clearance(a, tip, 0) > 5)
  }
})
test('Refitting the same power mount changes its reach and its orientation.', () => {
  const a = open().ship
  a.inertial = true
  const power = a.sections.find((q) => q.i === 3)
  const fitted = (kind) => {
    power.k = kind
    a.revision = (a.revision || 0) + 1
    return contactPoints(a, 0).filter((p) => p.q === power)
  }
  const reach = (list) => Math.max(...list.map((p) => Math.hypot(p.z, p.y) + p.r))
  const solar = fitted('solar'),
    slim = fitted('slim'),
    twin = fitted('double'),
    core = fitted('core')
  assert(reach(solar) > reach(slim) && reach(slim) > reach(core) && reach(core) > 10)
  assert(slim.some((p) => p.z > 2))
  for (const bank of [-1, 1]) {
    const tips = twin.filter((p) => p.y * bank > 25)
    assert(tips.some((p) => p.z > 10) && tips.some((p) => p.z < -10))
  }
})
test('Modular collision centres follow real transformed sections. A detached appendage no longer blocks flight.', () => {
  const g = open(showcase[0]),
    a = g.ship
  Object.assign(a, { pitch: 0.41, angle: 0.82, inertial: true })
  const points = contactPoints(a, 0)
  assert.equal(points.length, a.sections.length)
  for (const p of points) {
    const v = location(a, p.q, 0)
    for (const k of axes) near(p[k], v[k] - a[k])
  }
  const tip = points.sort((p, q) => Math.hypot(q.x, q.y, q.z) + q.r - Math.hypot(p.x, p.y, p.z) - p.r)[0]
  const r = extent(a),
    n = Math.hypot(tip.x, tip.y, tip.z)
  const b = at(...axes.map((k) => a[k] + (tip[k] * r) / n), 1)
  near(clearance(a, b, 0), 0)
  assert(tip.q.i > 0)
  g.combat = true
  g.hit(a, tip.q.max * 2, tip.q.i, 0, false, b, tip.q)
  assert(tip.q.lost)
  assert(contactPoints(a, 0).every((p) => p.q !== tip.q))
  assert(clearance(a, b, 0) > 1)
})
test('A collision with an approaching loose rock preserves a small craft’s sideways velocity.', () => {
  const a = { ...at(-29, 0, 0, 3), vx: 21, vy: 15 }
  const b = { ...at(0, 0, 0, 27), vx: -3 }
  skim(a, [b], a.r)
  near(a.x, -30)
  near(a.vy, 15)
  assert(a.vx < -3)
})
test('A rescue drone can round a rock dead ahead, attach and tow a survivor back to a moving launch port.', () => {
  const g = new Flight(newCampaign()),
    a = g.ship
  g.air = { pods: [] }
  Object.assign(a, { x: -200, vy: 4 })
  const rock = at(0, 0, 0, 66)
  g.rocks = [rock]
  ejectPilot(g, { ...a, d: 10, x: 200, pilot: { id: 0 } })
  const p = g.air.pods[0]
  Object.assign(p, { vy: 0, vz: 0, age: 2 })
  assert.equal(dispatch(g), 1)
  const d = p.drone
  Object.assign(d, { x: -145, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 1 })
  for (let i = 0; i < 600 && p.phase !== 'aboard'; i++) {
    g.elapsed += STEP
    a.y += a.vy * STEP
    rescueTick(g, STEP)
    assert(dist(d, rock) > rock.r + 1.9)
  }
  assert.equal(p.phase, 'aboard')
  assert(g.drain().some((e) => e.type === 'rescued'))
})
test('A moving wreck requires a velocity match. Being at rest in range is insufficient.', () => {
  const g = new DriftRun(newCampaign()),
    b = g.job
  g.stage = 3
  g.started = 0.01
  Object.assign(g.ship, { x: b.x - 112, y: b.y, z: b.z })
  b.vy = 8
  assert.equal(g.status, 'Brake')
  g.work(0.25)
  near(b.progress, 0)
  g.ship.vy = b.vy
  assert.equal(g.status, 'Docking')
  g.work(0.25)
  assert(b.progress > 0)
  g.ship.vy = 0
  g.work(0.25)
  near(b.progress, 0)
})
test('Flight school uses a pristine copy of the active hull without writing campaign or pilot changes.', () => {
  const state = readSave(readFileSync(new URL('../examples/recovery/adrift.json', import.meta.url), 'utf8'))
  const snapshot = structuredClone(state)
  const g = new DriftRun(state)
  assert(!g.ship.disabled[2])
  assert.equal(g.ship.name, new Flight(state).ship.name)
  let stage = -1
  for (let i = 0; i < 3900 && g.phase === 'active'; i++) {
    if (stage !== g.stage) {
      stage = g.stage
      if (stage !== 1) g.approach()
    }
    g.tick()
  }
  assert.equal(g.phase, 'victory')
  assert(g.slip <= 4 && g.impacts === 0)
  assert.deepEqual(state, snapshot)
  assert(new Flight(state).ship.disabled[2])
})
test('The drill times out cleanly. Reset restores the carrier, fuel and initial geometry.', () => {
  const s = newCampaign(),
    g = new DriftRun(s),
    fresh = new DriftRun(s)
  g.approach()
  steer(g, {}, 4000)
  assert.equal(g.phase, 'missed')
  assert.deepEqual(new DriftRun(s), fresh)
})
test('All sample hulls have finite collision envelopes and live thruster positions.', () => {
  for (const f of [...designs, ...showcase, ...deckPlans]) {
    const g = open(f)
    steer(g, { spin: 1, slide: 1, pitch: 1 })
    const a = g.ship
    assert(extent(a) > 0 && extent(a) < 2 * a.d)
    for (const j of jets(a, 0)) {
      near(Math.hypot(...Object.values(j.dir)), 1)
      assert(dist(j.at, a) <= extent(a) * 1.1)
    }
  }
})

test('Approach suppresses a safe destination warning but still warns about obstacles and overspeed.', () => {
  const g = open(),
    target = at(185, 0, 0)
  g.ship.vx = 40
  g.rocks = [target]
  assert.equal(guidance(g).threat?.body, target)
  g.approach(target)
  assert(guidance(g).stop.distance + 4 < g.clearance)
  assert.equal(guidance(g).threat, undefined)
  const obstruction = at(120, 0, 0)
  g.rocks.push(obstruction)
  assert.equal(guidance(g).threat?.body, obstruction)
  g.rocks.pop()
  g.ship.vx = 100
  assert(guidance(g).stop.distance > g.clearance)
  assert.equal(guidance(g).threat?.body, target)
})

test('A wreck outside the camera gets one bearing inside the area clear of the touch controls.', () => {
  const marker = new EdgeMarkers()
  const ship = { x: 170, y: 430, z: 0 }
  const job = { x: 65, y: 45, z: 0 }
  const labels = []
  const c = new Proxy(
    { fillText: (s, x, y) => labels.push({ s, x, y }) },
    { get: (c, k) => c[k] ?? (() => {}) },
  )
  const plane = {
    w: 390,
    top: 77,
    bottom: 610,
    font: 12,
    volume: { mode: 0 },
    point: (b) => b,
    c,
    g: { ship, job, wreck: true, alive: [] },
  }
  marker.resize(plane, [{ bottom: 152 }], { left: 337 })
  for (const [x, y] of [
    [65, 45],
    [210, -410],
    [580, 277],
    [-540, 355],
    [260, 688],
  ]) {
    Object.assign(job, { x, y })
    marker.draw(plane)
    assert.equal(labels.length, 1)
    const label = labels.pop()
    assert.equal(label.s, 'WRECK')
    assert(marker.contains(label.x, label.y))
    assert(label.y >= 166 && label.y <= 592 && label.x + 28 < 337)
  }
  Object.assign(job, { x: 200, y: 230 })
  marker.draw(plane)
  assert.deepEqual(labels, [])
})
