// Only fixed commands and arguments are used here. Never forward raw CLI output to clients.
import { execFile, spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { readFile, readdir, access } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { homedir } from 'node:os'
import { constants } from 'node:fs'
import { createHash } from 'node:crypto'

const tiers = new Map(
  Object.entries({
    free: 'Free',
    go: 'Go',
    plus: 'Plus',
    pro: 'Pro',
    max: 'Max',
    ultra: 'Ultra',
    team: 'Team',
    teams: 'Teams',
    business: 'Business',
    enterprise: 'Enterprise',
    edu: 'Edu',
    education: 'Education',
    k12: 'K-12',
    pro_lite: 'Pro Lite',
    pro_plus: 'Pro Plus',
    pro_5x: 'Pro 5×',
    pro_20x: 'Pro 20×',
    max_5x: 'Max 5×',
    max_20x: 'Max 20×',
    go_plus: 'Go Plus',
    go_teams: 'Go Teams',
    enterprise_cbp: 'Enterprise',
    business_cbp: 'Business',
    chatgpt_business: 'Business',
  }),
)
export function tier(...values) {
  for (const value of values) {
    if (typeof value !== 'string') continue
    const label = tiers.get(value.trim().toLowerCase().replace(/[ -]/g, '_'))
    if (label) return label
  }
  return ''
}
function cliOptions() {
  const env = { ...process.env, NO_COLOR: '1' }
  delete env.OPENCODE_GO_API_KEY
  return { env, windowsHide: true, shell: process.platform === 'win32' }
}
// Finder launches don't inherit shell startup files. Search documented tools and
// versioned installation directories without evaluating a user's shell scripts.
export async function macTool(
  name,
  home = homedir(),
  path = process.env.PATH,
  applications = '/Applications',
) {
  const versions = async (rel, suffix) => {
    const base = join(home, rel)
    const entries = await readdir(base).catch(() => [])
    return entries
      .filter((n) => /^v?\d+\.\d+\.\d+([.-][a-z0-9.-]+)?$/i.test(n))
      .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
      .map((v) => join(base, v, suffix))
  }
  const locations = path
    .split(':')
    .filter((p) => p.startsWith('/'))
    .map((p) => join(p, name))
  for (const dir of [
    '.local/bin',
    '.opencode/bin',
    '.bun/bin',
    '.volta/bin',
    '.npm-global/bin',
    'Library/pnpm',
    '.local/share/mise/shims',
  ])
    locations.push(join(home, dir, name))
  for (const [base, bin] of [
    ['.nvm/versions/node', 'bin'],
    ['.local/share/fnm/node-versions', 'installation/bin'],
    ['Library/Application Support/fnm/node-versions', 'installation/bin'],
    ['.local/share/mise/installs/node', 'bin'],
  ]) {
    locations.push(...(await versions(base, join(bin, name))))
  }
  if (name === 'opencode') {
    for (const dir of [applications, join(home, 'Applications')]) {
      locations.push(join(dir, 'OpenCode.app/Contents/MacOS/opencode-cli'))
      locations.push(join(dir, 'OpenCode.app/Contents/Resources/opencode-cli'))
    }
  }
  if (name === 'claude')
    locations.push(
      ...(await versions(
        'Library/Application Support/Claude/claude-code',
        'claude.app/Contents/MacOS/claude',
      )),
    )
  for (const file of new Set(locations)) {
    try {
      await access(file, constants.X_OK)
      return file
    } catch {}
  }
  return null
}
async function cliJson(command, args, timeout = 6500) {
  const file = process.platform === 'darwin' ? await macTool(command) : command
  if (!file) return { reason: 'missing' }
  const options = cliOptions()
  if (process.platform === 'darwin')
    options.env.PATH = [dirname(file), options.env.PATH, dirname(process.execPath)].join(':')
  return new Promise((resolve) => {
    const child = execFile(file, args, { ...options, timeout, maxBuffer: 512 * 1024 }, (err, out) => {
      if (err?.code === 'ENOENT') return resolve({ reason: 'missing' })
      if (err?.killed) return resolve({ reason: 'timeout' })
      if (err && !(command === 'claude' && err.code === 1)) return resolve({ reason: 'unsupported' })
      const text = out.trim()
      try {
        return resolve({ value: JSON.parse(text) })
      } catch {}
      // Some releases print a warning before the JSON.
      const start = text.search(/^(?:\{|"|\[)\s*(?:$|[{"\]])/m)
      if (start > 0) {
        try {
          return resolve({ value: JSON.parse(text.slice(start)) })
        } catch {}
      }
      return resolve({ reason: 'unsupported' })
    })
    child.stdin?.on('error', () => {})
    child.stdin?.end()
  })
}
function meter(used, reset) {
  if (!Number.isFinite(used)) return null
  return {
    left: Math.max(0, Math.min(100, Math.round(100 - used))),
    reset: Number.isFinite(reset) && reset > 0 ? reset : null,
  }
}
export function goWindows({ usage }) {
  return ['rolling', 'weekly', 'monthly'].map((k) => {
    const w = usage?.[k]
    return meter(w?.percent, typeof w?.resetsAt === 'number' ? w.resetsAt : Date.parse(w?.resetsAt))
  })
}
export function claudeWindows(limits) {
  return ['five_hour', 'seven_day'].map((k) =>
    meter(limits?.[k]?.used_percentage, limits?.[k]?.resets_at * 1000),
  )
}
export function codexWindows(result) {
  const limits = result?.rateLimitsByLimitId?.codex ?? result?.rateLimits
  return [300, 10080].map((duration, i) => {
    const w = [limits?.primary, limits?.secondary].find(
      (item, j) => item && (item.windowDurationMins ? item.windowDurationMins === duration : j === i),
    )
    return meter(w?.usedPercent, w?.resetsAt * 1000)
  })
}
export function codexReading(account, limits) {
  if (account === null || (account?.type && !['chatgpt', 'chatgptAuthTokens'].includes(account.type)))
    return {}
  const bucket = limits?.rateLimitsByLimitId?.codex ?? limits?.rateLimits
  const plan = tier(bucket?.planType, account?.planType, limits?.rateLimits?.planType)
  const windows = codexWindows(limits)
  if (!account && !plan && !windows.some(Boolean)) return {}
  const item = { connected: true, plan, source: 'Codex' }
  if (windows.some(Boolean)) return { ...item, windows, updated: Date.now() }
  return { ...item, error: 'Signed in to Codex. No supported quota windows were reported.' }
}
export function codexUsage() {
  return new Promise((resolve) => {
    const child = spawn('codex', ['app-server'], { ...cliOptions(), stdio: ['pipe', 'pipe', 'ignore'] })
    let done = false,
      account,
      limits,
      wait
    const timeout = setTimeout(finish, 11000)
    function finish() {
      if (done) return
      done = true
      clearTimeout(timeout)
      clearTimeout(wait)
      child.stdin.end()
      child.kill()
      resolve(codexReading(account?.account, limits))
    }
    const send = (m) => child.stdin.write(JSON.stringify(m) + '\n')
    child.once('error', finish)
    child.stdin.on('error', finish)
    child.once('exit', finish)
    createInterface({ input: child.stdout }).on('line', (line) => {
      if (done) return
      let m
      try {
        m = JSON.parse(line)
      } catch {
        return
      }
      if (m?.id === 1) {
        if (m.error) return finish()
        send({ method: 'initialized' })
        send({ id: 2, method: 'account/read', params: { refreshToken: false } })
        send({ id: 3, method: 'account/rateLimits/read', params: { excludeResetCreditDetails: true } })
      } else if (m?.id === 2) {
        account = m.result || {}
        if (account.account === null || limits) finish()
      } else if (m?.id === 3) {
        limits = m.result || {}
        if (account) finish()
        else wait = setTimeout(finish, 500)
      }
    })
    send({
      id: 1,
      method: 'initialize',
      params: { clientInfo: { name: 'limitdeck', title: 'LimitDeck', version: '1.1.0' } },
    })
  })
}

