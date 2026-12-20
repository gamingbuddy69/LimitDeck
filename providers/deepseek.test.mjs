import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { deepseekUsage, parseDeepseek } from './deepseek.mjs'

const KEY = 'sk-test-secret-123'
const missingHome = join('/nonexistent-limitdeck-test', 'home')
const reply = {
  is_available: true,
  balance_infos: [{ currency: 'CNY', total_balance: '110.00', granted_balance: '10.00', topped_up_balance: '100.00' }],
}
const jsonResponse = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
})

test('parses a normal reply into a balance', () => {
  const now = 1_700_000_000_000
  const result = parseDeepseek(reply, now)
  assert.deepEqual(result, {
    connected: true,
    plan: 'API',
    source: 'DeepSeek API',
    windows: [],
    labels: [],
    balance: { amount: 110, currency: 'CNY' },
    updated: now,
  })
})

test('prefers the first currency with a positive total balance', () => {
  const result = parseDeepseek({
    is_available: true,
    balance_infos: [
      { currency: 'USD', total_balance: '0.00' },
      { currency: 'CNY', total_balance: '5.50' },
    ],
  })
  assert.deepEqual(result.balance, { amount: 5.5, currency: 'CNY' })
})

test('falls back to the first currency when none is positive', () => {
  const result = parseDeepseek({
    is_available: true,
    balance_infos: [
      { currency: 'USD', total_balance: '0.00' },
      { currency: 'CNY', total_balance: '0.00' },
    ],
  })
  assert.deepEqual(result.balance, { amount: 0, currency: 'USD' })
})

test('adds an error when the account is not available for API calls', () => {
  const result = parseDeepseek({ ...reply, is_available: false })
  assert.equal(result.connected, true)
  assert.equal(result.balance.amount, 110)
  assert.equal(result.error, 'Balance too low for API calls.')
})

test('odd or empty replies are unsupported', () => {
  assert.deepEqual(parseDeepseek(null), { reason: 'unsupported' })
  assert.deepEqual(parseDeepseek({}), { reason: 'unsupported' })
  assert.deepEqual(parseDeepseek({ is_available: true, balance_infos: [] }), { reason: 'unsupported' })
  assert.deepEqual(parseDeepseek({ is_available: true, balance_infos: [{ currency: 'CNY' }] }), {
    reason: 'unsupported',
  })
  assert.deepEqual(parseDeepseek({ is_available: 'yes', balance_infos: [] }), { reason: 'unsupported' })
})

test('missing credential returns missing without calling the network', async () => {
  let called = false
  const result = await deepseekUsage({
    home: missingHome,
    env: {},
    fetch: async () => {
      called = true
      return jsonResponse(reply)
    },
  })
  assert.deepEqual(result, { reason: 'missing' })
  assert.equal(called, false)
})

test('reads the key from the keys file when the environment has none', async () => {
  const { mkdtemp, mkdir, writeFile } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const home = await mkdtemp(join(tmpdir(), 'deepseek-test-'))
  await mkdir(join(home, '.limitdeck'))
  await writeFile(join(home, '.limitdeck', 'keys.json'), JSON.stringify({ deepseek: KEY }))
  let auth = ''
  const result = await deepseekUsage({
    home,
    env: {},
    fetch: async (_url, init) => {
      auth = init.headers.Authorization
      return jsonResponse(reply)
    },
  })
  assert.equal(auth, `Bearer ${KEY}`)
  assert.equal(result.balance.amount, 110)
})

test('sends the key only to the DeepSeek host over HTTPS', async () => {
  let seen
  await deepseekUsage({
    home: missingHome,
    env: { DEEPSEEK_API_KEY: KEY },
    fetch: async (target, init) => {
      seen = { target, init }
      return jsonResponse(reply)
    },
  })
  assert.equal(seen.target, 'https://api.deepseek.com/user/balance')
  assert.equal(seen.init.headers.Accept, 'application/json')
  assert.ok(seen.init.signal instanceof AbortSignal)
})

test('HTTP 401 means signed-out', async () => {
  const result = await deepseekUsage({
    home: missingHome,
    env: { DEEPSEEK_API_KEY: KEY },
    fetch: async () => jsonResponse({ error: 'bad key' }, 401),
  })
  assert.deepEqual(result, { reason: 'signed-out' })
})

test('a network failure returns timeout', async () => {
  const result = await deepseekUsage({
    home: missingHome,
    env: { DEEPSEEK_API_KEY: KEY },
    fetch: async () => {
      throw new Error('socket hang up')
    },
  })
  assert.deepEqual(result, { reason: 'timeout' })
})

test('a normal reply through deepseekUsage is connected and leaks no key', async () => {
  const result = await deepseekUsage({
    home: missingHome,
    env: { DEEPSEEK_API_KEY: KEY },
    fetch: async () => jsonResponse(reply),
  })
  assert.equal(result.connected, true)
  assert.equal(result.balance.currency, 'CNY')
  assert.ok(!JSON.stringify(result).includes(KEY))
})

test('an odd reply through deepseekUsage is unsupported and leaks no key', async () => {
  const result = await deepseekUsage({
    home: missingHome,
    env: { DEEPSEEK_API_KEY: KEY },
    fetch: async () => jsonResponse({ unexpected: true }),
  })
  assert.deepEqual(result, { reason: 'unsupported' })
  assert.ok(!JSON.stringify(result).includes(KEY))
})
