// Colored renders are cached per berth. No binary or image data in saves.
// The fitted ship itself supplies its bridge portrait and tactical sprite.
import { renderer } from '../showroom.js'
import { images } from './media.js'
import { frameOf, hardware } from './yard.js'
import { LiteCamera } from './lite.js'
const stamps = new Map()
let studio, canvas
export function portrait(s, id = s.hull, view = 'hero') {
  const entry = s.yard?.ships[id]
  if (!entry) return view + frameOf(s, id)
  const fit = hardware(s, entry)
  const stamp = JSON.stringify(fit)
  if (stamps.get(id) !== stamp) {
    canvas ||= document.createElement('canvas')
    for (const [key, w, h] of [
      ['hero', 710, 406],
      ['unit', 226, 192],
    ]) {
      const image = new Image()
      const buffer = document.createElement('canvas')
      buffer.width = w
      buffer.height = h
      const c = buffer.getContext('2d')
      try {
        if (!studio) {
          if (
            !canvas.getContext('webgl2', {
              alpha: true,
              antialias: true,
              preserveDrawingBuffer: true,
              powerPreference: 'low-power',
            })
          )
            throw Error('No GL')
          studio = renderer(canvas, false, true)
        }
        studio.render(fit.frame, key, 0, 0, 0.975, w, h, false, 0, 0, false, fit)
        c.drawImage(canvas, 0, 0, w, h)
      } catch {
        const light = new LiteCamera(null)
        if (key === 'unit') {
          light.twist = 0.59
          light.tilt = 0.96
        }
        light.inspect(c, fit, w, h)
      }
      image.src = buffer.toDataURL('image/webp', 0.91)
      images['fitted-' + key + id] = image
    }
    stamps.set(id, stamp)
  }
  return 'fitted-' + (view === 'unit' ? view : 'hero') + id
}
