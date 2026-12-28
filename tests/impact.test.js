import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { impactTest, draftRoute, readHull, readDraftRoute } from '../src/sol/impact.js'
import {
  available,
  cell,
  decode,
  forms,
  gridFit,
  positionId,
  released,
  slotsById,
  validGrid,
} from '../src/sol/grid.js'
import { showcase, patterns } from '../src/sol/ships.js'
import { Draft } from '../src/sol/drafting.js'
import { braced } from '../src/sol/brace.js'
import { newCampaign } from '../src/sol/campaign.js'
import { techs } from '../src/sol/atlas.js'
import { validPlan } from '../src/sol/yard.js'

const calypso = showcase[0],
  tech = Object.keys(techs)
const at = (ship, x, y = 0, z = 0) =>
  ship.sections.find((q) => positionId(q.cell) === positionId(cell('', x, y, z)))

test('Impact tests on both Calypso hulls use flight damage and can be applied to a draft in one undo step', () => {
  for (const [design, extra, engines] of [
    [calypso, 9, 0],
    [braced, 0, 1],
  ]) {
    const s = newCampaign(),
      before = structuredClone(s)
    const draft = new Draft(s, { fit: design })
    const saved = structuredClone(draft.fit)
    draft.select(positionId(cell('orb', 1)))
    const original = draft.snapshot()
    const test = impactTest(draft.fit, s.tech)
    assert.equal(test.changed, false)
    assert.deepEqual(test.remaining, design)
    const target = at(test.ship, 1)
    assert.equal(target.max, 138)
    const bits = test.fire(target)
    assert.equal(bits.length, 1 + extra)
    assert.equal(test.ship.stats.grid.engines.length, engines)
    assert.equal(test.ship.disabled[2], !engines)
    assert.equal(test.changed, true)
    assert.deepEqual(draft.fit, saved)
    const remaining = test.remaining
    assert(validPlan(remaining))
    assert.equal(draft.load(remaining), '')
    assert.equal(draft.cells.length, extra ? 8 : 19)
    assert.equal(draft.undo.length, 1)
    draft.back()
    assert.deepEqual(draft.snapshot(), original)
    draft.back(true)
    assert.deepEqual(draft.fit, remaining)
    assert.deepEqual(s, before)
  }
})

test('Cutting the two different paths on a reinforced hull recomputes the branch after each shot', () => {
  const first = impactTest(braced, tech)
  assert.equal(first.fire(at(first.ship, 1)).length, 1)
  const brace = at(first.ship, 1, 0, 1)
  assert.equal(released(first.ship.sections, brace.i).length, 9)
  assert.equal(first.fire(brace).length, 10)
  assert.equal(first.ship.stats.grid.engines.length, 0)
  const reverse = impactTest(braced, tech)
  assert.equal(reverse.fire(at(reverse.ship, 1, 0, 1)).length, 1)
  assert.equal(reverse.fire(at(reverse.ship, 1)).length, 10)
  assert.deepEqual(first.remaining, reverse.remaining)
  assert.deepEqual(first.fire(brace), [])
  assert.deepEqual(first.fire(first.ship.sections[0]), [])
  assert.deepEqual(first.fire(reverse.critical()), [])
})

test('Every surviving section can be tested until only the command core remains, regardless of style', () => {
  for (const f of [...patterns, braced]) {
    const test = impactTest(f, tech)
    let count = test.ship.sections.length
    while (count > 1) {
      const critical = test.critical()
      assert.ok(critical && !critical.lost)
      const lost = test.fire(critical)
      assert.ok(lost.length >= 1)
      count -= lost.length
      const next = test.remaining
      assert(validGrid(next))
      assert(validPlan(next))
      assert.equal(decode(next.grid).length, count)
      assert.deepEqual(readDraftRoute(draftRoute(next)), next)
      assert.equal(f.form, next.form)
      assert.equal(f.paint, next.paint)
      assert(Number.isFinite(test.ship.stats.grid.turn))
      for (const n of ['thrust', 'hull', 'mass', 'supply', 'draw'])
        assert(Number.isFinite(test.ship.stats[n]), n)
    }
    assert.equal(test.critical(), undefined)
    assert.equal(count, 1)
    assert.equal(test.remaining.grid, '')
    assert.deepEqual(test.fire(undefined), [])
  }
})

