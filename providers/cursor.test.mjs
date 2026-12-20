import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cursorUsage, cursorDbPath, parseCursor, parseCursorLegacy } from './cursor.mjs'

const NOW = Date.UTC(2026, 5, 10)
const USER = 'user_01ABCDEF'
const token = [
  Buffer.from(JSON.stringify({ alg: 'HS256' })).toString('base64url'),
  Buffer.from(JSON.stringify({ sub: `auth0|${USER}`, exp: 4102444800 })).toString('base64url'),
  'signature',
].join('.')

function fixtureDb(rows) {
  const dir = mkdtempSync(join(tmpdir(), 'cursor-test-'))
  const path = join(dir, 'state.vscdb')
  const db = new DatabaseSync(path)
  db.exec('CREATE TABLE ItemTable (key TEXT UNIQUE, value BLOB)')
  const insert = db.prepare('INSERT INTO ItemTable (key, value) VALUES (?, ?)')
  for (const [key, value] of Object.entries(rows)) insert.run(key, value)
  db.close()
  return { path, cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}

function reply(json, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => json }
}

function fakeFetch(handler) {
  const calls = []
  const fetch = async (url, init) => {
    calls.push({ url, cookie: init.headers.Cookie })
    return handler(url)
  }
  return { fetch, calls }
}

const summary = {
  billingCycleStart: '2026-06-01T00:00:00.000Z',
  billingCycleEnd: '2026-07-01T00:00:00.000Z',
  membershipType: 'pro',
  individualUsage: { plan: { enabled: true, used: 600, limit: 1000, totalPercentUsed: 60 } },
}

test('normal summary reply maps to a Monthly window with remaining percent', async () => {
  const fixture = fixtureDb({ 'cursorAuth/accessToken': token })
  const { fetch, calls } = fakeFetch(() => reply(summary))
  const result = await cursorUsage({ dbPath: fixture.path, fetch, now: NOW })
  fixture.cleanup()
  assert.deepEqual(result, {
    connected: true,
    plan: 'Pro',
    source: 'Cursor',
    windows: [{ left: 40, reset: Date.UTC(2026, 6, 1) }],
    labels: ['Monthly'],
    updated: NOW,
  })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://cursor.com/api/usage-summary')
  assert.equal(calls[0].cookie, `WorkosCursorSessionToken=${USER}%3A%3A${token}`)
})

test('falls back to the legacy request endpoint when the summary is odd', async () => {
  const fixture = fixtureDb({ 'cursorAuth/accessToken': token, 'cursorAuth/stripeMembershipType': 'free' })
  const legacy = { 'gpt-4': { numRequests: 50, maxRequestUsage: 500 }, startOfMonth: '2026-06-01T00:00:00.000Z' }
  const { fetch, calls } = fakeFetch((url) => (url.includes('usage-summary') ? reply({}) : reply(legacy)))
  const result = await cursorUsage({ dbPath: fixture.path, fetch, now: NOW })
  fixture.cleanup()
  assert.equal(result.connected, true)
  assert.equal(result.plan, 'Free')
  assert.deepEqual(result.windows, [{ left: 90, reset: Date.UTC(2026, 6, 1) }])
  assert.equal(calls[1].url, `https://cursor.com/api/usage?user=${USER}`)
})

test('empty or odd replies are unsupported', () => {
  assert.deepEqual(parseCursor({}, NOW), { reason: 'unsupported' })
  assert.deepEqual(parseCursor(null, NOW), { reason: 'unsupported' })
  assert.deepEqual(parseCursor({ individualUsage: { plan: { enabled: true } } }, NOW), { reason: 'unsupported' })
  assert.deepEqual(parseCursorLegacy({ 'gpt-4': { numRequests: 1 } }, NOW), { reason: 'unsupported' })
})

test('odd replies from both endpoints resolve to unsupported', async () => {
  const fixture = fixtureDb({ 'cursorAuth/accessToken': token })
  const { fetch } = fakeFetch(() => reply({ unexpected: true }))
  const result = await cursorUsage({ dbPath: fixture.path, fetch, now: NOW })
  fixture.cleanup()
  assert.deepEqual(result, { reason: 'unsupported' })
})

test('missing database is missing', async () => {
  const result = await cursorUsage({ dbPath: join(tmpdir(), 'no-such-cursor-db', 'state.vscdb') })
  assert.deepEqual(result, { reason: 'missing' })
})

test('database without a token is signed-out', async () => {
  const fixture = fixtureDb({ 'cursorAuth/stripeMembershipType': 'pro' })
  const { fetch, calls } = fakeFetch(() => reply(summary))
  const result = await cursorUsage({ dbPath: fixture.path, fetch, now: NOW })
  fixture.cleanup()
  assert.deepEqual(result, { reason: 'signed-out' })
  assert.equal(calls.length, 0)
})

test('401 from cursor.com is signed-out', async () => {
  const fixture = fixtureDb({ 'cursorAuth/accessToken': token })
  const { fetch } = fakeFetch(() => reply({ error: 'not_authenticated' }, 401))
  const result = await cursorUsage({ dbPath: fixture.path, fetch, now: NOW })
  fixture.cleanup()
  assert.deepEqual(result, { reason: 'signed-out' })
})

test('timeouts are reported as timeout', async () => {
  const fixture = fixtureDb({ 'cursorAuth/accessToken': token })
  const fetch = async () => {
    throw Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' })
  }
  const result = await cursorUsage({ dbPath: fixture.path, fetch, now: NOW })
  fixture.cleanup()
  assert.deepEqual(result, { reason: 'timeout' })
})

test('no token value appears in any result', async () => {
  const fixture = fixtureDb({ 'cursorAuth/accessToken': token, 'cursorAuth/stripeMembershipType': 'pro' })
  const results = []
  const ok = fakeFetch(() => reply(summary))
  results.push(await cursorUsage({ dbPath: fixture.path, fetch: ok.fetch, now: NOW }))
  const denied = fakeFetch(() => reply({}, 403))
  results.push(await cursorUsage({ dbPath: fixture.path, fetch: denied.fetch, now: NOW }))
  const broken = async () => {
    throw new Error(`socket hang up ${token}`)
  }
  results.push(await cursorUsage({ dbPath: fixture.path, fetch: broken, now: NOW }))
  fixture.cleanup()
  for (const result of results) assert.equal(JSON.stringify(result).includes(token), false)
})

test('database paths per platform', () => {
  const home = '/home/u'
  assert.equal(cursorDbPath('linux', home, {}), join(home, '.config', 'Cursor', 'User', 'globalStorage', 'state.vscdb'))
  assert.equal(
    cursorDbPath('linux', home, { XDG_CONFIG_HOME: '/cfg' }),
    join('/cfg', 'Cursor', 'User', 'globalStorage', 'state.vscdb'),
  )
  assert.equal(
    cursorDbPath('darwin', home, {}),
    join(home, 'Library', 'Application Support', 'Cursor', 'User', 'globalStorage', 'state.vscdb'),
  )
  assert.equal(
    cursorDbPath('win32', home, { APPDATA: 'C:\\Users\\u\\AppData\\Roaming' }),
    join('C:\\Users\\u\\AppData\\Roaming', 'Cursor', 'User', 'globalStorage', 'state.vscdb'),
  )
})
