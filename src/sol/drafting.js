// One transactional draft for mouse, touch, keyboard and the compact game.
// The draft is never a member of the campaign until the player builds it.
import {
  coreId,
  positionId,
  gridFit,
  decode,
  atCell,
  available,
  editGrid,
  completeGrid,
  clearLanes,
  slotsById,
  supports,
  cellMap,
  adjacent,
  limit,
} from './grid.js'
import { gridBus } from './balance.js'
import { parts, newGrid, fitFor, order, hardware, profile, sameFit } from './yard.js'

export const categories = {
  structure: 'Hull',
  gun: 'Weapons',
  engine: 'Engines',
  bay: 'Drone bays',
  power: 'Power',
  extra: 'Utility',
}
const boot = { active: coreId, tool: 'truss', mirror: false, move: false }
export class Draft {
  constructor(s, seed = {}) {
    this.s = s
    this.id = seed.id ?? null
    this.original = this.id === null ? newGrid(s) : fitFor(s, this.id)
    this.undo = seed.undo?.slice() || []
    this.redo = seed.redo?.slice() || []
    this.read({ fit: seed.fit || this.original, ...boot, ...seed.cursor })
    if (seed.equip && slotsById[seed.equip]) this.brush(seed.equip)
  }
  read({ fit, tool, active, mirror, move, host }) {
    this.fit = { ...fit }
    this.cells = decode(fit.grid)
    this.lookup = cellMap(this.cells)
    this.risks = supports(this.cells)
    this.active = this.lookup.has(active) ? active : coreId
    this.tool = tool
    this.mirror = mirror
    this.move = move
    if (this.move && this.lookup.has(host)) this.host = host
    this.update()
  }
  get selection() {
    return this.lookup.get(this.active)
  }
  // During a move the active part stays selected. Picking a different
  // module only changes which set of sockets is offered.
  set move(value) {
    this.moving = !!value && this.active !== coreId
    this.host = this.active
  }
  get move() {
    return this.moving
  }
  get anchor() {
    return this.lookup.get(this.host)
  }
  get item() {
    return this.move ? this.selection.k : this.tool
  }
  get kind() {
    return slotsById[this.tool]
  }
  get full() {
    return this.cells.length === limit && !this.move
  }
  get ports() {
    return this.full ? [] : available(this.cells, this.anchor)
  }
  get neighbors() {
    return adjacent(this.lookup, this.anchor)
  }
  get dirty() {
    return !sameFit(this.original, this.fit)
  }
  get snap() {
    return { active: this.active, tool: this.tool, mirror: this.mirror, move: this.move, host: this.host }
  }
  get seed() {
    return { id: this.id, fit: { ...this.fit }, cursor: this.snap, undo: this.undo, redo: this.redo }
  }
  snapshot() {
    return { fit: { ...this.fit }, ...this.snap }
  }
  update() {
    this.bill = order(this.s, this.id, this.fit)
    this.stats = profile(this.s, this.fit)
    this.model = hardware(this.s, this.fit)
  }
  remember() {
    if (this.undo.length >= 80) this.undo.shift()
    this.undo.push(this.snapshot())
    this.redo = []
  }
  back(forward = false) {
    const [source, target] = forward ? [this.redo, this.undo] : [this.undo, this.redo]
    if (!source.length) return
    target.push(this.snapshot())
    this.read(source.pop())
  }
  load(fit, active = coreId) {
    if (!fit) return 'Invalid design'
    if (!sameFit(fit, this.fit)) this.remember()
    this.read({ fit, ...this.snap, active, move: false })
    return ''
  }
  brush(k) {
    this.tool = k
    this.move = false
  }
  select(id, keep = this.move) {
    if (!this.lookup.has(id)) return
    if (keep) {
      this.host = id
      return
    }
    this.active = id
    this.move = false
  }
  try(action, fields = {}) {
    return editGrid(this.cells, { action, at: this.active, mirror: this.mirror, ...fields })
  }
  commit(change) {
    if (change.error) return change.error
    const { cells } = change
    let { active } = change
    if (!active || !atCell(cells, active)) {
      const neighbor = this.neighbors.find((c) => c && atCell(cells, positionId(c)))
      active = neighbor ? positionId(neighbor) : coreId
    }
    return this.load(gridFit(this.fit, cells), active)
  }
  edit(action, fields = {}) {
    if (action === 'fit' || action === 'align') {
      const next =
        action === 'fit'
          ? completeGrid(this.cells, (cells) => {
              const { draw, supply } = gridBus(cells, parts)
              return draw > supply
            })
          : clearLanes(this.cells)
      const nextFit = gridFit(this.fit, next)
      if (nextFit?.grid === this.fit.grid)
        return action === 'align'
          ? 'Move a blocked module to open a clear lane'
          : this.cells.length === limit
            ? 'No room for more parts'
            : 'No missing systems with free ports'
      return this.load(nextFit, this.active)
    }
    return this.commit(this.try(action, fields))
  }
  turn(d) {
    const current = this.selection.d
    const next = d === 'roll' ? (current + 6) % 24 : (d ?? (current + 1) % 6) + current - (current % 6)
    return this.edit('rotate', { d: next })
  }
  candidate(target, move = this.move, at = this.active) {
    return this.try(move ? 'move' : 'add', { target, kind: this.tool, at })
  }
  preview(change) {
    if (change.error) return { error: change.error }
    const before = this.bill,
      after = order(this.s, this.id, gridFit(this.fit, change.cells))
    const issue = after.issues.find(
      (item) => !before.issues.some((i) => item.reason === i.reason && item.at === i.at),
    )
    return {
      warning: issue?.reason,
      alloy: after.alloy - before.alloy + before.refund - after.refund,
      cores: after.cores - before.cores,
      power: after.supply - after.draw - before.supply + before.draw,
    }
  }
  snapTo(target) {
    return this.commit(this.candidate(target))
  }
  step(d) {
    const next = this.neighbors[d]
    if (next) {
      this.select(positionId(next))
      return ''
    }
    if (this.full) return '48 parts · Swap or remove a module first'
    const port = this.ports.find((p) => p.d === d)
    return port ? this.snapTo(port) : 'Hull boundary'
  }
}
