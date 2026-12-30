import test from 'node:test'
import assert from 'node:assert/strict'
import { newCampaign } from '../src/sol/campaign.js'
import {
  axis,
  north,
  vel,
  times,
  plus,
  pose,
  dot,
  mag,
  cross,
  unit3,
  deg,
  orbitalPlane,
  vectorAngle,
  slew,
} from '../src/sol/orbitAxes.js'
import { lens, contactLens, contactView } from '../src/sol/navigationView.js'
import {
  gravityField,
  gravity,
  circle,
  length,
  slip,
  impact,
  propagate,
  mu,
  radius,
} from '../src/sol/gravity.js'
import { plotOrbit } from '../src/sol/intercept.js'
import { OrbitRun, coastTrack } from '../src/sol/orbitRun.js'
import { fleetCourse, FleetRun } from '../src/sol/fleetCourse.js'
import { toInertial, toTactical, toWorld, toLocal, masked } from '../src/sol/encounterFrame.js'
import { battleSpace } from '../src/sol/battleOrbit.js'
import { Flight } from '../src/sol/flight.js'
import { Volume } from '../src/sol/volume.js'
import { LiteCamera } from '../src/sol/lite.js'
import { flightSpeed, flightDistance, rangeText } from '../src/sol/flightUnits.js'
import { guidance } from '../src/sol/helm.js'

const { abs, hypot, sqrt, sin, PI } = Math
const near = (a, b, t = 1e-8) => assert.ok(abs(a - b) < t, a + ' vs ' + b + ' (tolerance ' + t + ')')
const world = (here = 'earth', day = 0) => ({ ...newCampaign(), here, day })
function fly(s, opts, practice = true) {
  const p = fleetCourse(s, opts)
  assert.ok(p)
  const run = new FleetRun(p, practice)
  run.launch()
  run.advance(2000)
  assert.equal(run.status, 'cue')
  assert.equal(run.i, p.flip)
  run.arm()
  run.advance(2000)
  assert.equal(run.status, 'arrived')
  return run
}
function battle(s = world(), opts = {}, practice = true) {
  const run = fly(s, opts, practice)
  const entry = run.transfer(s)
  assert.ok(entry)
  return new Flight(s, practice ? 'ambush' : 'fight', entry)
}

