// Exercise every setting in the intercept deck, then run live battles at
// fixed simulation ticks. No browser or saved campaign required.
import assert from 'node:assert/strict'
import { sites } from '../src/sol/atlas.js'
import { newCampaign } from '../src/sol/campaign.js'
import { trialState } from '../src/sol/yard.js'
import { patterns, deckPlans } from '../src/sol/ships.js'
import { vessel } from '../src/sol/damage.js'
import { fleetCourse, FleetRun, interceptSites } from '../src/sol/fleetCourse.js'
import { plotOrbit } from '../src/sol/intercept.js'
import { OrbitRun } from '../src/sol/orbitRun.js'
import { length, slip, mu } from '../src/sol/gravity.js'
import { plus, vel, mag, deg } from '../src/sol/orbitAxes.js'
import { Flight } from '../src/sol/flight.js'
const { abs, max, min, hypot } = Math
const summary = {
  sites: interceptSites.length,
  cutoffs: 0,
  approaches: 0,
  byPlanet: {},
  lateApproaches: 0,
  maxMissKm: 0,
  maxSlipKmS: 0,
  maxPassErrorFraction: 0,
  minMaskedFraction: 1,
  maxHandoffKm: 0,
  maxHandoffKmS: 0,
  examples: [],
  battles: [],
  crossings: [],
  bankedFlybys: 0,
  campaignFormations: [],
  hulls: [],
}
function play(r) {
  r.launch()
  r.advance(2000)
  assert.equal(r.status, 'cue')
  r.arm()
  r.advance(2000)
  assert.equal(r.status, 'arrived')
  return r
}
function approach(s, options, practice = true) {
  const p = fleetCourse(s, options)
  const label = JSON.stringify([s.here, s.hull, s.day, options])
  assert.ok(p, label)
  const run = play(new FleetRun(p, practice))
  const entry = run.transfer(s)
  assert.ok(entry, label)
  const { position: a } = entry
  if (p.side) assert.ok(a.z * p.side > 50 && a.vz * p.side < 0, label)
  else assert.ok(abs(a.z) < 0.001 && abs(a.vz) < 0.001, label)
  assert.ok(p.stern ? a.x < 0 : a.x > 0, label)
  if (p.stern) {
    assert.ok(p.reveal > p.near && p.reveal < p.flip, label)
    summary.minMaskedFraction = min(summary.minMaskedFraction, run.cover / p.total)
    summary.maxPassErrorFraction = max(
      summary.maxPassErrorFraction,
      abs(p.alt / p.R - (options.altitude ?? 0.18)),
    )
  } else assert.equal(run.cover, 0, label)
  summary.maxMissKm = max(summary.maxMissKm, run.distance)
  summary.maxSlipKmS = max(summary.maxSlipKmS, run.mismatch)
  const g = new Flight(s, practice ? 'ambush' : 'fight', entry)
  for (const [body, pos] of [
    [g.ship, entry.world],
    [g.enemies[0], entry.enemy],
  ]) {
    const w = g.orbit.absolute(body)
    summary.maxHandoffKm = max(summary.maxHandoffKm, length(w, pos))
    summary.maxHandoffKmS = max(summary.maxHandoffKmS, slip(w, pos))
  }
  return { g, p }
}

// An independent fourth-order integration of the unpowered approach.
// Use raw positions, including indirect acceleration of the moving primary.
// A second straight drift without gravity isolates the effect of the turn.
function checkTurn(p) {
  const duration = p.nodes[p.fire].t
  function rhs([x, y, z, vx, vy, vz], t) {
    let ax = 0,
      ay = 0,
      az = 0
    for (const id of p.field.sources) {
      if (!mu(id)) continue
      const b = p.field.body(id, t),
        dx = b.x - x,
        dy = b.y - y,
        dz = b.z - z
      const k = mu(id) / hypot(dx, dy, dz) ** 3
      const indirect = id === p.field.root ? 0 : mu(id) / hypot(b.x, b.y, b.z) ** 3
      ax += dx * k - b.x * indirect
      ay += dy * k - b.y * indirect
      az += dz * k - b.z * indirect
    }
    return [vx, vy, vz, ax, ay, az]
  }
  const { x, y, z, vx, vy, vz } = p.initial
  let state = [x, y, z, vx, vy, vz]
  const n = 4096,
    h = duration / n
  const step = (k, f) => state.map((v, j) => v + h * f * k[j])
  for (let i = 0; i < n; i++) {
    const t = h * i
    const a = rhs(state, t),
      b = rhs(step(a, 0.5), t + 0.5 * h),
      c = rhs(step(b, 0.5), t + 0.5 * h),
      d = rhs(step(c, 1), t + h)
    state = state.map((v, j) => v + (h * (a[j] + 2 * b[j] + 2 * c[j] + d[j])) / 6)
  }
  const end = p.track[p.fire]
  const ref = { x: state[0], y: state[1], z: state[2], vx: state[3], vy: state[4], vz: state[5] }
  const miss = length(ref, end),
    delta = slip(ref, end)
  const ballistic = length(plus(p.initial, vel(p.initial), duration), end)
  assert.ok(miss / p.R < 1e-7 && delta / mag(vel(end)) < 1e-7)
  assert.ok(ballistic > p.R)
  summary.examples.push({
    world: p.field.root,
    bank: p.bank,
    bendDeg: p.bend / deg,
    coverSeconds: p.shadow,
    coastSeconds: duration,
    referenceMissKm: miss,
    referenceSlipKmS: delta,
    withoutGravityKm: ballistic,
    heightKm: p.entry.z * p.frame.km,
  })
}
function fight(g, side, stern) {
  let seen = g.orbit.alert ? null : 0
  for (let i = 0; i < 60 * 90 && g.phase === 'active'; i++) {
    if (i % 60 === 1) for (const key of [0, 1, 2, 6]) g.command(key)
    g.tick()
    if (!g.orbit.alert && seen === null) seen = g.elapsed
    for (const group of [g.craft, g.flak, g.rocks, g.drones, g.rounds, g.swarm, g.debris, g.missiles]) {
      for (const b of group)
        if (!b.wait && b.phase !== 'dock')
          assert.ok(Number.isFinite(b.x + b.y + b.z + b.vx + b.vy + b.vz), String(b.kind))
    }
  }
  assert.equal(g.phase, 'victory')
  assert.ok(stern ? seen > 0 : seen === 0)
  summary.battles.push({ here: g.state.here, side, stern, seen, elapsed: g.elapsed, hull: g.ship.hp })
}