test('All sixteen portable layouts and unfinished designs round trip through an isolated workshop fragment', () => {
  let n = 0
  for (const root of ['models/breach/', 'models/foundry/', 'examples/breach/']) {
    for (const file of readdirSync(root).filter((k) => k.endsWith('.ovhull'))) {
      n++
      const text = readFileSync(root + file, 'utf8'),
        f = readHull(text)
      assert.deepEqual(f, JSON.parse(text))
      const route = draftRoute(f)
      assert(route.startsWith('#workshop/plan/'))
      assert.deepEqual(readDraftRoute(route), f)
    }
  }
  assert.equal(n, 16)
  const draft = gridFit({ name: "Orion's Étoile", paint: 4 }, [cell(), cell('orb', 0, -1, 0)])
  const link = draftRoute({ ...draft, alloy: 9999, saves: [], tech: ['fold'] })
  assert.deepEqual(readDraftRoute(link), draft)
  assert.deepEqual(readHull(JSON.stringify({ ...draft, day: 4 })), draft)
})

test('Bad hull files and route fragments cannot introduce illegal modules or inject campaign fields', () => {
  for (const obj of [
    null,
    7,
    [],
    {},
    newCampaign(),
    { ...calypso, name: '<invalid>' },
    { ...calypso, form: 'moon' },
    { ...calypso, grid: 'abcd' },
    { ...calypso, engine: null },
  ]) {
    const text = JSON.stringify(obj)
    assert.equal(readHull(text), null)
    assert.equal(readDraftRoute('#workshop/plan/' + encodeURIComponent(text)), null)
    assert.equal(draftRoute(obj), null)
  }
  for (const route of [
    '#breach',
    '#workshop/new',
    '#workshop/plan/%',
    '#workshop/plan/{}',
    '#workshop/plan/' + ' '.repeat(2049),
  ])
    assert.equal(readDraftRoute(route), null)
  assert.equal(readHull(' '.repeat(4096) + JSON.stringify(calypso)), null)
})

// Use geometric distance only. A mistake in the socket graph or its indexing
// must not make the expected result and the simulation fail in the same way.
test('Repeated hits on 96 custom hulls agree with independent face connectivity until the core is alone', (t) => {
  let seed = 0x154e5
  const pick = (n) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor((seed * n) / 2 ** 32)
  }
  const choose = (a) => a[pick(a.length)]
  const kinds = Object.keys(slotsById).filter((k) => k !== 'bridge')
  const point = ({ x, y, z }) => [x, y, z].join(',')
  const neighbor = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z) === 1
  let shots = 0,
    indirect = 0,
    modules = 0
  const materials = new Set(),
    angles = new Set()
  for (const form of Object.keys(forms)) {
    for (let i = 0; i < 24; i++) {
      const size = i === 0 ? 48 : 5 + pick(44)
      const raw = [cell()]
      while (raw.length < size) {
        const { x, y, z } = choose(available(raw))
        const part = cell(choose(kinds), x, y, z, pick(24))
        raw.push(part)
        materials.add(part.k)
        angles.add(part.d)
      }
      const layout = gridFit({ name: 'Probe', paint: i % 6, ...(form === 'orbital' ? {} : { form }) }, raw)
      assert(validPlan(layout))
      const sim = impactTest(layout, tech)
      let live = raw
      modules += raw.length - 1
      const lost = new Set()
      while (live.length > 1) {
        const victim = live[1 + pick(live.length - 1)]
        const target = sim.ship.sections.find((q) => point(q.cell) === point(victim))
        const remaining = live.filter((p) => p !== victim)
        const attached = new Set([remaining[0]])
        for (const parent of attached) for (const p of remaining) if (neighbor(p, parent)) attached.add(p)
        const dropped = live.filter((p) => !attached.has(p))
        const debris = sim.fire(target)
        shots++
        indirect += dropped.length - 1
        assert.deepEqual(debris.map((b) => point(b.section.cell)).sort(), dropped.map(point).sort())
        for (const piece of debris) {
          const p = piece.section
          assert(!lost.has(p.i))
          lost.add(p.i)
          assert.equal(p.hp, p === target ? 0 : p.max)
          assert(Number.isFinite(piece.vx + piece.vy + piece.vz))
        }
        live = remaining.filter((p) => attached.has(p))
        const kept = sim.remaining
        assert.deepEqual(kept, gridFit(layout, live))
        assert(validPlan(kept))
        assert.deepEqual(sim.fire(target), [])
        assert.deepEqual(decode(kept.grid), [
          cell(),
          ...live.slice(1).sort((a, b) => positionId(a) - positionId(b)),
        ])
      }
      assert.equal(lost.size, size - 1)
    }
  }
  assert.equal(materials.size, kinds.length)
  assert.equal(angles.size, 24)
  assert.equal(modules, shots + indirect)
  assert(indirect > 100)
  t.diagnostic(
    `${shots} direct hits, ${indirect} unsupported modules, ${modules} distinct non-core placements.`,
  )
})
