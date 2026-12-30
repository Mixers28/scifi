// The compact game draws tiny portraits of each player's own hardware
// from geometry. The station on the outer-system chart uses base hull 1.
import { LiteCamera } from './lite.js'
import { images } from './media.js'
import { hardware, frameOf } from './yard.js'

const stamps = new Map()
const studio = new LiteCamera(null)
function render(key, fit, flat) {
  const stamp = JSON.stringify(fit)
  if (stamp !== stamps.get(key)) {
    const c = document.createElement('canvas')
    const w = (c.width = flat ? 160 : 284),
      h = (c.height = flat ? 136 : 152)
    studio.reset()
    if (flat) {
      studio.twist = 0.59
      studio.tilt = 0.96
    }
    studio.zoom = 1.16
    studio.inspect(c.getContext('2d'), fit, w, h)
    const pic = new Image()
    pic.src = c.toDataURL()
    images[key] = pic
    stamps.set(key, stamp)
  }
  return key
}
// Salvage and intercept views use the same model as tactical combat.
render('foe4', 'archon', true)
for (let i = 0; i < 4; i++) {
  render('unit' + i, i, true)
  render('hero' + i, i, false)
}
export function labelArt(game, id, flat = false) {
  const key = flat ? 'unit' : 'hero',
    fit = game.yard?.ships[id]
  return fit ? render('dock' + key + id, hardware(game, fit), flat) : key + frameOf(game, id)
}
