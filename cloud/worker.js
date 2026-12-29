// Deployed separately from Pages. The Sites gateway authenticates the player
// and supplies a site-scoped ID. Never forward the inbound request to GitHub.
import { readSave } from '../src/sol/campaign.js'

const player = 'https://mixers28.github.io/scifi/'
const maxBytes = 256 * 1024
const headers = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
}
const json = (value, status = 200) => Response.json(value, { status, headers })
const error = (code, status) => json({ error: code }, status)

async function accountTag(id) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('orbital-vanguard/' + id))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

async function saves(request, db, origin) {
  const id = request.headers.get('oai-authenticated-user-id')
  if (!id) return error('Sign in to save', 401)
  const account = await accountTag(id)
  if (request.method === 'GET') {
    const { results } = await db
      .prepare('SELECT slot, revision, saved_at AS updated, payload FROM saves WHERE owner = ?')
      .bind(account)
      .all()
    return json({ account, records: results })
  }
  if (request.method !== 'POST') return error('Use GET or POST', 405)
  if (
    request.headers.get('Origin') !== origin ||
    request.headers.get('Content-Type')?.split(';')[0] !== 'application/json'
  )
    return error('Invalid source', 403)
  if (Number(request.headers.get('Content-Length')) > maxBytes) return error('Save too large', 413)
  let input
  try {
    const body = await request.arrayBuffer()
    if (body.byteLength > maxBytes) return error('Save too large', 413)
    input = JSON.parse(new TextDecoder().decode(body))
  } catch {
    return error('Invalid JSON', 400)
  }

  // The client echoes an account tag as a guard against a sign-in change.
  // Only the authenticated header determines which rows may be read/written.
  if (input?.account !== account) return error('Account changed', 403)
  const { slot, revision, payload } = input
  if (
    !['workshop', 'campaign'].includes(slot) ||
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    typeof payload !== 'string'
  )
    return error('Invalid checkpoint', 400)
  const state = readSave(payload)
  if (!state) return error('Invalid game save', 422)
  const value = JSON.stringify(state)
  const updated = Date.now()
  // Each operation is a single conditional write, including first use.
  const result =
    revision === 0
      ? await db
          .prepare(
            'INSERT INTO saves (owner,slot,revision,saved_at,payload) VALUES (?,?,1,?,?) ON CONFLICT(owner,slot) DO NOTHING',
          )
          .bind(account, slot, updated, value)
          .run()
      : await db
          .prepare(
            'UPDATE saves SET revision=revision+1, saved_at=?, payload=? WHERE owner=? AND slot=? AND revision=?',
          )
          .bind(updated, value, account, slot, revision)
          .run()
  if (result.meta.changes !== 1) {
    const current = await db
      .prepare('SELECT slot,revision,saved_at AS updated,payload FROM saves WHERE owner=? AND slot=?')
      .bind(account, slot)
      .first()
    // A response lost after commit can be retried safely.
    if (current?.payload === value) return json(current)
    return json({ current }, 409)
  }
  return json({ slot, revision: revision + 1, updated, payload: value })
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    try {
      if (url.pathname === '/api/saves') return await saves(request, env.DB, url.origin)
      if (url.pathname === '/health' && request.method === 'GET') {
        await env.DB.prepare('SELECT slot FROM saves WHERE 0').all()
        return json({ ready: true })
      }
      if (!['/', '/transfer'].includes(url.pathname)) return error('Not found', 404)
      if (request.method !== 'GET' && request.method !== 'HEAD') return error('Use GET', 405)
      const game = await fetch(player, { redirect: 'error' })
      if (!game.ok || !game.headers.get('Content-Type')?.startsWith('text/html'))
        throw Error('Game unavailable')
      return new Response(request.method === 'HEAD' ? null : game.body, {
        headers: {
          ...headers,
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy':
            "default-src 'none'; connect-src 'self' blob: data:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src blob: data:; worker-src blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        },
      })
    } catch {
      if (url.pathname.startsWith('/api/') || url.pathname === '/health')
        return error('Sync unavailable', 503)
      return new Response(
        'Orbital Vanguard is temporarily unavailable. Please reload to try again. Your saves are unchanged.',
        { status: 503, headers },
      )
    }
  },
}