export function claudeAccount(auth) {
  if (auth?.loggedIn !== true || (auth.authMethod && !['claude.ai', 'oauth_token'].includes(auth.authMethod)))
    return null
  return { connected: true, plan: tier(auth.planTier, auth.subscriptionType), source: 'Claude Code' }
}
// Keep the comparison in memory only. A change requires a fresh Claude status line.
let lastAccount,
  lastCheck = 0,
  changedAt = 0
export async function claudeUsage(dir) {
  const result = await cliJson('claude', ['auth', 'status'])
  const auth = result.value
  const account = claudeAccount(auth)
  if (auth && typeof auth.loggedIn === 'boolean') {
    const signature = account
      ? createHash('sha256')
          .update(JSON.stringify([auth.email, auth.orgId, account.plan]))
          .digest('hex')
      : ''
    if (lastAccount !== undefined && signature !== lastAccount) changedAt = lastCheck
    lastCheck = Date.now()
    lastAccount = signature
    if (!account) return { reason: auth.loggedIn ? 'api' : 'signed-out' }
  }
  let reading
  try {
    reading = JSON.parse(await readFile(join(dir, 'claude.json'), 'utf8'))
  } catch {}
  const updated = reading?.updated
  const windows = [0, 1].map((i) => {
    const entry = reading?.windows?.[i]
    return Number.isFinite(entry?.left) ? meter(100 - entry.left, entry.reset) : null
  })
  if (Number.isFinite(updated) && updated >= changedAt && windows.some(Boolean)) {
    return {
      ...account,
      connected: true,
      source: 'Claude Code',
      windows,
      updated,
      ...(!auth || Date.now() - updated > 3600000
        ? { error: 'Last Claude snapshot. Open Claude Code and send a message to update it.' }
        : {}),
    }
  }
  return account
    ? { ...account, error: 'Waiting for the first Claude Code status line reading.' }
    : { reason: result.reason || 'unsupported' }
}

