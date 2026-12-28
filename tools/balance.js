import { fleet } from '../src/fleet.js'
import { play } from '../tools/probe.js'
for (let k of [0, 1, 2, 3]) {
  const ship = fleet[k]
  let log = []
  for (let cycle = k === 2 ? 17 : ship.cycle; cycle >= (k === 2 ? 13 : ship.cycle); cycle--) {
    ship.cycle = cycle
    for (let heat of k === 2 ? [1.35, 1.22, 1.14] : [ship.heat]) {
      ship.heat = heat
      let counts = []
      for (const size of [
        [1280, 720],
        [1440, 900],
        [390, 844],
        [844, 390],
        [1024, 768],
      ]) {
        let pass = 0
        for (const seed of [931, 500, 1337, 1454, 1900]) {
          const r = play({ ship: k, hard: true, size, mode: 'pilot', seed })
          pass += r.phase === 'victory'
        }
        counts.push(pass)
      }
      log.push({
        cycle,
        heat,
        counts: counts.join(' '),
        wins: counts.reduce((a, b) => a + b),
        base: play({ ship: k, mode: 'pilot', hard: true }).hull,
      })
    }
  }
  console.table(log)
}
