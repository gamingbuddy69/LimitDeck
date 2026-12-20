// Reads the Google login that Gemini CLI keeps in ~/.gemini (read-only) and asks Code Assist for the model quota.
// Only a Google login has quota data; API-key, Vertex and other logins are reported as unsupported.
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

const CODE_ASSIST = 'https://cloudcode-pa.googleapis.com/v1internal'
const TIMEOUT_MS = 8000
const SKEW_MS = 60000
const SOURCE = 'Gemini CLI'
const GROUPS = ['Pro', 'Flash']

class HttpError extends Error {
  constructor(status) {
    super(`HTTP ${status}`)
    this.status = status
  }
}

class Reason extends Error {
  constructor(reason) {
    super(reason)
    this.reason = reason
  }
}

const clamp = (n) => Math.min(100, Math.max(0, Math.round(n)))

async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') return undefined
    throw error
  }
}

// Mirrors the order Gemini CLI uses: environment first, then its settings file.
function authType(env, settings) {
  if (env.GOOGLE_GENAI_USE_GCA === 'true') return 'oauth-personal'
  if (env.GOOGLE_GENAI_USE_VERTEXAI === 'true' || env.GEMINI_API_KEY) return 'other'
  if (env.CLOUD_SHELL === 'true' || env.GEMINI_CLI_USE_COMPUTE_ADC === 'true') return 'other'
  const selected = settings?.security?.auth?.selectedType
  return selected == null ? 'oauth-personal' : selected
}

async function post(fetch, url, body, headers) {
  const res = await fetch(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!res.ok) throw new HttpError(res.status)
  return res.json()
}

// LimitDeck never renews Gemini CLI's sign-in: that needs Gemini CLI's own OAuth client. Running gemini renews it.
function accessToken(creds, now) {
  const expiry = Number(creds.expiry_date)
  if (typeof creds.access_token === 'string' && creds.access_token && expiry >= now + SKEW_MS) return creds.access_token
  throw new Reason(typeof creds.refresh_token === 'string' && creds.refresh_token ? 'expired' : 'signed-out')
}

function planName(load) {
  const name = load?.paidTier?.name || load?.currentTier?.name
  return typeof name === 'string' && name ? name : SOURCE
}

// Turns a retrieveUserQuota reply into the connected shape. One window per Pro and Flash group, lowest fraction wins.
export function parseGemini(json, now = Date.now(), plan = SOURCE) {
  const buckets = Array.isArray(json?.buckets) ? json.buckets : null
  if (!buckets) return { reason: 'unsupported' }
  const best = {}
  for (const bucket of buckets) {
    const fraction = bucket?.remainingFraction
    if (typeof fraction !== 'number' || !Number.isFinite(fraction)) continue
    const model = typeof bucket.modelId === 'string' ? bucket.modelId.toLowerCase() : ''
    const group = model.includes('pro') ? 'Pro' : model.includes('flash') ? 'Flash' : null
    if (group && (!best[group] || fraction < best[group].fraction)) {
      best[group] = { fraction, resetTime: bucket.resetTime }
    }
  }
  const labels = []
  const windows = []
  for (const group of GROUPS) {
    if (!best[group]) continue
    const reset = Date.parse(best[group].resetTime)
    labels.push(group)
    windows.push({
      left: clamp(best[group].fraction * 100),
      reset: Number.isFinite(reset) && reset > now ? reset : null,
    })
  }
  if (!windows.length) return { reason: 'unsupported' }
  return { connected: true, plan, source: SOURCE, windows, labels, updated: now }
}

export async function geminiUsage(options = {}) {
  const { home = homedir(), env = process.env, fetch = globalThis.fetch } = options
  const dir = join(home, '.gemini')
  const now = Date.now()
  try {
    let settings = null
    try {
      settings = await readJson(join(dir, 'settings.json'))
    } catch {
      settings = null
    }
    if (authType(env, settings) !== 'oauth-personal') return { reason: 'unsupported' }
    const creds = await readJson(join(dir, 'oauth_creds.json'))
    if (creds === undefined) return { reason: 'missing' }
    if (!creds || typeof creds !== 'object') return { reason: 'unsupported' }

    const token = accessToken(creds, now)
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
    const envProject = env.GOOGLE_CLOUD_PROJECT || env.GOOGLE_CLOUD_PROJECT_ID || undefined
    const metadata = { ideType: 'IDE_UNSPECIFIED', platform: 'PLATFORM_UNSPECIFIED', pluginType: 'GEMINI' }
    if (envProject) metadata.duetProject = envProject
    const load = await post(
      fetch,
      `${CODE_ASSIST}:loadCodeAssist`,
      JSON.stringify({ cloudaicompanionProject: envProject, metadata }),
      headers,
    )
    const project = load?.cloudaicompanionProject || envProject
    if (typeof project !== 'string' || !project) return { reason: 'unsupported' }
    const quota = await post(fetch, `${CODE_ASSIST}:retrieveUserQuota`, JSON.stringify({ project }), headers)
    return parseGemini(quota, now, planName(load))
  } catch (error) {
    if (error instanceof Reason) return { reason: error.reason }
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') return { reason: 'timeout' }
    if (error instanceof HttpError && (error.status === 400 || error.status === 401)) return { reason: 'signed-out' }
    // Error text is dropped on purpose: it must never carry a token.
    return { reason: 'unsupported' }
  }
}
