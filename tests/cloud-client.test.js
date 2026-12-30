import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CloudSaves, packProfiles, readProfiles } from '../src/sol/cloud.js'
import { act, readSave } from '../src/sol/campaign.js'
import { assigned, airStatus } from '../src/sol/airCondition.js'
import { testDB } from './cloud-db.js'
import worker from '../cloud/worker.js'
const profile = (name) =>
  JSON.parse(readFileSync(new URL('../examples/recovery/' + name + '.json', import.meta.url)))
const storage = () => {
  const items = new Map()
  return {
    getItem: (k) => items.get(k) || null,
    setItem: (k, v) => items.set(k, v),
    removeItem: (k) => items.delete(k),
    items,
  }
}
function api(t, identity = 'test-user') {
  const DB = testDB()
  t.after(() => DB.close())
  const origin = 'https://game.invalid'
  return async (data) => {
    const req = new Request(origin + '/api/saves', {
      method: data ? 'POST' : 'GET',
      headers: { origin, 'content-type': 'application/json', 'oai-authenticated-user-id': identity },
      body: data && JSON.stringify(data),
    })
    const response = await worker.fetch(req, { DB })
    return response.json()
  }
}
test('a second device starts with the damaged fleet plus the independent workshop designs', async (t) => {
  const server = api(t)
  const first = await new CloudSaves(server, storage()).start()
  first.save('campaign', profile('adrift'))
  first.save('workshop', profile('fixed'))
  await Promise.all(Object.values(first.slots).map((r) => r.sending))
  assert.equal(first.status, 'Cloud saved')
  const phone = await new CloudSaves(server, storage()).start()
  assert.deepEqual(JSON.parse(phone.read('campaign')), profile('adrift'))
  assert.deepEqual(JSON.parse(phone.read('workshop')), profile('fixed'))
  phone.save('campaign', profile('patched'))
  await Promise.all(Object.values(phone.slots).map((r) => r.sending))
  await first.refresh()
  assert.equal(first.status, 'Review saves')
  assert.equal(first.resolve('campaign', 'remote', 2), true)
  assert.deepEqual(JSON.parse(first.read('campaign')), profile('patched'))
})
test('competing changes stop at a conflict until a specific version is chosen', async (t) => {
  const server = api(t)
  const a = await new CloudSaves(server, storage()).start()
  const b = await new CloudSaves(server, storage()).start()
  a.save('campaign', profile('adrift'))
  await Promise.all(Object.values(a.slots).map((r) => r.sending))
  b.save('campaign', profile('patched'))
  await Promise.all(Object.values(b.slots).map((r) => r.sending))
  assert.equal(b.status, 'Review saves')
  assert.equal(b.resolve('campaign', 'local', 2), false)
  a.save('campaign', profile('berthed'))
  await Promise.all(Object.values(a.slots).map((r) => r.sending))
  b.resolve('campaign', 'local', 1)
  await Promise.all(Object.values(b.slots).map((r) => r.sending))
  assert.equal(b.status, 'Review saves')
  assert.equal(b.slots.campaign.conflict.revision, 2)
  b.resolve('campaign', 'local', 2)
  await Promise.all(Object.values(b.slots).map((r) => r.sending))
  const c = await new CloudSaves(server, storage()).start()
  assert.deepEqual(JSON.parse(c.read('campaign')), profile('patched'))
})
test('a failed upload survives reload and never replays into a different account', async (t) => {
  const server = api(t),
    store = storage()
  const offline = async (data) => {
    if (data) throw Error('offline')
    return server()
  }
  const pc = await new CloudSaves(offline, store).start()
  pc.save('campaign', profile('fixed'))
  await Promise.all(Object.values(pc.slots).map((r) => r.sending))
  clearTimeout(pc.retry)
  assert.equal(pc.status, 'Sync paused')
  assert.equal(store.items.size, 1)
  const other = await new CloudSaves(api(t, 'another-player'), store).start()
  assert.equal(other.read('campaign'), null)
  const resumed = await new CloudSaves(server, store).start()
  await Promise.all(Object.values(resumed.slots).map((r) => r.sending))
  assert.equal(resumed.status, 'Cloud saved')
  assert.equal(store.items.size, 0)
  const phone = await new CloudSaves(server, storage()).start()
  assert.deepEqual(JSON.parse(phone.read('campaign')), profile('fixed'))
})
test('outbox coalesces rapid edits behind the acknowledged revision', async (t) => {
  const server = api(t)
  const writes = []
  const pc = await new CloudSaves((input) => {
    if (input) writes.push(input)
    return server(input)
  }, storage()).start()
  for (const name of ['adrift', 'patched', 'berthed', 'fixed']) pc.save('campaign', profile(name))
  await Promise.all(Object.values(pc.slots).map((r) => r.sending))
  assert.deepEqual(
    writes.map((x) => x.revision),
    [0, 1],
  )
  assert.deepEqual(JSON.parse((await server()).records[0].payload), profile('fixed'))
})
test('invalid transfers are rejected before either slot changes', () => {
  const both = { campaign: JSON.stringify(profile('adrift')), workshop: JSON.stringify(profile('after')) }
  const input = packProfiles(both)
  assert.deepEqual(JSON.parse(readProfiles(input).campaign), profile('adrift'))
  const broken = JSON.parse(input)
  broken.profiles.workshop.yard = { ships: [] }
  broken.profiles.workshop.version = 3
  assert.throws(() => readProfiles(JSON.stringify(broken)))
  assert.throws(() => readProfiles('{}'))
  assert.throws(() => readProfiles('x'.repeat(524289)))
})

