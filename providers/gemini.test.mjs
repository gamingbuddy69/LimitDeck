import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { geminiUsage, parseGemini } from './gemini.mjs'

const root = await mkdtemp(join(tmpdir(), 'limitdeck-gemini-'))
after(() => rm(root, { recursive: true, force: true }))

const HOUR = 3600000
const DAY = 24 * HOUR
const ACCESS = 'ya29.test-access-token'
const REFRESH = '1//test-refresh-token'

let homeCount = 0
async function makeHome({ settings, creds } = {}) {
  const home = join(root, `home-${homeCount++}`)
  await mkdir(join(home, '.gemini'), { recursive: true })
  if (settings !== undefined) {
    await writeFile(join(home, '.gemini', 'settings.json'), JSON.stringify(settings))
  }
  if (creds !== undefined) {
    await writeFile(join(home, '.gemini', 'oauth_creds.json'), JSON.stringify(creds))
  }
  return home
}

const goodCreds = (expiry = Date.now() + HOUR) => ({
  access_token: ACCESS,
  refresh_token: REFRESH,
  expiry_date: expiry,
  token_type: 'Bearer',
})
const oauthSettings = { security: { auth: { selectedType: 'oauth-personal' } } }

const resets = {
  proRequests: new Date(Date.now() + DAY).toISOString(),
  proTokens: new Date(Date.now() + DAY + 6 * HOUR).toISOString(),
  flash: new Date(Date.now() + DAY).toISOString(),
  flashLite: new Date(Date.now() + DAY + HOUR).toISOString(),
}
const quotaReply = {
  buckets: [
    { modelId: 'gemini-2.5-pro', tokenType: 'REQUESTS', remainingFraction: 0.6, resetTime: resets.proRequests },
    { modelId: 'gemini-2.5-pro', tokenType: 'TOKENS', remainingFraction: 0.25, resetTime: resets.proTokens },
    { modelId: 'gemini-2.5-flash', tokenType: 'REQUESTS', remainingFraction: 0.9, resetTime: resets.flash },
    { modelId: 'gemini-2.5-flash-lite', remainingFraction: 0.5, resetTime: resets.flashLite },
  ],
}
const loadReply = {
  cloudaicompanionProject: 'proj-123',
  currentTier: { id: 'standard-tier', name: 'Gemini Code Assist Standard' },
}

// Fake fetch: routes by URL and records every call.
function fakeFetch(routes) {
  const calls = []
  const fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init })
    const route = routes[String(url)]
    if (!route) throw new Error(`unexpected url ${url}`)
    if (route instanceof Error) throw route
    return new Response(JSON.stringify(route.body ?? {}), { status: route.status ?? 200 })
  }
  return { fetch, calls }
}

const apiRoutes = (overrides = {}) => ({
  'https://cloudcode-pa.googleapis.com/v1internal:loadCodeAssist': { body: loadReply },
  'https://cloudcode-pa.googleapis.com/v1internal:retrieveUserQuota': { body: quotaReply },
  ...overrides,
})

test('normal reply maps Pro and Flash windows with lowest fraction and plan name', async () => {
  const home = await makeHome({ settings: oauthSettings, creds: goodCreds() })
  const { fetch, calls } = fakeFetch(apiRoutes())
  const result = await geminiUsage({ home, env: {}, fetch })
  assert.equal(result.connected, true)
  assert.equal(result.plan, 'Gemini Code Assist Standard')
  assert.equal(result.source, 'Gemini CLI')
  assert.deepEqual(result.labels, ['Pro', 'Flash'])
  assert.deepEqual(result.windows, [
    { left: 25, reset: Date.parse(resets.proTokens) },
    { left: 50, reset: Date.parse(resets.flashLite) },
  ])
  assert.ok(Math.abs(result.updated - Date.now()) < 60000)
  // Token went only to the Code Assist host, with the bearer header.
  const quota = calls.find((c) => c.url.endsWith(':retrieveUserQuota'))
  assert.equal(quota.init.headers.Authorization, `Bearer ${ACCESS}`)
  assert.deepEqual(JSON.parse(quota.init.body), { project: 'proj-123' })
  assert.ok(calls.every((c) => c.init.signal instanceof AbortSignal))
})