// Measure when the default Earth carrier crosses the hostile plane without
// any new orders. The earliest safe cut and a full burn should leave the
// player with meaningfully different sensor exposure at the crossing.
for (const side of [1, -1]) {
  const s = newCampaign()
  const p = fleetCourse(s, { side })
  for (const early of [false, true]) {
    const run = new FleetRun(p, true)
    run.launch()
    run.arm()
    if (early) {
      run.advance(p.cutoff)
      run.cut()
    }
    run.advance(2000)
    const entry = run.transfer(s)
    assert.ok(entry)
    const g = new Flight(s, 'ambush', entry)
    const alert = g.orbit.alert
    const initialZ = g.ship.z
    for (let ticks = 0; ticks < 1200 && g.phase === 'active' && g.ship.z * side > 0; ticks++) g.tick()
    assert.equal(g.phase, 'active')
    assert.ok(initialZ * side > 0 && g.ship.z * side <= 0)
    assert.equal(g.orbit.alert > 0, early)
    assert.equal(g.elapsed < alert, early)
    const seconds = (n) => Number(n.toFixed(3))
    summary.crossings.push({
      side,
      early,
      crossingSeconds: seconds(g.elapsed),
      initialCoverSeconds: seconds(alert),
      remainingCoverSeconds: seconds(g.orbit.alert),
    })
  }
}
for (const here of interceptSites) {
  const s = { ...newCampaign(), here }
  let count = 0
  for (const stern of [true, false])
    for (const side of [1, -1, 0])
      for (const angle of side ? [18, 38, 60] : [38])
        for (const altitude of stern ? [0.09, 0.18, 0.3] : [0.18]) {
          const { p, g } = approach(s, { stern, side, angle, altitude })
          count++
          const free = new FleetRun(p)
          free.launch()
          free.arm()
          free.advance(p.cutoff)
          const coast = free.cutoff
          assert.ok(coast && free.i > p.fire)
          free.cut()
          free.advance(200)
          const early = free.transfer(s)
          assert.ok(early && early.manual && free.spent < p.dv)
          assert.ok(length(early.world, coast) < 1e-9 && slip(early.world, coast) < 1e-12)
          if (side) assert.ok((early.position.vz - p.entry.vz) * side < 0)
          summary.cutoffs++
          if (angle === 38 && altitude === 0.18 && ['earth', 'luna', 'jupiter'].includes(here)) {
            if (stern && side) checkTurn(p)
            fight(g, side, stern)
          }
        }
  summary.approaches += count
  summary.byPlanet[here] = count
}
for (const [i, site] of sites.entries()) {
  const s = { ...newCampaign(), here: site.id, day: 792 + i * 267 }
  for (const side of [-1, 1]) {
    const { g } = approach(s, { side, angle: 60, altitude: 0.09 }, !site.fight)
    summary.lateApproaches++
    if (site.fight && side === 1) {
      assert.equal(g.grade, site.fight)
      for (let f = 0; f < 45; f++) g.tick()
      assert.ok(g.craft.every((a) => Number.isFinite(mag(a) + mag(vel(a)))))
      summary.campaignFormations.push({ site: site.id, enemies: g.enemies.length, grade: g.grade })
    }
  }
}
for (const f of [0, 1, 2, 3, ...patterns, ...deckPlans]) {
  const s =
    typeof f === 'number' ? { ...newCampaign(), owned: [f], hull: f } : trialState(newCampaign(), null, f)
  const { g, p } = approach(s, { side: -1 })
  assert.ok(g.ship.hp > 0)
  summary.hulls.push({ name: vessel(s).name, turnSeconds: p.nodes[p.fire].t - p.nodes[p.flip].t })
}
for (const [here, to, via] of [
  ['earth', 'l1', 'luna'],
  ['jupiter', 'europa', 'io'],
  ['earth', 'saturn', 'venus'],
])
  for (const bank of [-60, -30, 30, 60])
    for (const side of [-1, 1]) {
      const s = { ...newCampaign(), here }
      const p = plotOrbit(s, to, { via, bank, side })
      assert.ok(p, [here, to, bank, side].join(' '))
      play(new OrbitRun(p))
      summary.bankedFlybys++
    }
assert.ok(summary.maxPassErrorFraction < 0.001 && summary.minMaskedFraction > 0.1)
assert.ok(summary.maxMissKm < 0.001 && summary.maxSlipKmS < 0.00001)
assert.ok(summary.maxHandoffKm < 1e-7 && summary.maxHandoffKmS < 1e-8)
console.log(JSON.stringify(summary, null, 2))
