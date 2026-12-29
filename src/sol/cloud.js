// The Pages and offline builds never talk to a save server. On the signed-in
// game origin each slot has its own optimistic revision and durable outbox.
import { readSave } from './campaign.js'

export const cloudOrigin = 'https://orbital-vanguard-save.regal-frog-1906.chatgpt.site'
export const gameOrigin = 'https://mixers28.github.io'
export const slotNames = ['campaign', 'workshop']
const validSlot = (slot) => slotNames.includes(slot)
const canonical = (raw) => {
  const state = typeof raw === 'string' && readSave(raw)
  if (!state) throw Error('This checkpoint cannot be read by this version.')
  return JSON.stringify(state)
}
export function packProfiles(data) {
  const profiles = {}
  for (const key of slotNames) if (data[key]) profiles[key] = JSON.parse(canonical(data[key]))
  return JSON.stringify({ format: 'ov-fleet-1', profiles })
}
export function readProfiles(text) {
  if (typeof text !== 'string' || text.length > 524288) throw Error('Invalid file size')
  const input = JSON.parse(text)
  if (input?.format !== 'ov-fleet-1' || !input.profiles) throw Error('Invalid file')
  const result = {}
  for (const key of slotNames) {
    if (Object.hasOwn(input.profiles, key)) result[key] = canonical(JSON.stringify(input.profiles[key]))
  }
  if (!Object.keys(result).length) throw Error('No saves in this file')
  return result
}
function record(row, key) {
  if (
    row?.slot !== key ||
    !validSlot(key) ||
    !Number.isSafeInteger(row.revision) ||
    row.revision < 1 ||
    !Number.isSafeInteger(row.updated)
  )
    throw Error('Invalid server response.')
  return { revision: row.revision, updated: row.updated, payload: canonical(row.payload) }
}
function records(bundle) {
  if (
    !/^[0-9a-f]{64}$/.test(bundle?.account) ||
    !Array.isArray(bundle.records) ||
    bundle.records.length > 2
  )
    throw Error('Sign in again to load your saves.')
  const found = {}
  for (const row of bundle.records) {
    if (!row || !validSlot(row.slot) || found[row.slot]) throw Error('Invalid slot.')
    found[row.slot] = record(row, row.slot)
  }
  return found
}
export async function requestSaves(input) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 16000)
  try {
    const body = input && JSON.stringify(input)
    const response = await fetch('/api/saves', {
      method: input ? 'POST' : 'GET',
      credentials: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
      signal: controller.signal,
      ...(input
        ? {
            headers: { 'Content-Type': 'application/json' },
            body,
            keepalive: new Blob([body]).size < 55000,
          }
        : {}),
    })
    if (response.status === 401 || response.status === 403)
      throw Error('Sign in again to sync this account.')
    if (response.status === 413 || response.status === 422)
      throw Error('Save rejected. Export a backup and check your game version.')
    if (!response.ok && response.status !== 409) throw Error('No connection. Your changes are queued.')
    return await response.json()
  } finally {
    clearTimeout(timer)
  }
}

