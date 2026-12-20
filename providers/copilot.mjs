// Undocumented GitHub endpoint used by VS Code's Copilot extension and open-source usage trackers.
// Field names come from those projects, not from a published spec, so the parser checks every value.
import { execFile } from 'node:child_process'

const endpoint = 'https://api.github.com/copilot_internal/user'
const plans = new Map(
  Object.entries({
    free: 'Free',
    individual: 'Pro',
    individual_pro: 'Pro+',
    business: 'Business',
    enterprise: 'Enterprise',
  }),
)

// Only the GitHub CLI token is used. GITHUB_TOKEN is often a CI token with unrelated scopes.
function ghRun(file, args) {
  return new Promise((resolve) => {
    execFile(file, args, { timeout: 5000, windowsHide: true }, (error, stdout) => {
      if (!error) return resolve({ stdout: String(stdout) })
      if (error.code === 'ENOENT') return resolve({ reason: 'missing' })
      if (error.killed) return resolve({ reason: 'timeout' })
      resolve({ reason: 'signed-out' })
    })
  })
}

function planLabel(raw) {
  if (typeof raw !== 'string') return 'Copilot'
  return plans.get(raw.trim().toLowerCase()) ?? 'Copilot'
}

// percent_remaining is the documented field; entitlement and remaining are a fallback.
function percentLeft(entry) {
  if (Number.isFinite(entry.percent_remaining)) return entry.percent_remaining
  if (Number.isFinite(entry.entitlement) && entry.entitlement > 0 && Number.isFinite(entry.remaining)) {
    return (entry.remaining / entry.entitlement) * 100
  }
  return null
}

// The reset value is a calendar date, sometimes with a time part. Use the UTC start of that day.
function resetAt(value, now) {
  const match = typeof value === 'string' ? /^(\d{4})-(\d{2})-(\d{2})/.exec(value) : null
  if (!match) return null
  const ms = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return Number.isFinite(ms) && ms > now ? ms : null
}

export function parseCopilot(json, now = Date.now()) {
  const unsupported = { reason: 'unsupported' }
  if (!json || typeof json !== 'object') return unsupported
  const snapshots = json.quota_snapshots
  if (!snapshots || typeof snapshots !== 'object') return unsupported
  const all = Object.values(snapshots).filter((s) => s && typeof s === 'object')
  if (!all.length) return unsupported

  const reset = resetAt(json.quota_reset_date ?? json.quota_reset_date_utc, now)
  const windows = []
  const labels = []
  for (const [key, label] of [
    ['premium_interactions', 'Premium'],
    ['chat', 'Chat'],
  ]) {
    const entry = snapshots[key]
    if (!entry || typeof entry !== 'object' || entry.unlimited === true) continue
    const pct = percentLeft(entry)
    if (pct === null) return unsupported
    windows.push({ left: Math.min(100, Math.max(0, Math.round(pct))), reset })
    labels.push(label)
  }

  const base = {
    connected: true,
    plan: planLabel(json.copilot_plan),
    source: 'GitHub Copilot',
    windows,
    labels,
    updated: now,
  }
  if (windows.length) return base
  if (all.every((s) => s.unlimited === true)) return { ...base, error: 'Unlimited plan.' }
  return unsupported
}

export async function copilotUsage(options = {}) {
  const { fetch = globalThis.fetch, run = ghRun } = options
  try {
    const auth = await run('gh', ['auth', 'token'])
    if (auth.reason) return { reason: auth.reason }
    const token = typeof auth.stdout === 'string' ? auth.stdout.trim() : ''
    if (!token) return { reason: 'signed-out' }

    let res
    try {
      res = await fetch(endpoint, {
        headers: {
          Authorization: `token ${token}`,
          Accept: 'application/json',
          'User-Agent': 'LimitDeck',
          'Editor-Version': 'vscode/1.99.0',
          'X-GitHub-Api-Version': '2025-04-01',
        },
        signal: AbortSignal.timeout(8000),
      })
    } catch {
      return { reason: 'timeout' }
    }
    // 404 also means this account has no Copilot subscription.
    if ([401, 403, 404].includes(res.status)) return { reason: 'signed-out' }
    if (!res.ok) return { reason: 'unsupported' }

    let json
    try {
      json = await res.json()
    } catch {
      return { reason: 'unsupported' }
    }
    return parseCopilot(json, Date.now())
  } catch {
    return { reason: 'unsupported' }
  }
}