export function integrations(list) {
  if (!Array.isArray(list)) return []
  const found = new Map()
  for (const entry of list) {
    // Read only public integration fields. Connections can contain account labels.
    if (!Array.isArray(entry?.connections) || !entry.connections.length) continue
    if (typeof entry.id !== 'string' || !/^[a-z0-9][a-z0-9_.-]{0,50}$/i.test(entry.id)) continue
    const name =
      typeof entry.name === 'string' && /^[a-z0-9][a-z0-9 ._()+&/-]{0,47}$/i.test(entry.name)
        ? entry.name
        : entry.id
    found.set(entry.id, { id: entry.id, name })
  }
  return [...found.values()]
}
function goPlan(payload) {
  const name = tier(payload.planType, payload.plan)
  return ['Go Plus', 'Go Teams'].includes(name) ? name : 'Go'
}
export function workspaceReading(payload) {
  const info = payload?.data ?? payload
  if (!info?.go && !Array.isArray(info?.budgets)) return {}
  const item = { connected: true, plan: 'Console', source: 'OpenCode', updated: Date.now() }
  const windows = goWindows({ usage: info.go })
  if (windows.some(Boolean)) {
    item.plan = goPlan(info.go)
    item.windows = windows
  }
  // A Console spend budget isn't a Go allowance. Keep the two separate.
  const budgets = Array.isArray(info.budgets) ? info.budgets : []
  const general = budgets.filter(
    (b) =>
      b?.coverage === 'all' &&
      b.per === 'set' &&
      Number.isFinite(b.spent) &&
      Number.isFinite(b.limit) &&
      b.limit > 0,
  )
  const budgetsLeft = general.map((b) => meter((b.spent / b.limit) * 100, b.resetsAt)).filter(Boolean)
  if (budgetsLeft.length) item.budget = budgetsLeft.sort((a, b) => a.left - b.left)[0]
  return item
}
async function goByKey(key) {
  const res = await fetch('https://opencode.ai/inference/go/v1/usage', {
    headers: { Authorization: 'Bearer ' + key },
    redirect: 'error',
    signal: AbortSignal.timeout(9000),
  })
  if (!res.ok) return {}
  const json = await res.json()
  const windows = goWindows(json)
  return windows.some(Boolean)
    ? { connected: true, plan: goPlan(json), source: 'OpenCode Go', windows, updated: Date.now() }
    : {}
}
export async function openCodeUsage() {
  const key = process.env.OPENCODE_GO_API_KEY
  const [list, byKey] = await Promise.all([
    cliJson('opencode', ['auth', 'list', '--format', 'json'], 5000),
    key ? goByKey(key).catch(() => ({})) : {},
  ])
  const rows = list.value
  const links = integrations(rows?.integrations ?? rows?.providers ?? rows)
  const consoleLink = links.find((p) => ['opencode', 'opencode-go', 'opencode-zen'].includes(p.id))
  const other = links.filter((p) => !['opencode', 'opencode-go', 'opencode-zen'].includes(p.id))
  let item = byKey
  if (!key && consoleLink) {
    item = workspaceReading(
      (await cliJson('opencode', ['api', 'GET', '/api/experimental/usage/limits'], 8500)).value,
    )
  }
  if (!item.windows && !item.budget) {
    if (consoleLink)
      item = {
        ...item,
        connected: true,
        source: 'OpenCode',
        plan: item.plan || (consoleLink.id === 'opencode-zen' ? 'Zen' : ''),
      }
    if (key || consoleLink)
      item.error = key
        ? 'Go key unavailable or not covered by a Go plan.'
        : 'OpenCode connection found. No quota reported by this workspace or CLI version.'
  }
  if (!item.connected && !key) item.reason = list.reason || 'signed-out'
  return { ...item, links: other }
}