test('an inclined two-body orbit closes, conserves its normal and reverses without a planar projection', () => {
  const r = 9020,
    m = mu('earth'),
    w = sqrt(m / r ** 3)
  const frame = (t) => ({
    t,
    ix: 0,
    iy: 0,
    iz: 0,
    sample: frame,
    sourcesAt: [0, 0, m, radius('earth')],
    zs: [0],
  })
  const start = circle(0.28, r, w, orbitalPlane('miranda'))
  let p = start
  const dt = (2 * PI) / w / 512,
    L = unit3(cross(start, vel(start)))
  const energy = (a) => mag(vel(a)) ** 2 / 2 - m / mag(a)
  let maxZ = 0
  for (const sense of [1, -1])
    for (let i = 0; i < 512; i++) {
      p = propagate(p, frame(i * dt * sense), frame((i + 1) * dt * sense))
      maxZ = Math.max(maxZ, p.z)
      near(dot(p, L), 0)
      near(energy(p), energy(start), 2e-7)
      if (i === 511) {
        assert.ok(length(start, p) < 0.0001)
        assert.ok(slip(start, p) < 1e-7)
      }
    }
  assert.ok(maxZ > 8800)
})
test('ephemerides tilt the field, track velocity in three axes and retain the sense of retrograde moons', () => {
  for (const [id, home] of [
    ['mercury', 'sun'],
    ['luna', 'earth'],
    ['miranda', 'uranus'],
    ['triton', 'neptune'],
  ]) {
    const field = gravityField(home, 40),
      o = field.orbits[id],
      t = 200
    const q = field.body(id, t),
      v = times(plus(field.body(id, t + 1), field.body(id, t - 1), -1), 0.5)
    near(mag(q), o.r, 1e-6)
    near(dot(q, o.plane.normal), 0, 1e-6)
    assert.ok(abs(q.z) > 1 && abs(q.vz) > 0.0001)
    assert.ok(length(v, vel(q)) < 0.00001)
    assert.equal(Math.sign(dot(cross(q, vel(q)), o.plane.normal)), Math.sign(o.w))
    if (id === 'triton') assert.ok(o.w < 0)
  }
  const f = gravityField('luna', 105)
  const a = gravity({ x: 0, y: 0, z: 2500 }, f.frame(889))
  assert.ok(a.az < 0)
  assert.ok(f.body('earth', 889).z !== 0 && f.body('sun', 889).z !== 0)
})
test('swept surface tests and sensor occultation resolve the actual height, including moving bodies', () => {
  const p = { x: -8, y: 1, z: 3.1 },
    q = { ...p, x: 8 }
  const a = { sourcesAt: [0, 1, 15, 3], zs: [0] }
  assert.equal(impact(p, q, a, a), -1)
  assert.equal(impact(p, q, a, { ...a, zs: [2] }), 0)
  assert.equal(masked(p, q, 3), false)
  assert.ok(masked({ ...p, z: -5 }, { ...q, z: 5 }, 3))
  assert.ok(!masked(p, { ...p, x: -7, z: -1 }, 3))
})
test('slews follow the shortest great circle, including straight up and exact reversals', () => {
  for (const b of [axis(0.5, 0.41), times(north, -1), north]) {
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const z = slew(north, b, t)
      near(mag(z), 1)
      near(vectorAngle(north, z), t * vectorAngle(north, b))
    }
  }
})
test('three-axis course lens preserves distances and exposes the sign of height edge-on', () => {
  const v = { x: 4, y: 7, z: 5 }
  for (const e of [0, 37 * deg, -58 * deg, PI / 2]) {
    const camera = lens(-0.41, e),
      q = camera.project(v)
    near(hypot(q.x, q.y, q.depth), mag(v))
    near(dot(camera.right, camera.up), 0)
    near(dot(camera.out, camera.up), 0)
    if (e === 0) near(q.y, -5)
  }
})
test('a banked lunar coast has the selected height, true radius and tangency at the pass, then matches a moving port', () => {
  const s = world()
  for (const bank of [-60, 0, 60]) {
    const p = plotOrbit(s, 'l1', { via: 'luna', bank })
    assert.ok(p)
    const i = p.pass.near,
      moon = p.field.body('luna', p.nodes[i].t),
      normal = p.field.orbits.luna.plane.normal
    const v = plus(vel(p.track[i]), vel(moon), -1)
    const r = plus(p.track[i], moon, -1)
    near(dot(unit3(r), normal), sin(deg * bank), 0.00001)
    near(mag(r), radius('luna') + p.alt, 0.01)
    near(dot(unit3(r), unit3(v)), 0, 0.00001)
    assert.ok(p.nodes.slice(p.pass.entry, p.pass.exit).every((f) => !f.ax && !f.ay && !f.az))
    const run = new OrbitRun(p)
    run.launch()
    run.arm()
    run.advance(2000)
    assert.equal(run.status, 'arrived')
    assert.ok(run.mismatch < 1e-8)
    assert.ok(abs(run.p.vz) > 0.0001)
  }
  assert.equal(plotOrbit(s, 'l1', { via: 'luna', bank: Infinity }), null)
})
test('pitch changes attitude without acceleration, then a thrust impulse and replot retain the off-plane velocity', () => {
  const s = world(),
    p = plotOrbit(s, 'l1')
  const a = new OrbitRun(p),
    b = new OrbitRun(p)
  for (const r of [a, b]) {
    r.launch()
    r.cut()
  }
  a.advance(4, { pitch: 1 })
  b.advance(4)
  assert.deepEqual(a.p, b.p)
  assert.ok(a.pitch > b.pitch)
  a.tick({ burn: 1 })
  b.tick({ burn: 1 })
  assert.ok(a.p.vz > b.p.vz)
  const q = { ...a.p }
  assert.ok(a.replot())
  assert.deepEqual(a.p, q)
  assert.deepEqual(a.plan.initial, q)
  assert.equal(a.status, 'paused')
  a.pause()
  a.arm()
  a.advance(2000)
  assert.equal(a.status, 'arrived')
})
test('a lower free pass bends the carrier farther behind the planet, using actual moving lines of sight', () => {
  const s = world(),
    low = fleetCourse(s, { altitude: 0.09 }),
    high = fleetCourse(s, { altitude: 0.3 })
  assert.ok(low.bend > high.bend && high.bend > PI / 2)
  assert.ok(low.shadow > high.shadow && low.shadow > 0.4 * low.total)
  assert.ok(low.near > 0 && low.reveal > low.near && low.flip > low.reveal)
  assert.ok(low.hidden[0] && !low.hidden[low.reveal] && !low.hidden.at(-1))
  assert.ok(length(low.enemy[0], low.enemy.at(-1)) > low.R)
  assert.ok(low.track.every((p, i) => masked(p, low.enemy[i], low.R) === low.hidden[i]))
  assert.ok(low.nodes.slice(0, low.fire).every((f) => !f.ax && !f.ay && !f.az))
  near(mag(low.track[low.near]) / low.R, 1.09, 0.0001)
  const f = low.nodes[low.fire],
    q = low.track[low.fire]
  assert.ok(dot(vel(q), { x: f.ax, y: f.ay, z: f.az }) < 0)
  const noBrake = coastTrack(low, low.flip, low.track[low.flip])
  assert.ok(noBrake.miss > low.R * 0.25)
  const front = fleetCourse(s, { stern: false })
  assert.equal(front.shadow, 0)
  assert.ok(front.bend < low.bend * 0.4)
})
test('coasting past the cue, an invalid plan, a changed campaign and a reused handoff cannot start an encounter', () => {
  const s = world()
  for (const opts of [{ side: 2 }, { angle: 91 }, { angle: NaN }, { altitude: 0 }, { stern: 'true' }])
    assert.equal(fleetCourse(s, opts), null)
  const run = new FleetRun(fleetCourse(s))
  assert.equal(run.transfer(s), null)
  run.launch()
  run.advance(1000)
  run.cut()
  run.advance(1000)
  assert.ok(run.done && run.status !== 'arrived')
  assert.equal(run.transfer(s), null)
  assert.equal(run.replot(), false)
  const b = fly(s)
  assert.equal(b.transfer({ ...s, day: 1 }), null)
  assert.equal(b.transfer({ ...s, hull: 1 }), null)
  assert.equal(b.transfer({ ...s, here: 'luna' }), null)
  assert.ok(b.transfer(s))
  assert.equal(b.transfer(s), null)
  assert.equal(b.land(s), null)
})
test('the cutoff window is computed from ballistic reach and changes the velocity that crosses into battle', () => {
  const s = world()
  for (const side of [-1, 0, 1])
    for (const stern of [false, true]) {
      const p = fleetCourse(s, { side, stern })
      assert.ok(p.cutoff > p.fire && p.cutoff < p.nodes.length - 1)
      const r = new FleetRun(p)
      r.launch()
      r.arm()
      r.advance(p.cutoff)
      r.pause()
      const predicted = r.cutoff
      assert.ok(predicted)
      r.cut()
      assert.ok(r.active)
      r.advance(200)
      assert.equal(r.status, 'arrived')
      near(length(predicted, r.p), 0)
      near(slip(predicted, r.p), 0)
      const entry = r.transfer(s)
      assert.ok(entry.manual && r.spent < p.dv)
      const g = new Flight(s, 'ambush', entry)
      near(slip(g.orbit.absolute(g.ship), predicted), 0)
      assert.ok(slip(g.orbit.absolute(g.ship), p.goal) > 0.1)
      if (side) assert.ok((g.ship.vz - p.entry.vz) * side < -1)
      const early = new FleetRun(p)
      early.launch()
      early.arm()
      early.advance(p.cutoff - 1)
      assert.ok(!early.cutoff)
      early.cut()
      early.advance(300)
      assert.equal(early.status, 'missed')
      assert.equal(early.transfer(s), null)
    }
})
test('the full state crosses from the moving intercept into both practice and campaign combat without a spawn reset', () => {
  for (const side of [-1, 0, 1])
    for (const stern of [true, false]) {
      const state = world(),
        snapshot = structuredClone(state)
      const g = battle(state, { side, stern, angle: 60 }, side !== 0)
      const { frame: f, entry } = g.orbit
      near(dot(f.x, f.y), 0)
      near(dot(f.x, f.z), 0)
      near(dot(f.y, f.z), 0)
      near(mag(f.x), 1)
      near(mag(f.y), 1)
      near(mag(f.z), 1)
      const h = g.orbit.absolute(g.ship),
        foe = g.orbit.absolute(g.enemies[0])
      assert.ok(length(h, entry.world) < 1e-8 && slip(h, entry.world) < 1e-9)
      assert.ok(length(foe, entry.enemy) < 1e-8 && slip(foe, entry.enemy) < 1e-9)
      const p = toTactical(f, h),
        restored = toInertial(f, p)
      assert.ok(length(h, restored) < 1e-8 && slip(h, restored) < 1e-9)
      const v = axis(g.ship.angle, g.ship.pitch)
      near(length(toLocal(f, toWorld(f, v)), v), 0)
      near(entry.attitude.pitch, g.ship.pitch)
      assert.equal(g.ship.x < g.enemies[0].x, stern)
      assert.equal(Boolean(g.orbit.alert), stern)
      if (side) {
        assert.equal(Math.sign(p.z), side)
        assert.equal(Math.sign(p.vz), -side)
      } else near(p.z, 0)
      assert.deepEqual(state, snapshot)
    }
})

