import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { act, route, flightRoute, readSave, newCampaign } from '../src/sol/campaign.js'
import { swingBodies, systemFor } from '../src/sol/atlas.js'
import { localOrbits } from '../src/sol/ephemeris.js'
import {
  mu,
  radius,
  DAY,
  gravity,
  gravityField,
  impact,
  length,
  slip,
  propagate,
} from '../src/sol/gravity.js'
import { axis, vectorAngle } from '../src/sol/orbitAxes.js'
import { plotOrbit, turnAngle } from '../src/sol/intercept.js'
import { OrbitRun, coastTrack, readyToFly } from '../src/sol/orbitRun.js'
const fresh = () => ({ ...newCampaign(), cleared: ['earth'] })
const practice = (opts = {}) => plotOrbit(fresh(), 'l1', { via: 'luna', ...opts })
const check = (v, want, tol = 1e-6) => assert.ok(Math.abs(v - want) < tol, v + ' vs ' + want)
function finish(g) {
  g.launch()
  g.advance(10000)
  if (g.status === 'cue') {
    g.arm()
    g.advance(10000)
  }
  assert.equal(g.status, 'arrived')
  assert.ok(g.distance < 1 && g.mismatch < 0.001)
  return g
}

test('one analytic orbit keeps radius, speed, period and direction without drag', () => {
  const r = 14000,
    v = Math.sqrt(mu('earth') / r)
  const T = (2 * Math.PI * r) / v
  const sample = (t) => ({ t, sourcesAt: [0, 0, mu('earth'), radius('earth')], ix: 0, iy: 0, sample })
  const start = { x: r, y: 0, vx: 0, vy: v }
  let p = start
  for (let i = 0; i < 500; i++) {
    p = propagate(p, sample((i * T) / 500), sample(((i + 1) * T) / 500))
    check(Math.hypot(p.x, p.y) / r, 1, 1e-6)
    check(Math.hypot(p.vx, p.vy) / v, 1, 1e-6)
    if (i === 124) check(p.y / r, 1, 1e-6)
  }
  assert.ok(length(p, start) < 0.001)
})
test('solar and local frames agree on moon positions, including retrograde Triton', () => {
  for (const id of Object.keys(localOrbits)) {
    const primary = {
      luna: 'earth',
      l1: 'earth',
      phobos: 'mars',
      io: 'jupiter',
      europa: 'jupiter',
      titan: 'saturn',
      miranda: 'uranus',
      triton: 'neptune',
    }[id]
    const sol = gravityField('sun', 947.5),
      f = gravityField(primary, 947.5)
    const p = f.body(id, 41500),
      q = sol.body(id, 41500),
      a = sol.body(primary, 41500)
    for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz']) check(q[k] - a[k], p[k], 0.000003)
    assert.equal(Math.sign(p.x * p.vy - p.y * p.vx), id === 'triton' ? -1 : 1)
    assert.ok(length(p, f.body(id, 41500 + DAY * localOrbits[id][1])) < 0.001)
  }
  const f = gravityField('earth', 4),
    atOrigin = gravity({ x: 0, y: 0 }, f.frame(2334))
  check(atOrigin.ax, 0, 1e-17)
  check(atOrigin.ay, 0, 1e-17)
  check(atOrigin.az, 0, 1e-17)
  assert.equal(systemFor('ceres', 'vesta'), 'sun')
})
test('swept impacts detect a moving moon crossing between endpoints and ignore a near miss', () => {
  const a = { sourcesAt: [0, 750, 1, 100] },
    b = { sourcesAt: [0, -750, 1, 100] }
  assert.equal(impact({ x: -1000, y: 0 }, { x: 1000, y: 0 }, a, b), 0)
  assert.equal(impact({ x: -1000, y: 500 }, { x: 1000, y: 500 }, a, b), -1)
})
test('the lunar assist is a free coast, with speed changes of opposite sign in the Earth frame', () => {
  for (const side of [1, -1]) {
    const p = practice({ side })
    const { entry, exit, near, gain } = p.pass
    assert.ok(gain * side > 0.4)
    const alt = (i) => length(p.track[i], p.field.body('luna', p.nodes[i].t)) - radius('luna')
    check(alt(near), p.alt, 0.001)
    let a = p.track[entry]
    for (let i = entry; i < exit; i++) {
      const n = p.nodes[i]
      assert.equal(n.ax, 0)
      assert.equal(n.ay, 0)
      assert.equal(n.az, 0)
      assert.ok(alt(i) >= alt(near) - 0.001)
      a = propagate(a, n, p.nodes[i + 1])
    }
    check(length(a, p.track[exit]), 0)
    const before = p.track[entry]
    check(Math.hypot(a.vx, a.vy, a.vz) - Math.hypot(before.vx, before.vy, before.vz), gain)
    check(finish(new OrbitRun(p)).gain, gain)
  }
  assert.ok(practice({ altitude: 0.17 }).pass.gain > practice({ altitude: 1.1 }).pass.gain)
})
test('a solar swing takes two legs and can use less propulsive delta-v than the direct transfer', () => {
  const s = fresh()
  const p = plotOrbit(s, 'saturn', { via: 'venus' })
  const d = plotOrbit(s, 'saturn')
  assert.ok(p.dv < d.dv)
  assert.ok(p.flight.days > d.flight.days)
  assert.ok(p.pass.gain > 4)
  assert.ok(length(p.target(0), p.goal) > 1e7)
  assert.ok(slip(p.target(0), p.goal) > 0.1)
  finish(new OrbitRun(p))
})
test('final turn starts before ignition, brakes toward the predicted port and never snaps the hull', () => {
  const p = practice()
  const g = new OrbitRun(p)
  assert.ok(p.flip < p.fire && Math.abs(p.yaw) > Math.PI * 0.95)
  g.launch()
  g.advance(5000)
  assert.equal(g.status, 'cue')
  const before = g.p,
    heading = axis(g.facing, g.pitch)
  assert.equal(g.untilFlip, 0)
  assert.ok(g.untilBurn >= 60 && g.untilBurn < 300)
  g.advance(20)
  assert.deepEqual(g.p, before)
  g.arm()
  for (let i = p.flip; i < p.fire; i++) {
    const angle = g.facing
    assert.equal(g.power, 0)
    g.tick()
    assert.ok(Math.abs(turnAngle(angle, g.facing)) < 0.36)
  }
  check(vectorAngle(heading, axis(g.facing, g.pitch)), p.yaw)
  assert.ok(slip(before, g.p) < 0.01)
  assert.ok(length(before, g.p) > 100)
  g.tick()
  assert.ok(g.power > 0)
  finish(g)
  check(g.spent, p.dv)
  assert.deepEqual(g.p, p.track.at(-1))
})
test('early arm, pause, frame batching and disarm leave the trajectory deterministic', () => {
  const p = plotOrbit(fresh(), 'luna')
  const g = new OrbitRun(p)
  g.launch()
  g.arm()
  g.advance(20)
  g.pause()
  g.advance(250)
  assert.equal(g.i, 20)
  g.pause()
  while (g.active) g.advance(7)
  assert.equal(g.status, 'arrived')
  const h = new OrbitRun(p)
  h.launch()
  h.arm()
  h.arm()
  h.advance(5000)
  assert.equal(h.status, 'cue')
  h.arm()
  h.advance(10000)
  assert.deepEqual(g.p, h.p)
  assert.deepEqual(g.trail, h.trail)
})
test('ignoring the turn misses by the free-fall forecast. A timely replot starts from the actual state', () => {
  const p = practice()
  const g = new OrbitRun(p, false),
    s = fresh(),
    copy = structuredClone(s)
  g.launch()
  g.advance(5000)
  const forecast = coastTrack(p, g.i, g.p)
  g.cut()
  g.advance(5000)
  assert.equal(g.status, 'missed')
  assert.ok(g.distance > 40000)
  check(g.distance, forecast.miss)
  check(g.mismatch, forecast.slip)
  assert.equal(g.land(s), null)
  assert.deepEqual(copy, s)
  g.reset()
  g.launch()
  g.advance(5000)
  g.cut()
  g.advance(20)
  const { p: point, time, spent } = g
  assert.ok(g.replot())
  assert.deepEqual(g.plan.initial, point)
  assert.equal(g.time, time)
  assert.equal(g.spent, spent)
  assert.equal(g.status, 'paused')
  g.pause()
  finish(g)
  assert.equal(g.corrections, 1)
  assert.ok(g.land(s))
})
test('manual jets change the measured state, late corrections fail safely, practice cannot settle', () => {
  const p = practice(),
    g = new OrbitRun(p)
  const s = fresh(),
    copy = structuredClone(s)
  g.launch()
  g.advance(120)
  g.tick({ turn: 1, burn: 1 })
  assert.equal(g.manual, true)
  assert.ok(slip(g.p, p.track[g.i]) > 0.0001)
  assert.ok(g.replot())
  g.pause()
  g.arm()
  g.advance(g.plan.nodes.length - 3)
  g.cut()
  assert.equal(g.replot(), false)
  assert.equal(g.status, 'paused')
  g.reset()
  finish(g)
  assert.equal(g.land(s), null)
  assert.deepEqual(copy, s)
})
test('successful travel charges the launch delay and booster once, logs the actual flyby and loads as a save', () => {
  const s = fresh()
  const p = practice({ fast: true, wait: 3 })
  assert.ok(readyToFly(s, p))
  const g = finish(new OrbitRun(p, false))
  const snapshot = structuredClone(s)
  const result = g.land(s)
  assert.equal(result.days, 3 + route({ ...snapshot, day: 3 }, 'l1').quick)
  assert.equal(s.here, 'l1')
  assert.equal(s.day, result.days)
  assert.equal(s.alloy, snapshot.alloy - p.flight.cost)
  assert.match(s.log[0].text, /via Luna/)
  assert.ok(readSave(JSON.stringify(s)))
  assert.equal(g.land(s), null)
})
test('solar quote tracks both moving legs and campaign route checks reject illegal flybys and stale ships', () => {
  const s = { ...fresh(), tech: ['ion'], alloy: 70, day: 30 }
  const q = flightRoute({ ...s, day: 44 }, 'mars', 'venus')
  const p = plotOrbit(s, 'mars', { via: 'venus', fast: true, wait: 14 })
  assert.ok(readyToFly(s, p))
  assert.equal(p.flight.days, q.quick)
  assert.equal(p.endDay, 44 + q.quick)
  assert.equal(readyToFly({ ...s, day: 31 }, p), false)
  assert.equal(readyToFly({ ...s, hull: 1 }, p), false)
  assert.equal(readyToFly({ ...s, alloy: 0 }, p), false)
  assert.equal(readyToFly({ ...s, tech: [] }, p), false)
  const r = finish(new OrbitRun(p, false)).land(s)
  assert.equal(r.days, p.endDay - 30)
  assert.equal(s.alloy, 70 - q.cost + r.extra)
  assert.deepEqual(swingBodies('earth', 'l1'), ['luna'])
  assert.deepEqual(swingBodies('luna', 'l1'), [])
  const copy = fresh()
  for (const bad of [{ via: 'mars' }, { via: 'earth' }, { wait: 61 }, { wait: 1.7 }, { wait: -1 }]) {
    assert.equal(act(copy, 'fly', { id: 'l1', ...bad }), null)
    assert.equal(plotOrbit(copy, 'l1', bad), null)
  }
  assert.deepEqual(copy, fresh())
  const stranded = readSave(readFileSync('examples/recovery/adrift.json', 'utf8'))
  assert.equal(readyToFly(stranded, plotOrbit(stranded, 'earth')), false)
  assert.equal(readyToFly(newCampaign(), practice()), false)
})
test('intercepts respond to changing epochs and preserve the direct and retrograde approach cases', () => {
  assert.ok(length(plotOrbit(fresh(), 'mars').goal, plotOrbit(fresh(), 'mars', { wait: 30 }).goal) > 1e6)
  for (const [from, to, via] of [
    ['venus', 'mercury'],
    ['mercury', 'bennu'],
    ['europa', 'io'],
    ['jupiter', 'europa', 'io'],
    ['neptune', 'triton'],
  ]) {
    const g = finish(new OrbitRun(plotOrbit({ ...fresh(), here: from }, to, { via })))
    assert.ok(slip(g.p, g.objective) < 0.001)
  }
})

test('a failed escape falls back into Earth. Surface contact never books the arrival', () => {
  const s = fresh(),
    p = plotOrbit(s, 'mars')
  const g = new OrbitRun(p, false)
  g.launch()
  const prediction = coastTrack(p, 0, g.p)
  assert.equal(prediction.hit, 'earth')
  g.cut()
  g.advance(9999)
  assert.equal(g.status, 'impact')
  assert.equal(g.struck, 'earth')
  assert.equal(g.land(s), null)
  assert.deepEqual(s, fresh())
})