export class CloudSaves {
  constructor(api = requestSaves, storage) {
    this.api = api
    this.storage = storage
    this.slots = {}
    this.onchange = () => {}
    this.error = ''
    this.delay = 3000
  }
  key(slot) {
    return 'ov-outbox-v1/' + this.account + '/' + slot
  }
  restore(slot) {
    let pending
    try {
      pending = this.storage?.getItem(this.key(slot))
    } catch {
      return
    }
    if (!pending) return
    const { revision, payload } = JSON.parse(pending)
    if (!Number.isSafeInteger(revision) || revision < 0) throw Error('Unreadable local outbox')
    return { revision, payload: canonical(payload) }
  }
  // Do not remove a newer pending write from a second tab.
  persist(slot) {
    const state = this.slots[slot]
    try {
      const key = this.key(slot)
      if (!this.storage) throw Error()
      if (state.dirty) {
        const next = JSON.stringify({ revision: state.revision, payload: state.payload })
        this.storage.setItem(key, next)
        state.outbox = next
      } else if (this.storage.getItem(key) === state.outbox) this.storage.removeItem(key)
      state.volatile = false
    } catch {
      state.volatile = state.dirty
    }
  }
  async start() {
    const bundle = await this.api()
    const data = records(bundle)
    this.account = bundle.account
    for (const slot of slotNames) {
      const remote = data[slot] || { revision: 0, payload: null, updated: 0 }
      const pending = this.restore(slot)
      const local = !!pending && pending.payload !== remote.payload
      this.slots[slot] = {
        ...remote,
        ...(local ? pending : {}),
        dirty: local,
        busy: false,
        volatile: false,
        outbox: pending && JSON.stringify(pending),
        conflict: local && pending.revision !== remote.revision ? remote : null,
      }
    }
    this.resume()
    return this
  }
  read(slot) {
    return this.slots[slot].payload
  }
  save(slot, state) {
    const row = this.slots[slot]
    const payload = canonical(JSON.stringify(state))
    if (row.payload === payload) return
    row.payload = payload
    row.dirty = true
    this.persist(slot)
    this.onchange()
    return this.flush(slot)
  }
  schedule() {
    if (this.retry) return
    this.retry = setTimeout(() => {
      this.retry = null
      if (this.error) this.refresh()
      else this.resume()
    }, this.delay)
    this.retry.unref?.()
    this.delay = Math.min(60000, this.delay * 2)
  }
  flush(slot) {
    const row = this.slots[slot]
    if (row.busy) return row.sending
    if (row.conflict || !row.dirty) return
    row.busy = true
    row.sending = this.upload(slot, row)
    return row.sending
  }
  async upload(slot, row) {
    try {
      while (row.dirty && !row.conflict) {
        const { payload, revision } = row
        const result = await this.api({ account: this.account, slot, revision, payload })
        if (Object.hasOwn(result, 'current')) {
          row.conflict = record(result.current, slot)
          break
        }
        const saved = record(result, slot)
        if (saved.revision <= revision || saved.payload !== payload) throw Error('Unexpected save response')
        row.revision = saved.revision
        row.updated = saved.updated
        row.dirty = row.payload !== payload
        this.persist(slot)
        row.error = ''
        this.delay = 3000
      }
    } catch (e) {
      row.error = e.message
      this.schedule()
    } finally {
      row.busy = false
      this.onchange()
    }
  }
  resume() {
    clearTimeout(this.retry)
    this.retry = null
    return Promise.all(
      slotNames.map((k) => {
        this.persist(k)
        return this.flush(k)
      }),
    )
  }
  async refresh() {
    if (this.checking) return
    this.checking = true
    try {
      const bundle = await this.api()
      if (bundle.account !== this.account)
        throw Error('Account changed. Sign back in to the original account.')
      const data = records(bundle)
      this.error = ''
      this.delay = 3000
      for (const slot of slotNames) {
        const local = this.slots[slot],
          latest = data[slot]
        if (!latest || latest.revision <= local.revision || local.busy) continue
        if (latest.payload === local.payload) {
          Object.assign(local, latest, { conflict: null, dirty: false, error: '' })
          this.persist(slot)
        } else local.conflict = latest
      }
      await this.resume()
    } catch (e) {
      this.error = e.message
      this.schedule()
    } finally {
      this.checking = false
      this.onchange()
    }
  }
  resolve(slot, choice, expected) {
    const state = this.slots[slot]
    const other = state.conflict
    if (!other || other.revision !== expected || !['local', 'remote'].includes(choice)) return false
    if (choice === 'remote') state.payload = other.payload
    state.revision = other.revision
    state.updated = other.updated
    state.dirty = state.payload !== other.payload && state.payload != null
    state.conflict = null
    state.error = ''
    this.persist(slot)
    this.onchange()
    this.flush(slot)
    return true
  }
  get status() {
    const all = Object.values(this.slots)
    if (all.some((r) => r.conflict)) return 'Review saves'
    if (all.some((r) => r.volatile && r.dirty)) return 'Keep tab open'
    if (this.error || all.some((r) => r.error)) return 'Sync paused'
    if (all.some((r) => r.dirty)) return 'Saving…'
    return 'Cloud saved'
  }
}