// Independent reference step. Integrate the inertial equation directly,
// with half the tactical tick, instead of reusing either production drift.
function reference(f, state, seconds, steps) {
  const acceleration = (p, t) => {
    const source = f.field.frame(t)
    let a = { x: source.ix, y: source.iy, z: source.iz }
    for (const id of f.field.sources) {
      const delta = plus(f.field.body(id, t), p, -1)
      a = plus(a, delta, mu(id) / mag(delta) ** 3)
    }
    return a
  }
  const h = seconds / steps
  let p = state,
    v = vel(p),
    a = acceleration(p, f.t)
  for (let i = 1; i <= steps; i++) {
    const half = plus(v, a, h / 2)
    p = plus(p, half, h)
    a = acceleration(p, f.t + i * h)
    v = plus(half, a, h / 2)
  }
  return pose(p, v)
}
test('coasting through a live encounter agrees with the inertial reference and curved HUD projection after eight seconds', () => {
  const g = battle()
  const { frame: f } = g.orbit
  const start = { ...g.ship }
  const current = { ...f },
    before = structuredClone(f.ref)
  const selected = g.target
  const p = guidance(g)
  assert.deepEqual(f.ref, before)
  assert.equal(f.t, current.t)
  const end = reference(f, g.orbit.absolute(g.ship), f.seconds * 8, 960)
  const dot8 = p.coast.at(-1),
    straight = plus(start, vel(start), 8)
  assert.ok(length(dot8, straight) > 4)
  assert.ok(length(p.contactTrack.at(-1), selected) < 0.001)
  // Disable weapons and hazards only. Pilot and orbit both tick as in combat.
  g.rocks = []
  g.orbit.alert = 10
  for (let i = 0; i < 480; i++) g.tick()
  assert.ok(g.orbit.alert > 0)
  near(g.elapsed, 8)
  near(g.orbit.elapsed, 8 * f.seconds, 1e-7)
  const final = g.orbit.absolute(g.ship)
  assert.ok(length(g.ship, dot8) < 0.002, length(g.ship, dot8))
  assert.ok(length(final, end) < 0.002, length(final, end))
  assert.ok(slip(final, end) < 1e-5, slip(final, end))
  assert.ok(length(g.target, selected) < 1e-7)
  assert.equal(g.ship.main, 0)
  assert.equal(g.ship.lift, 0)
})
test('a translating reference subtracts shared free fall and preserves differential attraction on opposite sides', () => {
  const space = battleSpace(world('luna', 82))
  const f = space.frame,
    origin = { x: 0, y: 0, z: 0 }
  near(mag(space.tide(origin)), 0)
  const a = space.tide({ x: 0, y: 200, z: 100 }),
    b = space.tide({ x: 0, y: -200, z: -100 })
  assert.ok(a.y > 0 && a.z < 0 && b.y < 0 && b.z > 0 && a.y > -b.y)
  const copy = space.copy()
  const p = space.body('luna')
  near(p.radius * f.km, radius('luna'))
  near(length(p, space.body('earth')) * f.km, mag(f.field.body('earth', f.t)))
  near(length(p, space.body('luna')), 0)
  copy.advance(2.5)
  near(space.elapsed, 0)
  assert.ok(length(copy.body('luna'), p) > 100)
  assert.equal(f.field.root, 'luna')
  assert.ok(length(space.body('luna'), p) < 1e-6)
})
test('free objects share the tidal kick, while docked, waiting and attached craft stay bound', () => {
  const well = battleSpace(world())
  const body = () => ({ x: 20, y: 50, z: 140, vx: 0, vy: 0, vz: 0, hp: 5 })
  const dock = { ...body(), phase: 'dock' },
    held = { ...body(), wait: 3 },
    fixed = { ...body(), formation: true }
  const pilot = { ...body(), drone: body() },
    survivor = { ...body(), phase: 'aboard' }
  const g = {
    craft: [body()],
    rocks: [body()],
    debris: [body()],
    rounds: [body()],
    flak: [body()],
    swarm: [body()],
    drones: [body(), dock, held, fixed],
    air: { pods: [pilot, survivor] },
  }
  const active = [
    g.craft[0],
    g.rocks[0],
    g.debris[0],
    g.rounds[0],
    g.flak[0],
    g.swarm[0],
    g.drones[0],
    pilot,
    pilot.drone,
  ]
  const expected = times(well.tide(active[0]), 1 / 120)
  assert.ok(mag(expected) > 0.0001)
  well.halfStep(g, 1 / 60)
  for (const p of active) near(length(vel(p), expected), 0)
  for (const p of [dock, held, fixed, survivor]) near(mag(vel(p)), 0)
})
test('the aft sensor delay is finite and can end early on boost, first damage, proximity or a frontal crossing', () => {
  for (const exit of ['boost', 'close', 'front', 'hit', 'timer']) {
    const g = battle()
    assert.ok(g.orbit.alert > 2)
    for (let i = 0; i < 60; i++) g.tick()
    assert.ok(g.orbit.alert > 1 && g.rounds.length === 0)
    const b = g.enemies[0]
    if (exit === 'boost') g.ship.main = 2 * g.boostRate
    if (exit === 'hit') b.hp--
    if (exit === 'front') g.ship.x = b.x + 100
    if (exit === 'close') Object.assign(g.ship, { x: b.x - 87, y: b.y, z: b.z })
    g.orbit.sense(g, exit === 'timer' ? 6 : 1 / 60)
    assert.equal(g.orbit.alert, 0)
    g.tick()
    assert.ok(g.enemies.some((b) => mag(vel(b)) > 0.25))
  }
  const g = battle()
  assert.equal(g.command(0), true)
  assert.ok(g.missiles.length > 0)
  for (let i = 0; i < 160 && g.orbit.alert; i++) g.tick()
  assert.equal(g.orbit.alert, 0)
  assert.ok(g.damage > 0)
})
test('tiny asteroid captures reject a miss smaller than the port tolerance and preserve a real, weak field', () => {
  const s = world('bennu'),
    r = fly(s)
  assert.ok(r.acceleration < 1e-6 && r.acceleration > 0)
  r.p = { ...r.p, z: r.p.z + 0.04 }
  assert.ok(!r.matched)
  assert.equal(r.transfer(s), null)
})
test('quick battles use the same clock while the range and fixed training exercises remain inertial', () => {
  const g = new Flight(world(), 'fight', true)
  assert.ok(g.orbit)
  g.tick()
  assert.ok(g.orbit.elapsed > 0)
  assert.ok(!new Flight(world(), 'trial', true).orbit)
  assert.ok(!new Flight(world(), 'fight', false).orbit)
})

