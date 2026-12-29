// Only used by the browser tests. Pipe HTTP requests to the actual Worker
// with an in-memory database, without a live account or any network access.
import { createInterface } from 'node:readline'
import { testDB } from '../tests/cloud-db.js'
import worker from '../cloud/worker.js'
const DB = testDB()
const origin = 'https://cloud.test'
// Exercise the deployed content policy as well as the database API.
globalThis.fetch = async () => new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html' } })
const page = await worker.fetch(new Request(origin + '/'), { DB })
console.log(JSON.stringify(page.headers.get('content-security-policy')))
for await (const line of createInterface({ input: process.stdin })) {
  const { player, method, body, source } = JSON.parse(line)
  const r = await worker.fetch(
    new Request(origin + '/api/saves', {
      headers: {
        'oai-authenticated-user-id': player,
        origin: source || origin,
        'content-type': 'application/json',
      },
      method,
      body: body || undefined,
    }),
    { DB },
  )
  console.log(JSON.stringify([r.status, await r.json()]))
}
DB.close()
