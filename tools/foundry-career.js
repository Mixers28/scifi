// Test the entire Sol route in one modular hull. Exercise the same Draft
// methods that handle on-screen actions and record the matching button
// sequence so sol-browser.py --foundry can repeat it using visible inputs.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tour, sortie } from './sol-tour.js'
import { act, newCampaign, readSave, done } from '../src/sol/campaign.js'
import { packSave, unpackSave, portable } from '../src/sol/portable.js'
import { Draft } from '../src/sol/drafting.js'
import { slotsById, positionId } from '../src/sol/grid.js'
import { fitFor, profile } from '../src/sol/yard.js'

// X increases toward the engines. Y is height, Z is port.
// Coordinates select a real fitted part using the installed parts list.
const hub = [0, 0, 0]
const bow = [-1, 0, 0]
function modify(s, stage, ports) {
  const id = stage === 0 ? null : s.hull
  const d = new Draft(s, { id })
  const buttons = []
  const check = (result) =>
    assert.equal(result, '', stage + ' ' + buttons.slice(-4).join(' ') + ': ' + result)
  function select([x, y, z]) {
    const key = positionId({ x, y, z })
    if (d.active === key) return
    assert.ok(d.lookup.has(key))
    d.select(key)
    buttons.push('manifest', 'select:' + key)
  }
  function tool(k) {
    d.brush(k)
    buttons.push('cat:' + slotsById[k], 'tool:' + k)
  }
  function add(base, k, side) {
    select(base)
    assert.ok(!d.neighbors[side])
    tool(k)
    buttons.push('step:' + side)
    check(d.step(side))
    assert.equal(d.selection.k, k)
  }
  function swap(at, k) {
    select(at)
    tool(k)
    buttons.push('swap')
    check(d.edit('replace', { kind: k }))
  }
  function mirror() {
    d.mirror = !d.mirror
    buttons.push('mirror')
  }
  const mark = ['I', 'II', 'III', 'IV'][stage]
  d.fit.name = 'Pioneer ' + mark
  if (stage === 0) {
    add(hub, 'truss', 0)
    add(bow, 'battery', 0)
    add(hub, 'vector', 1)
    add(hub, 'drill', 4)
    add(hub, 'cargo', 5)
    add(hub, 'solar', 2)
    add(hub, 'tank', 3)
  } else if (stage === 1) {
    // Swap on a cargo hold opens the flight-deck editor and keeps the hold.
    if (ports) {
      select([0, 0, -1])
      tool('hive')
      check(d.edit('port', { at: d.active, kind: 'hive', d: 5, mirror: false }))
      assert.equal(d.selection.k, 'cargo')
      assert.equal(d.selection.port.k, 'hive')
      buttons.push('swap', 'confirm')
    } else {
      // The original Pioneer plans replace the hold with a standalone bay.
      select([0, 0, -1])
      buttons.push('remove')
      check(d.edit('remove'))
      add(hub, 'hive', 5)
    }
    add(bow, 'radiator', 3)
    add(bow, 'solar', 5)
    add(bow, 'bastion', 4)
    add(bow, 'hull', 2)
  } else if (stage === 2) {
    swap([-2, 0, 0], 'spinal')
    swap([-1, 0, -1], 'double')
    add([-1, 1, 0], 'battery', 0)
    add([0, -1, 0], 'armor', 1)
  } else {
    swap([0, 1, 0], 'core')
    add([0, 1, 0], 'veil', 1)
    mirror()
    add([0, 0, 1], 'truss', 1)
    add([1, 0, 1], 'main', 1)
    add([1, 0, 1], 'solar', 4)
    mirror()
    add([-1, 1, 0], 'ring', 2)
  }
  const bill = d.bill
  assert.ok(!bill.error, JSON.stringify([stage, s.here, s.drops, bill]))
  assert.equal(bill.days, stage ? 2 : 8)
  assert.ok(d.stats.grid)
  return { buttons, fit: d.fit, id, bill }
}