test('orbital combat instruments show distances and velocities in the same units as the approach', () => {
  for (const site of ['earth', 'luna', 'bennu', 'saturn']) {
    const g = battle(world(site)),
      { position: p, world: q, enemy } = g.orbit.entry
    const height = dot(q, g.orbit.frame.z)
    const scale = site === 'bennu' ? 1000 : 1
    near(flightDistance(g, p.z), Math.round(height * scale))
    assert.ok(rangeText(g, p.z).endsWith(scale === 1 ? ' km' : ' m'))
    const raw = flightSpeed(g, mag(vel(p)))
    const value = parseFloat(raw) * (raw.endsWith('km/s') ? 1 : 0.001)
    near(value, slip(q, enemy), 0.0051)
    if (site === 'bennu') {
      near(value, slip(q, enemy), 5.01e-8)
      const vertical = Math.abs(dot(plus(vel(q), vel(enemy), -1), g.orbit.frame.z))
      const readout = flightSpeed(g, Math.abs(p.vz))
      assert.ok(parseFloat(readout) > 0 && readout.endsWith(' m/s'))
      near(parseFloat(readout) / 1000, vertical, 5.01e-8)
    }
  }
  assert.equal(rangeText({}, 55.4), '55 u')
  assert.equal(flightSpeed({}, 41.22, 1), '41.2 u/s')
})