test('parseGemini keeps only future resets and clamps fractions', () => {
  const now = Date.parse('2026-12-20T12:00:00Z')
  const result = parseGemini(
    {
      buckets: [
        { modelId: 'gemini-3-pro', remainingFraction: 1.4, resetTime: '2026-12-19T00:00:00Z' },
        { modelId: 'gemini-3-flash', remainingFraction: -0.2, resetTime: 'not a date' },
      ],
    },
    now,
    'Free',
  )
  assert.deepEqual(result, {
    connected: true,
    plan: 'Free',
    source: 'Gemini CLI',
    windows: [
      { left: 100, reset: null },
      { left: 0, reset: null },
    ],
    labels: ['Pro', 'Flash'],
    updated: now,
  })
})

test('parseGemini drops a group with no bucket', () => {
  const result = parseGemini({ buckets: [{ modelId: 'gemini-2.5-flash', remainingFraction: 0.5 }] })
  assert.deepEqual(result.labels, ['Flash'])
  assert.equal(result.windows.length, 1)
  assert.equal(result.plan, 'Gemini CLI')
})

test('empty or odd replies are unsupported', () => {
  assert.deepEqual(parseGemini({}), { reason: 'unsupported' })
  assert.deepEqual(parseGemini(null), { reason: 'unsupported' })
  assert.deepEqual(parseGemini({ buckets: 'nope' }), { reason: 'unsupported' })
  assert.deepEqual(parseGemini({ buckets: [] }), { reason: 'unsupported' })
  assert.deepEqual(parseGemini({ buckets: [{ modelId: 'embedding-001', remainingFraction: 0.4 }] }), {
    reason: 'unsupported',
  })
})

test('odd Code Assist reply without a project is unsupported', async () => {
  const home = await makeHome({ settings: oauthSettings, creds: goodCreds() })
  const { fetch } = fakeFetch(
    apiRoutes({
      'https://cloudcode-pa.googleapis.com/v1internal:loadCodeAssist': { body: {} },
    }),
  )
  assert.deepEqual(await geminiUsage({ home, env: {}, fetch }), { reason: 'unsupported' })
})

test('missing credential file is missing', async () => {
  const home = await makeHome({ settings: oauthSettings })
  const { fetch, calls } = fakeFetch({})
  assert.deepEqual(await geminiUsage({ home, env: {}, fetch }), { reason: 'missing' })
  assert.equal(calls.length, 0)
})

test('API key login has no quota data and is unsupported', async () => {
  const home = await makeHome({
    settings: { security: { auth: { selectedType: 'gemini-api-key' } } },
    creds: goodCreds(),
  })
  const { fetch, calls } = fakeFetch({})
  assert.deepEqual(await geminiUsage({ home, env: {}, fetch }), { reason: 'unsupported' })
  assert.equal(calls.length, 0)
  const vertex = await geminiUsage({ home, env: { GOOGLE_GENAI_USE_VERTEXAI: 'true' }, fetch })
  assert.deepEqual(vertex, { reason: 'unsupported' })
})

test('expired token asks to run Gemini CLI and makes no request', async () => {
  const home = await makeHome({ settings: oauthSettings, creds: goodCreds(Date.now() - 1000) })
  const before = await readFile(join(home, '.gemini', 'oauth_creds.json'), 'utf8')
  const { fetch, calls } = fakeFetch(apiRoutes())
  assert.deepEqual(await geminiUsage({ home, env: {}, fetch }), { reason: 'expired' })
  assert.equal(calls.length, 0)
  assert.equal(await readFile(join(home, '.gemini', 'oauth_creds.json'), 'utf8'), before)
})

test('timeout maps to timeout', async () => {
  const home = await makeHome({ settings: oauthSettings, creds: goodCreds() })
  const abort = Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' })
  const { fetch } = fakeFetch(
    apiRoutes({
      'https://cloudcode-pa.googleapis.com/v1internal:loadCodeAssist': abort,
    }),
  )
  assert.deepEqual(await geminiUsage({ home, env: {}, fetch }), { reason: 'timeout' })
})

test('no token, secret or refresh value appears in any result', async () => {
  const cases = [
    [{ settings: oauthSettings, creds: goodCreds() }, apiRoutes()],
    [{ settings: oauthSettings, creds: goodCreds(Date.now() - 1000) }, apiRoutes()],
    [
      { settings: oauthSettings, creds: goodCreds() },
      apiRoutes({
        'https://cloudcode-pa.googleapis.com/v1internal:retrieveUserQuota': { status: 500, body: { leak: ACCESS } },
      }),
    ],
  ]
  for (const [files, routes] of cases) {
    const home = await makeHome(files)
    const { fetch } = fakeFetch(routes)
    const json = JSON.stringify(await geminiUsage({ home, env: {}, fetch }))
    for (const value of [ACCESS, REFRESH]) {
      assert.ok(!json.includes(value), 'result must not contain a credential')
    }
  }
})
