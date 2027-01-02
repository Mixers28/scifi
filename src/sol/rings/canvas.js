// Canvas mode keeps the same chase camera, contact points and collision hulls.
// Cut the visible faces at the camera plane so close deck panels stay solid.
import { Box3 } from 'three'
import { paint } from '../deckView.js'
import { picture, random } from '../media.js'
import { v, contacts, hullParts } from './sector.js'
import { payloadModel, sentry } from './scenery.js'

const steel = ['#3c526b', '#758ba4', '#32465a']
const dark = ['#1a2739', '#36475e', '#101e31']
const cells = ['#1d374f', '#a9bace', '#23395c']
const cyan = '#8ee8ff'
const amber = '#ffa45a'

function deckSections(add, kind, x, y, z, w, h, d) {
  for (let i = 0; i < 18; i++) {
    const u = z + d * ((i + 0.5) / 18 - 0.5)
    add(x, y, u, w, h, d / 18, kind === 'rail' ? steel : dark)
    if (kind === 'deck')
      for (const side of [-1, 1]) {
        add(side * 8, -3.4, u, 0.28, 0.2, 4.96, amber)
        add(side * 10, -3.36, u, 0.6, 0.22, 2.9, cyan)
      }
    else add(x, y + h / 2, u, w, 0.25, d / 18, amber)
  }
}

function buildHull() {
  const blocks = [],
    lights = []
  const add = (x, y, z, w, h, d, colors) => blocks.push({ p: v(x, y, z), w, h, d, colors })
  for (const { kind, p, w, h, d } of hullParts) {
    const { x, y, z } = p
    if (kind === 'deck' || kind === 'rail') {
      deckSections(add, kind, x, y, z, w, h, d)
      continue
    }
    add(x, y, z, w, h, d, kind === 'panel' ? cells : kind === 'keel' ? dark : steel)
    if (kind === 'rib') {
      add(x, 0, z + 14, w * 0.72, 64, 1.4, dark)
      for (let i = 0; i < 7; i++) add(x, 15 - 5 * i, z + 15, 22, 2.5, 1, i === 6 ? amber : steel)
      add(x, 22, z + 15, 22, 1.7, 0.8, amber)
    }
    if (kind === 'panel')
      for (let i = 1; i < 7; i++) add(x, y + h * (i / 7 - 0.5), z + 3, w, 0.6, 0.3, steel)
    if (kind === 'wall')
      for (const side of [-1, 1]) {
        add(x - (Math.sign(x) * w) / 2, side * 18, z, 2, 1.4, d * 0.74, cyan)
      }
    if (kind === 'keel')
      for (const side of [-1, 1]) {
        lights.push({
          p: v(side * 24, y - (Math.sign(y) * h) / 2, z),
          w: 2,
          h: 1.5,
          d: d * 0.92,
          colors: cyan,
        })
      }
  }
  return { blocks, lights }
}

const axes = ['x', 'y', 'z']
const quarters = [
  [-1, -1],
  [-1, 1],
  [1, 1],
  [1, -1],
]
function visibleFaces(block, camera, project, faces) {
  const { p, w, h, d, colors } = block
  const half = [w / 2, h / 2, d / 2]
  for (let i = 0; i < 3; i++) {
    const axis = axes[i]
    const diff = camera.position[axis] - p[axis]
    if (Math.abs(diff) <= half[i]) continue
    const j = (i + 1) % 3,
      k = (i + 2) % 3
    const corners = quarters.map(([a, b]) => {
      const q = p.clone()
      q[axis] += Math.sign(diff) * half[i]
      q[axes[j]] += a * half[j]
      q[axes[k]] += b * half[k]
      return { q, ...project(q) }
    })
    const poly = []
    for (let n = 0; n < 4; n++) {
      const a = corners[n],
        b = corners[(n + 1) % 4]
      if (a.front) poly.push(a)
      if (a.front !== b.front) {
        const t = (camera.near - a.depth) / (b.depth - a.depth)
        poly.push(project(a.q.clone().lerp(b.q, t)))
      }
    }
    if (poly.length < 3) continue
    const dep = poly.reduce((sum, a) => sum + a.depth, 0) / poly.length
    faces.push({ poly, dep, tint: Array.isArray(colors) ? colors[i] : colors })
  }
}

