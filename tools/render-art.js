import { renderer, views } from '../src/showroom.js'
const canvas = document.createElement('canvas')
const r = renderer(canvas, true)
window.renderModel = (i, view) => {
  const stats = r.render(i, view)
  return { stats, image: canvas.toDataURL('image/webp', 0.97) }
}
