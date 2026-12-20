import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { homedir } from 'node:os'

const url = 'https://api.deepseek.com/user/balance'

// Reads the API key from the environment first, then from the shared keys file.
async function credential(home, env) {
  if (typeof env.DEEPSEEK_API_KEY === 'string' && env.DEEPSEEK_API_KEY.trim()) return env.DEEPSEEK_API_KEY.trim()
  try {
    const keys = JSON.parse(await readFile(join(home, '.limitdeck', 'keys.json'), 'utf8'))
    const key = keys?.deepseek
    return typeof key === 'string' && key.trim() ? key.trim() : ''
  } catch {
    return ''
  }
}

// Balances arrive as strings, e.g. "110.00". Returns the chosen currency entry or null.
function pickBalance(infos) {
  const entries = infos
    .filter((item) => item && typeof item.currency === 'string' && item.currency)
    .map((item) => ({ currency: item.currency, amount: Number(item.total_balance) }))
    .filter((item) => Number.isFinite(item.amount))
  if (!entries.length) return null
  return entries.find((item) => item.amount > 0) ?? entries[0]
}

export function parseDeepseek(json, now = Date.now()) {
  if (!json || typeof json !== 'object' || typeof json.is_available !== 'boolean') return { reason: 'unsupported' }
  if (!Array.isArray(json.balance_infos)) return { reason: 'unsupported' }
  const balance = pickBalance(json.balance_infos)
  if (!balance) return { reason: 'unsupported' }
  const result = {
    connected: true,
    plan: 'API',
    source: 'DeepSeek API',
    windows: [],
    labels: [],
    balance: { amount: balance.amount, currency: balance.currency },
    updated: now,
  }
  if (!json.is_available) result.error = 'Balance too low for API calls.'
  return result
}

export async function deepseekUsage(options = {}) {
  const home = options.home ?? homedir()
  const env = options.env ?? process.env
  const fetchImpl = options.fetch ?? globalThis.fetch
  const key = await credential(home, env)
  if (!key) return { reason: 'missing' }
  let response
  try {
    response = await fetchImpl(url, {
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    })
  } catch {
    return { reason: 'timeout' }
  }
  if (response.status === 401) return { reason: 'signed-out' }
  if (!response.ok) return { reason: 'unsupported' }
  let json
  try {
    json = await response.json()
  } catch {
    return { reason: 'unsupported' }
  }
  return parseDeepseek(json, Date.now())
}
