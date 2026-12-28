import * as T from 'three'
import { gunSeats, extraSeats, anchors } from './fittings.js'
import { parts as inventory } from './yard.js'
import { structure } from './grid.js'
import { travelFor } from './construction.js'

// These are the same transform groups used in the GLB fleet. Modules keep
// their assembled coordinates for the normal view and for determining where
// to draw each exploded guide. The remaining small fittings form a fixed frame.
function geometryCenter(node) {
  const box = new T.Box3()
  for (const mesh of node.children) {
    if (!mesh.isMesh || !mesh.material?.vertexColors) continue
    mesh.geometry.computeBoundingBox()
    box.union(mesh.geometry.boundingBox)
  }
  return box.getCenter(new T.Vector3())
}

function spread(kind, center, i) {
  const { x, z } = center
  const side = Math.sign(z)
  const point = (u, y, v) => new T.Vector3(u, y, v)
  switch (kind) {
    case 'Deck battery':
      return point(-12, 24, 0)
    case 'Service collar':
      return point(x * 0.38, -24, 0)
    case 'Primary truss':
      return point(0, -14, 0)
    case 'Forward sensors':
      return point(-37, 0, 0)
    case 'Photovoltaic wings':
      return point(0.36 * x, -18, 0)
    case 'Pressure module':
      if (Math.abs(z) > 6) return point(0.4 * x, 4, side * 16)
      return point(0.55 * x, 12, 0)
    case 'Engine cluster':
      return point(38, 1, Math.abs(z) > 5 ? side * 17 : 0)
    case 'Docking collar':
      return point(0.49 * x, -5, 0)
    case 'Habitat ring':
      return point(0, 0, 0)
    case 'Command deck':
      return point(x * 0.56, 22, 0)
    default:
      return point(0, i === 3 ? -19 : 0, 0)
  }
}
const descriptions = {
  'Primary truss': 'The central frame carries thrust from the engines to the outer modules.',
  'Forward sensors': 'Radar and optical trackers measure motion so the guns can lead a moving target.',
  'Photovoltaic wings': 'Folding arrays supply power to the carrier and charge drones between sorties.',
  'Docking collar': 'The collar mates the carrier to visiting craft and replacement modules.',
  'Engine cluster':
    'The main engines provide thrust. The ship turns for a braking burn, then coasts when the engines cut out.',
  'Command deck': 'The flight team manages drone launches, fire control and rendezvous here.',
  'Habitat ring':
    'The crew lives in a rotating ring. Bearings let it spin independently of the docking spine.',
}
export function assemblyLabel(kind, number, index, count) {
  const label = kind + (count > 1 ? ' ' + String(number).padStart(2, '0') : '')
  let caption = descriptions[kind]
  if (kind === 'Pressure module') {
    const purpose = [
      ['operations', 'systems', 'bay', 'bay', 'systems'],
      ['operations', 'bay', 'bay', 'side', 'side'],
      ['operations', 'bay', 'systems', 'bay', 'systems', 'side', 'side'],
      ['operations', 'systems', 'bay', 'bay', 'systems', 'bay', 'bay', 'systems', 'bay'],
    ][index]?.[number - 1]
    caption = {
      operations:
        index === 3
          ? 'An autonomous flight computer coordinates the carrier without an onboard crew.'
          : 'The forward module houses navigation, communications and emergency controls.',
      systems: 'Power converters, cooling pumps and battery banks supply the adjacent bays.',
      bay: 'A sealed drone bay protects the launch racks and the equipment used to rearm returning craft.',
      side: 'An auxiliary bay carries repair equipment and supplies outside the main hull.',
    }[purpose]
  }
  if (index === 3 && kind === 'Command deck')
    caption =
      'A hardened communications relay receives remote instructions and coordinates autonomous flights.'
  return { label, caption }
}
export function assembly(ship, index, camera, fit) {
  const groups = ship.children.filter((node) => node.isGroup && node.name)
  const parts = groups.map((node) => {
    const kind = node.name.replace(/ \d+$/, '')
    const center = geometryCenter(node)
    const item = node.userData.item
    const offset = item
      ? new T.Vector3(...node.userData.cell).multiplyScalar(node.userData.step * 0.58)
      : spread(kind, center, index)
    const num = Number(node.name.split(' ').pop())
    const count = groups.filter((n) => n.name.startsWith(kind + ' ')).length
    const socket = node.userData.socket
    const chosen = item ? structure[item] || inventory[item] : fit && inventory[fit[socket]]
    const label = assemblyLabel(kind, num, index, count)
    if (chosen) {
      label.label = chosen.name + (count > 1 ? ' ' + String(num).padStart(2, '0') : '')
      label.caption = chosen.text
    }
    return { node, center, offset, ...label, kind, socket }
  })
  const frame = ship.children.filter((node) => !groups.includes(node))
  const lines = new T.Group()
  ship.add(lines)
  for (const p of parts) {
    const geometry = new T.BufferGeometry().setFromPoints([new T.Vector3(), p.offset])
    const guide = new T.Line(
      geometry,
      new T.LineDashedMaterial({
        color: 0x9ad4f7,
        dashSize: 1.55,
        gapSize: 1.48,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
      }),
    )
    guide.position.copy(p.center)
    guide.computeLineDistances()
    lines.add(guide)
  }
  const raycaster = new T.Raycaster()
  let selected = 0,
    amount = -1,
    solo = false
  let motion = 0,
    progress = null
  function pose(a, part, isolate, dock) {
    const t = dock?.build ?? null
    const updating = amount !== a || solo !== isolate || motion !== (dock?.slide || 0) || progress !== t
    progress = t
    motion = dock?.slide || 0
    selected = part
    solo = isolate
    amount = a
    lines.visible = (a > 0 || t != null) && !solo
    for (const node of frame) node.visible = !solo
    for (const [i, p] of parts.entries()) {
      const focus = t != null ? false : dock ? p.socket === dock.slot : i === selected
      p.node.visible = focus || !solo
      const offset = t != null ? travelFor(p, t) : a + (focus ? motion : 0)
      p.node.position.copy(p.offset).multiplyScalar(offset)
      const guide = lines.children[i]
      guide.visible = offset > 0.006
      guide.scale.setScalar(t != null ? offset : a)
      guide.material.color.setHex(focus ? 0xff913d : 0x9ad4f7)
      for (const mesh of p.node.children) {
        if (mesh.material?.emissive)
          mesh.material.emissive.setHex(
            dock
              ? focus
                ? motion > 0.15
                  ? 0x175369
                  : 0x502108
                : 0
              : a > 0 && focus && !solo
                ? 0x9f4d15
                : 0,
          )
      }
    }
    return updating
  }
  function pick(x, y) {
    raycaster.setFromCamera({ x: x * 2 - 1, y: 1 - y * 2 }, camera)
    const hits = raycaster.intersectObjects(groups, true)
    for (const hit of hits) {
      if (!hit.object.isMesh) continue
      const i = groups.indexOf(hit.object.parent)
      if (i >= 0 && parts[i].node.visible) return i
    }
    return -1
  }
  function pin() {
    const part = parts[selected]
    const projected = part.center.clone().add(part.node.position).project(camera)
    return { x: (1 + projected.x) * 0.5, y: (1 - projected.y) * 0.5 }
  }
  // Find each leader's closest physical vertex once per configuration. Array
  // booms, reactor pods and radiators all extend to different radii.
  let pins
  function hardpoints() {
    const result = []
    for (const [k, xyz] of Object.entries({
      ...anchors[index],
      gun: gunSeats[index],
      extra: [extraSeats[index], -6, 0],
    })) {
      const target = new T.Vector3(...xyz)
      if (k === 'extra' && fit?.extra === 'ring') target.y = -14
      if (k === 'power' && fit?.power === 'slim') target.z *= 0.74
      if (k === 'power' && !fit?.power) target.set(target.x, 0, 5)
      let nearest = Infinity,
        node
      const point = target.clone(),
        candidate = new T.Vector3()
      for (const part of parts) {
        if (part.socket !== k) continue
        for (const m of part.node.children) {
          if (!m.isMesh || !m.material.vertexColors) continue
          const attr = m.geometry.attributes.position
          for (let j = 0; j < attr.count; j++) {
            candidate.fromBufferAttribute(attr, j)
            const d = candidate.distanceToSquared(target)
            if (d < nearest) {
              nearest = d
              node = part.node
              point.copy(candidate)
            }
          }
        }
      }
      result.push({ k, point, node })
    }
    return result
  }
  function projectPins() {
    const points = {}
    pins ??= hardpoints()
    for (const { k, point, node } of pins) {
      const anchor = point.clone()
      if (node) anchor.add(node.position)
      anchor.project(camera)
      points[k] = { x: (1 + anchor.x) / 2, y: (1 - anchor.y) / 2 }
    }
    return points
  }
  return { parts, pose, pick, pin, projectPins }
}
