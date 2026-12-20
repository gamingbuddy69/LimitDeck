// Reads Cursor's sign-in from its local state database (read-only) and asks cursor.com for usage.
import { DatabaseSync } from 'node:sqlite'
import { access } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, isAbsolute } from 'node:path'

const TOKEN_KEY = 'cursorAuth/accessToken'
const PLAN_KEY = 'cursorAuth/stripeMembershipType'
const PROFILE_KEY = 'cursorAuth/cachedScopedProfile'
const SITE = 'https://cursor.com'
const PLANS = new Map([
  ['free', 'Free'],
  ['free_trial', 'Free'],
  ['pro', 'Pro'],
  ['pro+', 'Pro+'],
  ['pro_plus', 'Pro+'],
  ['ultra', 'Ultra'],
  ['business', 'Business'],
  ['team', 'Team'],
  ['enterprise', 'Enterprise'],
])

export function cursorDbPath(platform = process.platform, home = homedir(), env = process.env) {
  const rel = ['User', 'globalStorage', 'state.vscdb']
  if (platform === 'win32') return join(env.APPDATA || join(home, 'AppData', 'Roaming'), 'Cursor', ...rel)
  if (platform === 'darwin') return join(home, 'Library', 'Application Support', 'Cursor', ...rel)
  const config = env.XDG_CONFIG_HOME && isAbsolute(env.XDG_CONFIG_HOME) ? env.XDG_CONFIG_HOME : join(home, '.config')
  return join(config, 'Cursor', ...rel)
}

function readState(dbPath) {
  const db = new DatabaseSync(dbPath, { readOnly: true })
  try {
    const get = (key) => {
      const row = db.prepare('SELECT value FROM ItemTable WHERE key = ?').get(key)
      return row ? String(row.value) : ''
    }
    return { token: get(TOKEN_KEY), plan: unquote(get(PLAN_KEY)), profile: get(PROFILE_KEY) }
  } finally {
    db.close()
  }
}

function unquote(value) {
  if (!value.startsWith('"')) return value
  try {
    return JSON.parse(value)
  } catch {
    return value
  }
}

// The web session cookie is "<user id>::<token>"; the id is the tail of the JWT sub ("auth0|user_...").
// Newer IDE builds issue opaque tokens with no sub, so the id comes from the cached profile's authId.
export function cursorUserId(token, profile = '') {
  let id = ''
  const parts = token.split('.')
  if (parts.length === 3) {
    try {
      const sub = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')).sub
      if (typeof sub === 'string') id = sub.split('|').pop()
    } catch {
      id = ''
    }
  } else {
    try {
      const authId = JSON.parse(profile).authId
      if (typeof authId === 'string') id = authId.split('|').pop()
    } catch {
      id = ''
    }
  }
  return /^[A-Za-z0-9_-]+$/.test(id) ? id : ''
}

function planLabel(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return 'Cursor'
  const key = raw
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '_')
  return PLANS.get(key) || raw.trim().slice(0, 24)
}

function clampPercent(value) {
  return Math.min(100, Math.max(0, Math.round(value)))
}

function futureEpoch(value, now) {
  let ms = NaN
  if (typeof value === 'number') ms = value
  else if (typeof value === 'string') ms = /^\d+$/.test(value) ? Number(value) : Date.parse(value)
  return Number.isFinite(ms) && ms > now ? Math.round(ms) : null
}

function connected(plan, windows, now) {
  return { connected: true, plan, source: 'Cursor', windows, labels: ['Monthly'], updated: now }
}

// Newer usage-based plans: GET /api/usage-summary
export function parseCursor(json, now = Date.now(), membership = '') {
  const plan = json?.individualUsage?.plan
  if (!plan || typeof plan !== 'object' || json.isUnlimited === true) return { reason: 'unsupported' }
  let left = null
  if (typeof plan.used === 'number' && typeof plan.limit === 'number' && plan.limit > 0) {
    left = clampPercent(100 - (plan.used / plan.limit) * 100)
  } else if (typeof plan.totalPercentUsed === 'number') {
    left = clampPercent(100 - plan.totalPercentUsed)
  }
  if (left === null) return { reason: 'unsupported' }
  const reset = futureEpoch(json.billingCycleEnd, now)
  return connected(planLabel(json.membershipType || membership), [{ left, reset }], now)
}

// Older request-based plans: GET /api/usage?user=<id>
export function parseCursorLegacy(json, now = Date.now(), membership = '') {
  const gpt = json?.['gpt-4']
  if (!gpt || typeof gpt.numRequests !== 'number' || typeof gpt.maxRequestUsage !== 'number') {
    return { reason: 'unsupported' }
  }
  if (gpt.maxRequestUsage <= 0) return { reason: 'unsupported' }
  const start = Date.parse(json.startOfMonth)
  let reset = null
  if (Number.isFinite(start)) {
    const next = new Date(start)
    next.setUTCMonth(next.getUTCMonth() + 1)
    reset = futureEpoch(next.getTime(), now)
  }
  const left = clampPercent(100 - (gpt.numRequests / gpt.maxRequestUsage) * 100)
  return connected(planLabel(membership), [{ left, reset }], now)
}

async function getJson(fetchImpl, url, cookie) {
  const res = await fetchImpl(url, {
    headers: { Cookie: cookie, Accept: 'application/json' },
    signal: AbortSignal.timeout(8000),
  })
  if (res.status === 401 || res.status === 403) return { reason: 'signed-out' }
  if (!res.ok) return { reason: 'unsupported' }
  try {
    return { json: await res.json() }
  } catch {
    return { reason: 'unsupported' }
  }
}

export async function cursorUsage(options = {}) {
  const {
    home = homedir(),
    env = process.env,
    fetch: fetchImpl = globalThis.fetch,
    platform = process.platform,
    dbPath = cursorDbPath(platform, home, env),
    now = Date.now(),
  } = options
  try {
    await access(dbPath)
  } catch {
    return { reason: 'missing' }
  }
  let state
  try {
    state = readState(dbPath)
  } catch {
    return { reason: 'unsupported' }
  }
  if (!state.token) return { reason: 'signed-out' }
  const userId = cursorUserId(state.token, state.profile)
  if (!userId) return { reason: 'unsupported' }
  const cookie = `WorkosCursorSessionToken=${userId}%3A%3A${state.token}`
  try {
    const summary = await getJson(fetchImpl, `${SITE}/api/usage-summary`, cookie)
    if (summary.reason === 'signed-out') return summary
    if (summary.json) {
      const parsed = parseCursor(summary.json, now, state.plan)
      if (parsed.connected) return parsed
    }
    const legacy = await getJson(fetchImpl, `${SITE}/api/usage?user=${encodeURIComponent(userId)}`, cookie)
    if (legacy.reason) return legacy
    return parseCursorLegacy(legacy.json, now, state.plan)
  } catch (error) {
    const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError'
    return { reason: timedOut ? 'timeout' : 'unsupported' }
  }
}