test('touch projection and screen steering stay aligned through camera roll, zoom and changing altitude', () => {
  const g = battle()
  for (const [w, h, rotate] of [
    [1440, 900, false],
    [390, 844, true],
    [320, 568, true],
    [844, 390, false],
  ]) {
    const top = h * 0.17,
      bottom = h * 0.76
    const chart = {
      g,
      w,
      h,
      top,
      bottom,
      cx: w / 2,
      cy: (top + bottom) / 2,
      rotate,
      canvas: { before() {} },
    }
    const lite = new LiteCamera(chart)
    const v = new Volume(chart, { domElement: new EventTarget() })
    v.camera(0)
    assert.equal(v.rolled, rotate)
    const start = v.project(g.ship),
      end = v.project(g.enemies[0])
    if (rotate) assert.ok(end.y < start.y)
    const base = contactView(rotate)
    const close = contactLens(base.yaw, base.elevation, rotate)
    for (const contact of g.craft) {
      const xy = v.project(contact),
        q = close.project(contact)
      near(xy.x - w / 2, q.x * xy.k)
      near(xy.y - chart.cy, q.y * xy.k)
    }
    for (const [dx, dy] of [
      [0, 0],
      [33, -27],
      [-55, 18],
    ]) {
      v.drag(dx, dy)
      v.dolly(1.03)
      v.camera(1 / 60)
      // Compare the same perspective in the CPU renderer, including point picking.
      Object.assign(lite, { zoom: v.zoom, twist: v.twist, tilt: v.tilt })
      lite.updateCamera()
      assert.equal(lite.rolled, v.rolled)
      for (const p of [g.ship, ...g.enemies, ...g.rocks]) {
        const xy = v.project(p)
        assert.ok(!xy.behind)
        const screen = lite.project(p)
        near(screen.x, xy.x, 1e-6)
        near(screen.y, xy.y, 1e-6)
        const selected = lite.ground(xy.x, xy.y, p.z)
        near(selected.x, p.x, 1e-5)
        near(selected.y, p.y, 1e-5)
        const ground = v.ground(xy.x, xy.y, p.z)
        near(ground.x, p.x, 1e-5)
        near(ground.y, p.y, 1e-5)
      }
      // At high zoom the optical axis follows the carrier. Sample
      // screen basis vectors at that ray, avoiding parallax off centre.
      const center = { ...v.ground(w / 2, chart.cy, 0), z: 0 }
      const origin = v.project(center)
      const right = v.project(plus(center, { ...v.relative(1, 0), z: 0 }))
      const up = v.project(plus(center, { ...v.relative(0, -1), z: 0 }))
      assert.ok(right.x > origin.x && up.y < origin.y)
      near(right.y, origin.y, 0.001)
      near(up.x, origin.x, 0.001)
    }
  }
})

test('forecast branches can vary the sample spacing without altering the running battle', () => {
  const g = battle(world('europa'))
  const { orbit, ship } = g,
    f = orbit.frame
  const reference = battle(world('europa')).orbit
  const branch = orbit.copy()
  const q = orbit.coast(ship).at(-1)
  for (const dt of [1 / 60, 1 / 60, 0.23, 0.4, 0.23]) branch.advance(dt)
  const aim = orbit.coast(ship, 4, 17)
  assert.deepEqual(orbit.coast(ship).at(-1), q)
  assert.deepEqual(aim, reference.coast(ship, 4, 17))
  near(orbit.elapsed, 0)
  for (let i = 0; i < 30; i++) {
    guidance(g)
    orbit.advance(1 / 60)
    reference.advance(1 / 60)
    assert.deepEqual(f.ref, reference.frame.ref)
    assert.deepEqual(orbit.tide(ship), reference.tide(ship))
  }
})
