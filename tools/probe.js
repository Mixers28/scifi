import { Battle, STEP, nearest } from '../src/battle.js'
export function play({
  ship = 0,
  hard = false,
  seed = 931,
  mode = 'none',
  size = [1280, 720],
  gear = ['burst', 'arc'],
} = {}) {
  const game = new Battle(ship, hard, seed)
  game.resize(...size)
  const status = []
  let attention = 0
  for (let i = 0; i < 120 * 60; i++) {
    if (game.phase === 'refit') game.refit(gear[game.wave])
    if (mode === 'held' || mode === 'boost') {
      game.auto = true
    }
    if (mode === 'burst' || mode === 'pilot') {
      game.auto = game.heat < (game.auto ? 91 : 48)
    }
    if (mode === 'pilot' || mode === 'boost' || mode === 'drones') {
      if (game.ships.length >= 2 || game.ships.some((e) => e.type === 'boss')) game.command(0)
      if (game.ships.length >= 3) game.command(2)
      if (game.ships.length >= 2) game.command(3)
      if (game.maxHull - game.hull >= 250) game.command(1)
    }
    if (mode === 'slow') {
      if (i % 54 === 0) {
        const next = nearest(game.ships, game.center)
        if (next) {
          game.aim = { x: next.x, y: next.y }
          attention = 28
        }
      }
      game.firing = attention-- > 0
    }
    game.tick(STEP)
    game.drain()
    if (game.phase !== 'active') {
      status.push(Math.floor(game.hull))
      if (game.phase !== 'refit') break
    }
  }
  return {
    mode,
    ship,
    hard,
    phase: game.phase,
    wave: game.wave + 1,
    hull: status.join('/'),
    time: Math.round(game.time * 10) / 10,
    score: game.score,
    kills: game.kills,
    shots: game.shots,
    hits: game.hits,
    launches: game.launches,
  }
}
if (process.argv[1].endsWith('probe.js')) {
  for (const hard of [false, true]) {
    console.table(
      ['none', 'drones', 'slow', 'held', 'burst', 'boost', 'pilot'].flatMap((mode) =>
        [0, 1, 2, 3].map((ship) => play({ ship, hard, mode })),
      ),
    )
  }
}