export function career({ ports = false } = {}) {
  const s = newCampaign()
  const steps = []
  const checkpoints = {}
  let refits = 0
  function step(type, arg, details = {}) {
    const result = act(s, type, arg)
    assert.ok(result, JSON.stringify({ type, arg, here: s.here, alloy: s.alloy, cores: s.cores }))
    assert.deepEqual(readSave(JSON.stringify(s)), s)
    assert.deepEqual(unpackSave(packSave(s)), portable(s))
    steps.push({
      type,
      arg,
      ...details,
      day: s.day,
      site: s.here,
      alloy: s.alloy,
      cores: s.cores,
      drops: s.drops,
      flagship: s.hull,
      escort: s.escort,
    })
    return result
  }
  function upgrade() {
    const { buttons, fit, id, bill } = modify(s, refits, ports)
    assert.ok(act(s, 'plan', fit))
    const result = step(
      'outfit',
      { fit, id },
      { buttons, cost: bill.alloy, extraCores: bill.cores, manufactured: bill.make, stowed: bill.stow },
    )
    assert.equal(result.id, 4)
    assert.equal(s.hull, 4)
    assert.equal(s.escort, 0)
    assert.deepEqual(fitFor(s), fit)
    const stats = profile(s)
    Object.assign(steps.at(-1), {
      parts: stats.grid.cells.length,
      draw: stats.draw,
      supply: stats.supply,
      hull: stats.hull,
      mining: stats.mining,
    })
    if (refits === 0) assert.equal(stats.mining, 5)
    refits++
    checkpoints[fit.name.replace(' ', '-')] = structuredClone(s)
  }
  for (const { site, type, arg } of tour().steps) {
    if (['commission', 'flag', 'escort'].includes(type)) continue
    if (type === 'win' || type === 'dock' || type === 'extract') {
      const { g, counts } = sortie(s, type === 'win' ? 'fight' : type === 'dock' ? 'salvage' : 'extract')
      assert.equal(g.phase, 'victory', site + ' ' + type)
      if (type === 'win') {
        const r = step(
          'win',
          { loss: 1 - g.ship.hp / g.ship.max, boarded: g.boarded, prizes: g.prizes, lost: g.lost },
          {
            events: counts,
            seconds: +g.elapsed.toFixed(2),
            armorRemaining: Math.round((100 * g.ship.hp) / g.ship.max),
          },
        )
        if (site === 'neptune') assert.ok(r.ending)
        assert.equal(g.kills + g.boarded, g.enemies.length)
      } else if (type === 'dock') {
        assert.equal(g.collected.length, 1)
        const rx = step('dock')
        steps.at(-1).salvage = rx.loot
      } else {
        assert.equal(g.collected.length, 3)
        const rx = step('extract', g.collected, { cargo: g.cargo })
        assert.equal(rx.amount, g.cargo)
      }
    } else step(type, arg)
    assert.equal(s.here, site)
    if (
      (type === 'dock' && ['earth', 'venus', 'jupiter'].includes(site)) ||
      (type === 'defend' && site === 'mars')
    )
      upgrade()
  }
  assert.equal(refits, 4)
  assert.equal(s.visited.length, 21)
  assert.equal(s.tech.length, 9)
  assert.deepEqual(s.owned, [0, 4])
  assert.ok(done(s))
  return {
    steps,
    checkpoints,
    final: {
      visited: s.visited,
      tech: s.tech,
      flagship: fitFor(s).name,
      battles: s.battles,
      alloy: s.alloy,
      cores: s.cores,
      day: s.day,
    },
  }
}

if (fileURLToPath(import.meta.url) === resolve(process.argv[1] || '')) {
  // Keep the four published example files reproducible. Only interactive
  // routes take the new editor path.
  const { steps, checkpoints, final } = career({
    ports: process.argv.includes('--json') && process.argv.includes('--ports'),
  })
  const record = JSON.stringify({ steps, final }, null, 2) + '\n'
  if (process.argv.includes('--json')) process.stdout.write(record)
  else {
    const path = resolve(process.env.CAREER_DIR || 'examples/breach')
    const evidence = resolve(process.env.EVIDENCE || 'game-dev/slices/breach/evidence')
    const verify = process.argv.includes('--verify')
    if (!verify) for (const p of [path, evidence]) mkdirSync(p, { recursive: true })
    function save(file, text) {
      if (!verify) writeFileSync(file, text)
      assert.equal(readFileSync(file, 'utf8'), text)
    }
    for (const [name, state] of Object.entries(checkpoints)) {
      const f = fitFor(state)
      save(resolve(path, name + '.ovhull'), JSON.stringify(f) + '\n')
      save(resolve(path, name + '.json'), JSON.stringify(state, null, 2) + '\n')
      save(resolve(path, name + '.txt'), packSave(state) + '\n')
    }
    save(resolve(evidence, 'career.json'), record)
    for (const x of steps.filter((e) => e.type === 'outfit'))
      console.log(x.site, x.arg.fit.name, x.parts, 'parts,', x.cost, 'alloy,', x.extraCores, 'cores')
    console.log(
      steps.length,
      'actions,',
      final.visited.length,
      'destinations,',
      final.battles,
      'battles,',
      final.flagship,
      'in command on day',
      final.day,
    )
  }
}