export function lightView(ctx, g, project) {
  const planet = picture('world_saturn'),
    stars = picture('world_galaxy')
  const rock = picture('world_rock1')
  const rand = random(8211)
  const belt = Array.from({ length: 850 }, () =>
    v((rand() - 0.5) * 5600, -120 + rand() * 70, (rand() - 0.5) * 4500),
  )
  const { blocks, lights } = buildHull()
  const pickups = contacts.map((c, i) => payloadModel(i))
  const guards = g.sentries.map(() => sentry())
  let fit, portrait
  return function draw(w, h, body, camera, carrier, time, inspect) {
    ctx.fillStyle = '#040d1c'
    ctx.fillRect(0, 0, w, h)
    if (stars.naturalWidth) ctx.drawImage(stars, 0, 0, w, h)
    const site = project(camera.position.clone().add(v(-5680, 650, -10000)))
    if (site.front && planet.naturalWidth) {
      const r = site.scale * 6000
      ctx.drawImage(planet, site.x - r, site.y - r, 2 * r, 2 * r)
    }
    ctx.fillStyle = '#abc8df88'
    for (const p of belt) {
      const a = project(p)
      if (a.front) ctx.fillRect(a.x, a.y, 1.2, 1.2)
    }
    if (fit !== carrier) {
      if (fit) blocks.pop()
      portrait = null
      fit = carrier
      const hull = new Box3().setFromObject(carrier, true)
      const size = hull.getSize(v())
      blocks.push({ p: hull.getCenter(v()), w: size.x, h: size.y, d: size.z, colors: steel })
    }
    if (inspect) {
      // The full carrier has many more triangles than a fighter. Cache its
      // static deck portrait on browsers that have no accelerated renderer.
      if (!portrait || portrait.width !== w || portrait.height !== h) {
        portrait = document.createElement('canvas')
        portrait.width = w
        portrait.height = h
        paint(portrait.getContext('2d'), carrier, camera)
      }
      ctx.drawImage(portrait, 0, 0)
      return
    }
    const faces = []
    for (const part of blocks) visibleFaces(part, camera, project, faces)
    if (g.taken(contacts[1])) for (const part of lights) visibleFaces(part, camera, project, faces)
    for (const piece of g.sector.ice) {
      const p = project(piece.p)
      if (p.front) faces.push({ rock: p, r: piece.r * p.scale, dep: p.depth })
    }
    for (const [i, item] of [...contacts, ...g.sentries].entries()) {
      if (g.taken(item) || item.hp === 0) continue
      const a = project(item.p)
      if (!a.front || a.depth < 8) continue
      const model = pickups[i] || guards[i - contacts.length]
      model.position.copy(item.p)
      model.rotation.set(0.14, time * 0.28 + i, 0.18)
      faces.push({ model, dep: a.depth })
    }
    for (const entry of faces.sort((a, b) => b.dep - a.dep)) {
      if (entry.rock) {
        const { rock: p, r } = entry
        if (rock.naturalWidth) ctx.drawImage(rock, p.x - r, p.y - r, 2 * r, 2 * r)
      } else if (entry.model) paint(ctx, entry.model, camera)
      else {
        const { poly, tint } = entry
        ctx.fillStyle = tint
        ctx.lineWidth = 0.8
        ctx.strokeStyle = '#95bad541'
        ctx.beginPath()
        for (const p of poly) ctx.lineTo(p.x, p.y)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
      }
    }
    for (const shot of g.shots) {
      const a = project(shot.p),
        b = project(shot.p.clone().addScaledVector(shot.v, -0.025))
      if (!a.front || !b.front) continue
      ctx.strokeStyle = shot.enemy ? '#ff7249' : '#9ffeff'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.stroke()
    }
    if (body.visible) paint(ctx, body, camera)
  }
}
