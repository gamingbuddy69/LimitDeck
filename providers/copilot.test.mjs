import { test } from 'node:test'
import assert from 'node:assert/strict'
import { copilotUsage, parseCopilot } from './copilot.mjs'

const now = Date.UTC(2026, 11, 20, 18, 0, 0)
const reset = Date.UTC(2027, 0, 1)
const token = 'gho_TESTSECRET_123456'

const normal = {
  copilot_plan: 'individual',
  quota_reset_date: '2027-01-01',
  quota_snapshots: {
    premium_interactions: { entitlement: 300, remaining: 216, percent_remaining: 72.4, unlimited: false },
    chat: { entitlement: 0, remaining: 0, percent_remaining: 100, unlimited: true },
    completions: { entitlement: 0, remaining: 0, percent_remaining: 100, unlimited: true },
  },
}

const ghOk =
  (stdout = `${token}\n`) =>
  async () => ({ stdout })
const reply = (status, body) => async () => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
})

test('parses a normal reply, skipping unlimited chat', () => {
  const result = parseCopilot(normal, now)
  assert.deepEqual(result, {
    connected: true,
    plan: 'Pro',
    source: 'GitHub Copilot',
    windows: [{ left: 72, reset }],
    labels: ['Premium'],
    updated: now,
  })
})

test('adds a Chat window when chat is metered', () => {
  const body = structuredClone(normal)
  body.quota_snapshots.chat = { entitlement: 50, remaining: 10, percent_remaining: 20, unlimited: false }
  const result = parseCopilot(body, now)
  assert.deepEqual(result.labels, ['Premium', 'Chat'])
  assert.deepEqual(result.windows, [
    { left: 72, reset },
    { left: 20, reset },
  ])
})

test('clamps left to 0..100 and drops past reset dates to null', () => {
  const body = structuredClone(normal)
  body.quota_snapshots.premium_interactions.percent_remaining = 140
  body.quota_reset_date = '2026-01-01'
  const result = parseCopilot(body, now)
  assert.deepEqual(result.windows, [{ left: 100, reset: null }])
})

test('accepts a full ISO reset timestamp as the UTC start of that day', () => {
  const body = structuredClone(normal)
  body.quota_reset_date = '2027-01-01T00:00:00Z'
  assert.equal(parseCopilot(body, now).windows[0].reset, reset)
})

test('all snapshots unlimited gives connected with an error and no windows', () => {
  const body = {
    copilot_plan: 'enterprise',
    quota_snapshots: {
      premium_interactions: { unlimited: true, percent_remaining: 100 },
      chat: { unlimited: true, percent_remaining: 100 },
    },
  }
  const result = parseCopilot(body, now)
  assert.equal(result.connected, true)
  assert.equal(result.plan, 'Enterprise')
  assert.deepEqual(result.windows, [])
  assert.deepEqual(result.labels, [])
  assert.equal(result.error, 'Unlimited plan.')
})

test('odd or empty replies are unsupported', () => {
  for (const body of [null, 'text', [], {}, { quota_snapshots: {} }, { quota_snapshots: 'x' }]) {
    assert.deepEqual(parseCopilot(body, now), { reason: 'unsupported' })
  }
  const noPercent = { quota_snapshots: { premium_interactions: { entitlement: 300, unlimited: false } } }
  assert.deepEqual(parseCopilot(noPercent, now), { reason: 'unsupported' })
})

test('missing gh gives missing and never calls the network', async () => {
  let called = false
  const result = await copilotUsage({
    run: async () => ({ reason: 'missing' }),
    fetch: async () => {
      called = true
    },
  })
  assert.deepEqual(result, { reason: 'missing' })
  assert.equal(called, false)
})

test('gh with no token or a failed exit is signed-out', async () => {
  const empty = await copilotUsage({ run: ghOk('  \n'), fetch: async () => assert.fail('no fetch') })
  assert.deepEqual(empty, { reason: 'signed-out' })
  const failed = await copilotUsage({ run: async () => ({ reason: 'signed-out' }), fetch: async () => assert.fail() })
  assert.deepEqual(failed, { reason: 'signed-out' })
})

test('401, 403 and 404 from GitHub are signed-out', async () => {
  for (const status of [401, 403, 404]) {
    const result = await copilotUsage({ run: ghOk(), fetch: reply(status, {}) })
    assert.deepEqual(result, { reason: 'signed-out' })
  }
})

test('a normal reply is connected, with the expected request', async () => {
  const calls = []
  const result = await copilotUsage({
    run: async (file, args) => {
      calls.push([file, args])
      return { stdout: `${token}\n` }
    },
    fetch: async (url, init) => {
      calls.push([url, init])
      return { ok: true, status: 200, json: async () => normal }
    },
  })
  assert.deepEqual(calls[0], ['gh', ['auth', 'token']])
  assert.equal(calls[1][0], 'https://api.github.com/copilot_internal/user')
  assert.equal(calls[1][1].headers.Authorization, `token ${token}`)
  assert.equal(calls[1][1].headers['X-GitHub-Api-Version'], '2025-04-01')
  assert.equal(calls[1][1].headers['Editor-Version'], 'vscode/1.99.0')
  assert.equal(result.connected, true)
  assert.equal(result.source, 'GitHub Copilot')
})

test('a non-JSON or unknown reply is unsupported, and a network failure is timeout', async () => {
  const badJson = await copilotUsage({
    run: ghOk(),
    fetch: async () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError('bad json')
      },
    }),
  })
  assert.deepEqual(badJson, { reason: 'unsupported' })
  const unknown = await copilotUsage({ run: ghOk(), fetch: reply(200, { hello: 'world' }) })
  assert.deepEqual(unknown, { reason: 'unsupported' })
  const network = await copilotUsage({
    run: ghOk(),
    fetch: async () => {
      throw new Error(`socket failed for ${token}`)
    },
  })
  assert.deepEqual(network, { reason: 'timeout' })
})

test('no token appears in any returned result', async () => {
  const results = await Promise.all([
    copilotUsage({ run: ghOk(), fetch: reply(200, normal) }),
    copilotUsage({ run: ghOk(), fetch: reply(200, { hello: 1 }) }),
    copilotUsage({ run: ghOk(), fetch: reply(401, {}) }),
    copilotUsage({
      run: ghOk(),
      fetch: async () => {
        throw new Error(token)
      },
    }),
  ])
  for (const result of results) assert.equal(JSON.stringify(result).includes(token), false)
})
