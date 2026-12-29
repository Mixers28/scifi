import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import worker from '../cloud/worker.js'
import { testDB } from './cloud-db.js'
import { newCampaign } from '../src/sol/campaign.js'
const origin = 'https://game.invalid'
const profile = (name) =>
  JSON.parse(readFileSync(new URL('../examples/recovery/' + name + '.json', import.meta.url)))
function harness(t) {
  const DB = testDB()
  t.after(() => DB.close())
  return async (id, input, source = origin, type = 'application/json') => {
    const headers = { origin: source, 'Content-Type': type }
    if (id) headers['oai-authenticated-user-id'] = id
    const req = new Request(origin + '/api/saves', {
      method: input ? 'POST' : 'GET',
      headers,
      body: input ? JSON.stringify(input) : undefined,
    })
    const response = await worker.fetch(req, { DB })
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    return { status: response.status, ...(await response.json()) }
  }
}
test('save owner comes from the gateway and cross-origin writes are refused', async (t) => {
  const call = harness(t)
  assert.equal((await call(null)).status, 401)
  const alice = await call('A'),
    bob = await call('B')
  assert.notEqual(alice.account, bob.account)
  const save = {
    account: alice.account,
    revision: 0,
    slot: 'campaign',
    payload: JSON.stringify(newCampaign()),
  }
  assert.equal((await call('B', save)).status, 403)
  assert.equal((await call('A', save, 'https://other.invalid')).status, 403)
  assert.equal((await call('A', save, origin, 'text/plain')).status, 403)
  assert.equal((await call('A', save)).revision, 1)
  assert.deepEqual((await call('B')).records, [])
  assert.equal((await call('A')).records.length, 1)
})
test('only valid campaign and workshop checkpoints reach storage', async (t) => {
  const call = harness(t)
  const input = {
    account: (await call('A')).account,
    revision: 0,
    slot: 'campaign',
    payload: JSON.stringify(profile('adrift')),
  }
  for (const [key, value, status] of [
    ['slot', 'drill', 400],
    ['revision', -1, 400],
    ['revision', 0.1, 400],
    ['payload', '{}', 422],
    ['payload', 'x'.repeat(262144), 413],
  ]) {
    assert.equal((await call('A', { ...input, [key]: value })).status, status)
  }
  assert.deepEqual((await call('A')).records, [])
  assert.equal((await call('A', input)).revision, 1)
  const other = await call('A', { ...input, slot: 'workshop', payload: JSON.stringify(profile('fixed')) })
  assert.equal(other.revision, 1)
  const records = (await call('A')).records
  assert.equal(records.length, 2)
  assert.deepEqual(JSON.parse(records.find((x) => x.slot === 'campaign').payload), profile('adrift'))
})
test('simultaneous first saves and later writes are atomic, with safe retries', async (t) => {
  const call = harness(t)
  const save = { account: (await call('A')).account, slot: 'campaign' }
  for (const revision of [0, 1]) {
    const inputs = (revision ? ['berthed', 'fixed'] : ['adrift', 'patched']).map((name) => ({
      ...save,
      revision,
      payload: JSON.stringify(profile(name)),
    }))
    const results = await Promise.all(inputs.map((x) => call('A', x)))
    assert.deepEqual(results.map((x) => x.status).sort(), [200, 409])
    const winner = results.findIndex((x) => x.status === 200)
    assert.equal(results[1 - winner].current.payload, results[winner].payload)
    const retry = await call('A', inputs[winner])
    assert.equal(retry.status, 200)
    assert.equal(retry.revision, revision + 1)
    assert.equal((await call('A')).records[0].revision, revision + 1)
  }
})
