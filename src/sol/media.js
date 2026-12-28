import { body } from './atlas.js'
export const images = {}
export function picture(name) {
  if (!images[name]) {
    const image = new Image()
    image.src = assets[name]
    images[name] = image
  }
  return images[name]
}
export const art = (id) => (body(id) === 'station' ? 'unit1' : 'world_' + body(id))
export function fillArt(node) {
  for (const el of node.querySelectorAll('img[data-art]')) el.src = picture(el.dataset.art).src
}
export function random(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
