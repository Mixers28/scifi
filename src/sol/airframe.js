// Append-only positions in a saved six-digit kit. Saves never supply flight
// performance or combat values. Changing a library plan leaves embarked copies alone.
export const validName = (name) =>
  typeof name === 'string' &&
  name.length <= 18 &&
  /^[\p{L}\p{N}][\p{L}\p{N} ._'\-]*$/u.test(name) &&
  name.trim() === name
export const maxDesigns = 12
export const maxFlights = 6
export const isCraft = (c) =>
  c && validName(c.name) && typeof c.kit === 'string' && /^[0-2]{5}[0-5]$/.test(c.kit)
export const design = ({ name, kit }) => ({ name, kit })
export const copyWing = (list) => list.map((c) => ({ ...design(c), n: c.n }))
export const berths = (kit) => (kit[0] === '2' ? 2 : 1)
export const occupied = (list) => list.reduce((n, f) => n + berths(f.kit) * f.n, 0)
export const designIndex = (list, c) => list.findIndex((d) => d.name.toUpperCase() === c.name.toUpperCase())
export const validLibrary = (list, limit = maxDesigns) =>
  Array.isArray(list) &&
  list.length <= limit &&
  list.every((c, i) => isCraft(c) && designIndex(list, c) === i)
export const validWing = (list) =>
  validLibrary(list, maxFlights) &&
  list.every((f) => Number.isInteger(f.n) && f.n > 0) &&
  occupied(list) <= 16
export function saveCraft(s, c) {
  if (!isCraft(c)) return null
  const list = (s.hangar ??= [])
  const index = designIndex(list, c)
  if (index < 0 && list.length >= maxDesigns) return null
  list[index < 0 ? list.length : index] = design(c)
  return { name: c.name }
}
export function forgetCraft(s, i) {
  if (!Number.isInteger(i) || !s.hangar?.[i]) return null
  const [deleted] = s.hangar.splice(i, 1)
  if (!s.hangar.length) delete s.hangar
  return { deleted }
}

export const airframes = [
  { name: 'Interceptor', hp: 54, speed: 438, force: 930, size: 7.2, power: 0.92 },
  { name: 'Fighter', hp: 80, speed: 360, force: 735, size: 8.8, power: 1.15 },
  { name: 'Gunship', hp: 142, speed: 293, force: 550, size: 12.6, power: 1.94 },
]
export const wingShapes = ['Swept', 'Delta', 'Split tail']
export const weapons = [
  { name: 'Autocannon', damage: 8, ammo: 14, interval: 0.32, range: 208, service: 2.5 },
  { name: 'Railgun', damage: 26, ammo: 5, interval: 1.12, range: 302, service: 3.6 },
  { name: 'Torpedoes', damage: 48, ammo: 3, interval: 1.74, range: 360, service: 4.25 },
]
export const drives = ['Vector', 'Sprint', 'Armored']
export const fittings = ['Repair rig', 'Ablative plates', 'Extra magazine']
export const colors = [
  ['Rescue orange', '#ff733d'],
  ['Glacier', '#39d9ff'],
  ['Signal yellow', '#ffcd44'],
  ['Jade', '#43e1ac'],
  ['Violet', '#b797ff'],
  ['Crimson', '#ff4462'],
]
export const presets = [
  { name: 'Shrike', kit: '000101' },
  { name: 'Peregrine', kit: '111020' },
  { name: 'Osprey', kit: '222212' },
]
export function performanceOf(kit) {
  const [frame, wing, gun, drive, aux, paint] = [...kit].map(Number)
  const body = airframes[frame],
    weapon = weapons[gun]
  const hp = Math.round(body.hp * [1, 1.15, 0.96][wing] * [1, 0.93, 1.24][drive] * (aux === 1 ? 1.38 : 1))
  const speed = Math.round(body.speed * [1.09, 0.94, 1][wing] * [1, 1.24, 0.9][drive] * [1, 0.9, 0.96][aux])
  const force = Math.round(
    body.force * [1, 0.96, 1.25][wing] * [1.23, 0.98, 0.89][drive] * (aux === 1 ? 0.91 : 1),
  )
  const damage = Math.round(body.power * weapon.damage)
  const ammo = weapon.ammo + (aux === 2 ? Math.ceil(weapon.ammo * 0.45) : 0)
  const repair = body.hp * (aux === 0 ? 0.63 : 0.3)
  const service = weapon.service * (aux === 2 ? 1.28 : 1) * (frame === 2 ? 1.14 : 1)
  return {
    frame,
    wing,
    gun,
    drive,
    aux,
    paint,
    hp,
    speed,
    force,
    damage,
    ammo,
    repair,
    service,
    range: weapon.range,
    interval: weapon.interval,
    size: body.size,
    cost: berths(kit),
    color: colors[paint][1],
  }
}
