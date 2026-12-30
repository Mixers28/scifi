// Reproduce the ship-by-ship flight checks without a display or GPU. Mesh
// dimensions come from the same Three objects the flight renderer imports.
import assert from 'node:assert/strict'
import { Box3, Vector3 } from 'three'
import { Flight, STEP, dist, speed } from '../src/sol/flight.js'
import { DriftRun } from '../src/sol/drift.js'
import { contactPoints, extent } from '../src/sol/contact.js'
import { stopPrediction, guidance, relativeSpeed } from '../src/sol/helm.js'
import { newCampaign } from '../src/sol/campaign.js'
import { patterns, deckPlans } from '../src/sol/ships.js'
import { trialState } from '../src/sol/yard.js'
import { cellXYZ, gunScale, orientation } from '../src/sol/modules3d.js'
import { pitch } from '../src/sol/grid.js'
import { railMount } from '../src/sol/balance.js'
import { hullModel, deckMount } from '../src/sol/bodies.js'
import { attitude } from '../src/sol/balance.js'

// Node has no canvas. Only the unused lamp texture needs a gradient.
globalThis.document = {
  createElement: () => ({
    getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }),
  }),
}
const round = (n) => Math.round(n * 1000) / 1000
const axes = ['x', 'y', 'z']
const report = { hz: 1 / STEP, practice: 0, work: 0, stops: 0, contacts: 0, peakError: 0, hulls: [] }
// Yaw and pitch, in degrees. Include port and starboard banks, steep
// attitudes, both poles and a level reference for the per-hull table.
const poses = [
  [0, 0],
  [0, 45],
  [30, -30],
  [45, 15],
  [60, -45],
  [90, 0],
  [135, 60],
  [180, 90],
  [-45, -75],
  [-90, -90],
]
report.poses = poses
report.poseCount = 0
function measure(a) {
  a.inertial = true
  const model = hullModel(a, true)
  // Independently slewed guns don't live in the static hull batch.
  const grid = a.stats.grid
  if (grid)
    for (const c of grid.guns) {
      const step = a.d / grid.span.length
      const rail = railMount(c, a.fit.batteryRail)
      const gun = deckMount(rail, rail && a.stats.twin, c.k)
      gun.position.copy(cellXYZ(c, grid.center, step))
      gun.quaternion.copy(orientation(c.d))
      gun.scale.setScalar((gunScale(c.k, rail) * step) / pitch)
      model.add(gun)
    }
  const results = poses.map(([yaw, pitch]) =>
    measurePose({ ...a, angle: (yaw * Math.PI) / 180, pitch: (pitch * Math.PI) / 180 }, model),
  )
  const poseErrors = results.map((r) => r.surfaceError)
  const peakError = Math.max(...poseErrors)
  report.poseCount += results.length
  return { ...results[0], poseErrors, peakError }
}
function measurePose(a, model) {
  model.rotation.set(...attitude(a, 0), 'YZX')
  model.updateMatrixWorld(true)
  const box = new Box3(),
    v = new Vector3()
  const shape = contactPoints(a, 0)
  const size = new Box3()
  for (const p of shape)
    for (const sign of [-1, 1])
      size.expandByPoint(new Vector3(p.x + sign * p.r, p.z + sign * p.r, p.y + sign * p.r))
  let triangles = 0,
    bells = 0
  model.traverse((m) => {
    bells += m.userData.bells?.length || 0
    if (!m.isMesh) return
    const pos = m.geometry.attributes.position
    for (let i = 0; i < pos.count; i++)
      box.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld))
    triangles += (m.geometry.index?.count || pos.count) / 3
  })
  const dims = (b) => b.getSize(new Vector3()).toArray().map(round)
  const surfaceError = Math.max(
    ...['max', 'min'].flatMap((side) => axes.map((k) => Math.abs(size[side][k] - box[side][k]))),
  )
  assert(Number.isFinite(surfaceError) && triangles > 0, a.name + ' envelope error ' + surfaceError)
  if (!a.stats.grid) assert(bells >= 4, a.name)
  return {
    mesh: dims(box),
    shape: dims(size),
    surfaceError: round(surfaceError),
    triangles: Math.round(triangles),
    proxies: shape.length,
    bells: bells || a.stats.grid.engines.length,
  }
}
function drill(s, delay) {
  const g = new DriftRun(s)
  let stage = -1,
    wait,
    warning = 0,
    minGap = Infinity
  for (let i = 0; i < 4400 && g.phase === 'active'; i++) {
    if (g.stage !== stage) {
      stage = g.stage
      wait = delay
    }
    if (wait-- === 0 && stage !== 1) g.approach()
    g.tick()
    if (i % 6 === 0) {
      if (guidance(g).threat?.closing > 18) warning++
      minGap = Math.min(minGap, g.clearance)
    }
  }
  assert.equal(g.phase, 'victory', g.ship.name + ' failed to dock')
  assert(g.slip <= 4 && Number.isFinite(g.peak))
  report.practice++
  report.contacts += g.impacts
  return {
    delay,
    seconds: round(g.elapsed - g.started),
    peak: round(g.peak),
    slip: round(g.slip),
    contacts: g.impacts,
    warning,
    minGap: round(minGap),
  }
}
function work(s, mode) {
  const g = new Flight({ ...s, here: 'luna' }, mode === 'moving' ? 'salvage' : mode)
  if (mode === 'moving') Object.assign(g.job, { vx: -3.4, vy: 3, vz: -1.8 })
  for (let i = 0; i < 7200 && g.phase === 'active'; i++) {
    if (!g.dest) g.approach()
    g.tick()
    assert(Number.isFinite(speed(g.ship)))
  }
  assert.equal(g.phase, 'victory', g.ship.name + ' ' + mode)
  assert(g.clearance <= g.range && relativeSpeed(g.ship, g.job) <= g.threshold)
  report.work++
  report.contacts += g.impacts
  return { mode, seconds: round(g.elapsed), contacts: g.impacts }
}
function brake(s, i) {
  const g = new Flight(s, 'free')
  g.direct = true
  g.rocks = []
  g.cut()
  g.mass = 1 + (i % 3) * 0.35
  const a = g.ship
  const v = 25 + ((i * 17) % 45)
  Object.assign(a, {
    x: 0,
    angle: Math.sin(8 * i) * 2.9,
    pitch: Math.cos(6 * i) * 0.9,
    vx: v,
    vy: -v * 0.26,
    vz: 5 * Math.cos(i),
    omega: Math.sin(i),
    pitchRate: Math.sin(i) * 0.45,
  })
  g.steering = { boost: i % 2 === 0 }
  g.boost = (i * 11) % 100
  // An identical unladen, unboosted run for comparing different ships.
  if (i === 10) {
    g.mass = 1
    g.steering = {}
    Object.assign(a, { x: -500, angle: 0, pitch: 0, vx: 99, vy: 0, vz: 0, omega: 0, pitchRate: 0 })
  }
  const predicted = stopPrediction(g)
  g.brake()
  for (let t = 0; t < 3000 && speed(a) > 0.0001; t++) g.tick()
  const error = dist(predicted, a)
  assert(
    predicted.complete &&
      speed(a) < 0.001 &&
      Math.abs(g.elapsed - predicted.seconds) < STEP &&
      error < 0.001,
    a.name + ' ' + i + ' ' + error,
  )
  report.stops++
  report.peakError = Math.max(report.peakError, error)
  if (i === 10)
    return {
      speed: 99,
      seconds: round(g.elapsed),
      turn: round(predicted.delay),
      distance: round(a.x + 500),
    }
}
// Use the current probe on a checkout of an earlier collision rig.
if (process.argv.includes('--stock-bounds')) {
  const hulls = [0, 1, 2, 3].map((hull) => {
    const a = new DriftRun({ ...newCampaign(), hull, owned: [hull] }).ship
    const { poseErrors, peakError } = measure(a)
    // Keep the level Colossus contacts for the switchable side view.
    const points =
      hull === 2
        ? contactPoints({ ...a, angle: 0, pitch: 0 }, 0).map(({ x, y, z, r }) => [x, y, z, r].map(round))
        : undefined
    return { name: a.name, poseErrors, peakError, points }
  })
  console.log(JSON.stringify({ poses, hulls }, null, 2))
  process.exit(0)
}
for (const fit of [0, 1, 2, 3, ...patterns, ...deckPlans]) {
  const s =
    typeof fit === 'number'
      ? { ...newCampaign(), hull: fit, owned: [fit] }
      : trialState(newCampaign(), null, fit)
  assert(s)
  const baseline = structuredClone(s),
    g = new DriftRun(s),
    a = g.ship
  const geometry = measure(a)
  assert(geometry.surfaceError < 5, a.name + ' level error ' + geometry.surfaceError)
  assert(geometry.peakError < (a.stats.grid ? 6.5 : 5), a.name + ' angled error ' + geometry.peakError)
  const runs = [0, 50, 120].map((wait) => drill(s, wait))
  const jobs = ['extract', 'salvage', 'moving'].map((task) => work(s, task))
  for (let i = 0; i < 10; i++) brake(s, i)
  report.hulls.push({
    name: a.name,
    thrust: round(g.boostRate),
    radius: round(extent(a)),
    goal: g.goal,
    standardStop: brake(s, 10),
    geometry,
    runs,
    jobs,
  })
  assert.deepEqual(s, baseline)
}
assert(report.hulls.length >= 16)
assert.equal(report.practice, 3 * report.hulls.length)
assert.equal(report.work, 3 * report.hulls.length)
assert.equal(report.stops, 11 * report.hulls.length)
assert.equal(report.poseCount, poses.length * report.hulls.length)
assert.equal(report.contacts, 0)
console.log(JSON.stringify(report, null, 2))