test('returning after an interrupted read checks again and preserves unsent edits on conflict', async (t) => {
  const server = api(t),
    local = storage()
  let offline = false
  const first = await new CloudSaves(
    (input) => (offline ? Promise.reject(Error('offline')) : server(input)),
    local,
  ).start()
  const second = await new CloudSaves(server, storage()).start()
  offline = true
  await first.refresh()
  assert(first.retry)
  assert.equal(first.status, 'Sync paused')
  await first.save('workshop', profile('patched'))
  await second.save('workshop', profile('fixed'))
  offline = false
  await first.refresh()
  assert.equal(first.status, 'Review saves')
  assert.equal(first.slots.workshop.dirty, true)
  assert.equal(local.items.size, 1)
  const reopened = await new CloudSaves(server, local).start()
  assert.equal(reopened.status, 'Review saves')
  assert.deepEqual(JSON.parse(reopened.read('workshop')), profile('patched'))
  assert.equal(reopened.resolve('workshop', 'remote', 1), true)
  assert.deepEqual(JSON.parse(reopened.read('workshop')), profile('fixed'))
  assert.equal(local.items.size, 0)
})
test('a lost acknowledgment can be reconciled by reading without a second upload', async (t) => {
  const server = api(t),
    local = storage()
  let writes = 0
  const first = await new CloudSaves(async (input) => {
    if (!input) return server()
    writes++
    await server(input)
    throw Error('interrupted')
  }, local).start()
  await first.save('campaign', profile('fixed'))
  assert.equal(first.status, 'Sync paused')
  await first.refresh()
  assert.equal(first.status, 'Cloud saved')
  assert.equal(writes, 1)
  assert.equal(first.slots.campaign.revision, 1)
  assert.equal(local.items.size, 0)
})

test('A desktop checkpoint, mobile replacement and second desktop session share fighter damage and salvage costs', async (t) => {
  const server = api(t)
  const first = await new CloudSaves(server, storage()).start()
  const state = readSave(readFileSync(new URL('../examples/wing/after.json', import.meta.url), 'utf8'))
  first.save('campaign', state)
  await first.slots.campaign.sending
  const phone = await new CloudSaves(server, storage()).start()
  const loaded = readSave(phone.read('campaign'))
  assert.deepEqual(assigned(loaded, 1).map(airStatus), ['Damaged', 'Grounded', 'Lost'])
  assert(act(loaded, 'serviceWing', { id: 1, where: 'carrier', index: 2, kits: true }))
  phone.save('campaign', loaded)
  await phone.slots.campaign.sending
  const pc = await new CloudSaves(server, storage()).start()
  const returned = readSave(pc.read('campaign'))
  assert.deepEqual(returned, loaded)
  assert.deepEqual(assigned(returned, 1).map(airStatus), ['Damaged', 'Grounded', 'Ready'])
  assert.equal(returned.alloy, state.alloy - 1)
  assert.equal(returned.yard.frames, state.yard.frames - 1)
})
