// Full campaign topology and convergence checks for the orbital flight deck.
// This script runs the public flight class. No movement is supplied from the plot.
import assert from 'node:assert/strict'
import { sites, swingBodies } from '../src/sol/atlas.js'
import { newCampaign } from '../src/sol/campaign.js'
import { trialState } from '../src/sol/yard.js'
import { patterns, deckPlans } from '../src/sol/ships.js'
import { vessel } from '../src/sol/damage.js'
import { gravityField, length, slip, mu, radius, propagate } from '../src/sol/gravity.js'
import { plotOrbit } from '../src/sol/intercept.js'
import { OrbitRun, coastTrack } from '../src/sol/orbitRun.js'

const { min, max, hypot, sqrt, abs, PI } = Math
const round = (n, d = 6) => Number(n.toFixed(d))
const result = {
  epoch: 0,
  sites: sites.length,
  direct: 0,
  largestErrorKm: 0,
  largestSlip: 0,
  worstRefinement: null,
  tests: [],
  hulls: [],
}
// Reference RK4 for the encounter only. Recompute the acceleration from
// body states rather than reading the simulation's acceleration table.
// With the perturber removed, all other bodies still follow their orbits.
function referencePass(p, skip) {
  const { field, nodes, pass } = p
  function derivative([x, y, z, vx, vy, vz], t) {
    let ax = 0,
      ay = 0,
      az = 0
    for (const id of field.sources) {
      if (id === skip || !mu(id)) continue
      const b = field.body(id, t),
        dx = b.x - x,
        dy = b.y - y,
        dz = b.z - z
      const f = mu(id) / hypot(dx, dy, dz) ** 3
      ax += f * dx
      ay += f * dy
      az += f * dz
      if (id !== field.root) {
        const tide = mu(id) / hypot(b.x, b.y, b.z) ** 3
        ax -= tide * b.x
        ay -= tide * b.y
        az -= tide * b.z
      }
    }
    return [vx, vy, vz, ax, ay, az]
  }
  const add = (v, k, scale) => v.map((a, i) => a + k[i] * scale)
  const a = p.track[pass.entry]
  const start = nodes[pass.entry].t,
    duration = nodes[pass.exit].t - start
  const n = 8000,
    dt = duration / n
  let q = [a.x, a.y, a.z, a.vx, a.vy, a.vz],
    alt = Infinity
  for (let j = 0; j < n; j++) {
    const t = start + j * dt
    alt = min(alt, length({ x: q[0], y: q[1], z: q[2] }, field.body(p.via, t)) - radius(p.via))
    const k = derivative(q, t)
    const l = derivative(add(q, k, dt / 2), t + dt / 2)
    const m = derivative(add(q, l, dt / 2), t + dt / 2)
    const h = derivative(add(q, m, dt), t + dt)
    q = q.map((a, i) => a + (dt * (k[i] + 2 * l[i] + 2 * m[i] + h[i])) / 6)
  }
  const [x, y, z, vx, vy, vz] = q
  return { x, y, z, vx, vy, vz, alt, gain: hypot(vx, vy, vz) - hypot(a.vx, a.vy, a.vz) }
}
function finish(p) {
  const g = new OrbitRun(p)
  g.launch()
  g.advance(9999)
  assert.equal(g.status, 'cue')
  assert.equal(g.i, p.flip)
  g.arm()
  g.advance(9999)
  assert.equal(g.status, 'arrived')
  assert.ok(g.distance < 1 && g.mismatch < 0.001)
  result.largestErrorKm = max(result.largestErrorKm, g.distance)
  result.largestSlip = max(result.largestSlip, g.mismatch)
  return g
}
function refinement(p) {
  // Hold the burn magnitudes, ignition times and stations constant.
  // Only the integration step changes.
  const field = gravityField(p.field.root, p.field.epoch)
  let q = p.initial,
    span = 0
  for (let i = 0; i < p.track.length - 1; i++) {
    const a = p.nodes[i],
      b = p.nodes[i + 1],
      m = field.frame((a.t + b.t) / 2)
    q = propagate(propagate(q, a, m, a.ax, a.ay, a.az), m, b, a.ax, a.ay, a.az)
    span = max(span, length(p.initial, p.track[i + 1]))
  }
  const error = length(q, p.goal),
    percent = (100 * error) / span
  if (!result.worstRefinement || percent > result.worstRefinement.percent) {
    result.worstRefinement = {
      from: p.from,
      to: p.to,
      percent,
      km: round(error),
      spanKm: round(span),
      slip: round(slip(q, p.goal)),
    }
  }
  assert.ok(percent < 0.001, JSON.stringify(result.worstRefinement))
}
function circle() {
  const r = 14000,
    m = mu('earth'),
    v = sqrt(m / r)
  const period = (2 * PI * r) / v
  const sample = (t) => ({ t, sourcesAt: [0, 0, m, radius('earth')], ix: 0, iy: 0, sample })
  const start = { x: r, y: 0, vx: 0, vy: v }
  let p = start,
    radial = 0,
    speed = 0
  for (let i = 0; i < 500; i++) {
    p = propagate(p, sample((i * period) / 500), sample(((i + 1) * period) / 500))
    radial = max(radial, abs(hypot(p.x, p.y) / r - 1))
    speed = max(speed, abs(hypot(p.vx, p.vy) / v - 1))
  }
  assert.ok(max(speed, radial) < 0.001)
  result.circle = {
    radiusKm: r,
    periodS: round(period),
    maxRadiusFraction: radial,
    maxSpeedFraction: speed,
    closureM: length(start, p) * 1000,
  }
}
function laterDates() {
  const waits = [0, 1, 2, 3, 4, 5, 6, 7, 10, 14, 21, 30, 40, 50, 60]
  const deferred = []
  let direct = 0,
    assists = 0
  // Sample one different campaign day per ordered pair. For each pair
  // with an assist, vary the body and side, then try the chart's dates
  // in order. A later launch is recorded separately from day-zero success.
  for (const a of sites)
    for (const b of sites) {
      if (a === b) continue
      const i = direct++
      const day = 500 + ((i * 3557) % 6500)
      const s = { ...newCampaign(), here: a.id, day }
      const plain = plotOrbit(s, b.id)
      assert.ok(plain, [a.id, b.id, day].join(' '))
      finish(plain)
      const bodies = swingBodies(a.id, b.id)
      if (!bodies.length) continue
      const via = bodies[(i * 43) % bodies.length],
        side = i % 2 ? -1 : 1
      let plan
      for (const wait of waits) {
        plan = plotOrbit(s, b.id, { via, side, wait })
        if (plan) break
      }
      assert.ok(plan, [a.id, b.id, day, via, side].join(' '))
      finish(plan)
      assists++
      if (plan.wait) deferred.push({ from: a.id, to: b.id, day, via, side, wait: plan.wait })
    }
  const { sites: count, largestErrorKm, largestSlip } = result
  return {
    sites: count,
    direct,
    assists,
    immediate: assists - deferred.length,
    deferred,
    largestErrorKm,
    largestSlip,
  }
}
function openingDates() {
  circle()
  for (const a of sites)
    for (const b of sites) {
      if (a === b) continue
      const p = plotOrbit({ ...newCampaign(), here: a.id }, b.id)
      assert.ok(p, a.id + ' → ' + b.id)
      finish(p)
      refinement(p)
      result.direct++
    }
  assert.equal(result.direct, sites.length * (sites.length - 1))
  for (const [from, to, via] of [
    ['earth', 'l1', 'luna'],
    ['jupiter', 'europa', 'io'],
    ['earth', 'saturn', 'venus'],
  ]) {
    const s = { ...newCampaign(), here: from }
    const direct = plotOrbit(s, to)
    // Optional extended matrix, mirroring the chart controls. A blocked
    // departure must never be counted as a successful flight.
    if (process.argv.includes('--windows')) {
      const dates = [0, 1, 2, 3, 4, 5, 6, 7, 10, 14, 21, 30, 40, 50, 60]
      const series = { from, to, via, attempts: 0, arrivals: 0, unavailable: 0, maxErrorKm: 0, maxSlip: 0 }
      for (const wait of dates) {
        for (const altitude of [0.17, 0.35, 0.6, 1.1, 2])
          for (const side of [1, -1])
            for (const fast of [false, true]) {
              series.attempts++
              const route = plotOrbit(s, to, { via, wait, side, fast, altitude })
              if (!route) {
                series.unavailable++
                continue
              }
              const flight = finish(route)
              assert.equal(route.endDay, s.day + wait + route.flight.days)
              assert.ok(Math.abs(route.pass.gain - flight.gain) < 1e-5)
              series.maxErrorKm = max(series.maxErrorKm, flight.distance)
              series.maxSlip = max(series.maxSlip, flight.mismatch)
              series.arrivals++
            }
      }
      assert.ok(series.arrivals && series.attempts === series.unavailable + series.arrivals)
      result.windows ??= []
      result.windows.push(series)
      console.error(via, series.arrivals, 'arrivals from', series.attempts, 'requests')
    }
    for (const side of [1, -1]) {
      const p = plotOrbit(s, to, { via, side })
      assert.ok(p, from + ' → ' + to)
      const { entry, exit, gain } = p.pass
      const actual = finish(p)
      const ref = referencePass(p),
        other = referencePass(p, via)
      const dv = abs(gain - ref.gain)
      assert.ok(abs(ref.alt - p.alt) < 1 && dv < 0.001, JSON.stringify({ via, side, dv, ref }))
      assert.ok((gain - other.gain) * side > 0)
      for (let i = entry; i < exit; i++) assert.equal(hypot(p.nodes[i].ax, p.nodes[i].ay, p.nodes[i].az), 0)
      const start = p.nodes[p.flip]
      const g = new OrbitRun(p)
      g.launch()
      g.advance(9999)
      const predicted = coastTrack(p, g.i, g.p)
      g.cut()
      g.advance(9999)
      assert.ok(g.status === 'missed' || g.status === 'impact')
      assert.ok(predicted.hit || abs(predicted.miss - g.distance) < 0.001)
      result.tests.push({
        from,
        to,
        via,
        side,
        altKm: round(ref.alt),
        speedIn: round(p.pass.inSpeed),
        speedOut: round(p.pass.outSpeed),
        gain: round(actual.gain),
        referenceGain: round(ref.gain),
        gainWithoutBody: round(other.gain),
        coastSeconds: round(p.nodes[exit].t - p.nodes[entry].t),
        flip: round(start.t),
        turnS: round(p.nodes[p.fire].t - start.t),
        yawDeg: round((abs(p.yaw) * 180) / PI),
        coastingMissKm: round(g.distance),
        dv: round(p.dv),
        directDv: round(direct.dv),
        days: p.flight.days,
        directDays: direct.flight.days,
      })
    }
  }
  for (const f of [0, 1, 2, 3, ...patterns, ...deckPlans]) {
    const s =
      typeof f === 'number' ? { ...newCampaign(), owned: [f], hull: f } : trialState(newCampaign(), null, f)
    const a = vessel(s)
    const p = plotOrbit(s, 'l1', { via: 'luna' })
    assert.ok(p, a.name)
    finish(p)
    result.hulls.push({
      name: a.name,
      flip: round(p.nodes[p.flip].t),
      turnS: round(p.nodes[p.fire].t - p.nodes[p.flip].t),
      gain: round(p.pass.gain),
    })
  }
  return result
}
console.log(JSON.stringify(process.argv.includes('--epochs') ? laterDates() : openingDates(), null, 2))
