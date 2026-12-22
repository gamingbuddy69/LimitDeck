// Only fixed commands and arguments are used here. Never forward raw CLI output to clients.
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { readFile, readdir, access } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { homedir } from 'node:os'
import { constants } from 'node:fs'
import { createHash } from 'node:crypto'
import { store } from './claude-setup.mjs'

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
// Windows apps and npm shims live in many places. App aliases in WindowsApps are skipped on purpose:
// there, "claude" opens the Claude desktop app instead of the command-line tool.
export async function windowsTool(name, home = homedir(), env = process.env) {
  const roaming = env.APPDATA || join(home, 'AppData', 'Roaming')
  const local = env.LOCALAPPDATA || join(home, 'AppData', 'Local')
  const folders = (env.PATH ?? env.Path ?? '')
    .split(';')
    .map((dir) => dir.trim().replace(/^"|"$/g, ''))
    .filter((dir) => dir && !/[\\/](?:WindowsApps|AnthropicClaude)(?:[\\/]|$)/i.test(dir))
  folders.push(
    join(home, '.local', 'bin'),
    join(home, '.opencode', 'bin'),
    join(home, '.bun', 'bin'),
    join(home, 'scoop', 'shims'),
    join(roaming, 'npm'),
    join(local, 'pnpm'),
    join(local, 'Volta', 'bin'),
    join(local, 'Microsoft', 'WinGet', 'Links'),
  )
  const files = folders.flatMap((dir) => ['.exe', '.cmd'].map((ext) => join(dir, name + ext)))
  if (name === 'opencode') files.push(join(local, 'OpenCode', 'opencode-cli.exe'))
  if (name === 'claude') {
    const packages = (await readdir(join(local, 'Packages')).catch(() => [])).filter((n) => /^Claude_/i.test(n))
    for (const base of [roaming, ...packages.map((n) => join(local, 'Packages', n, 'LocalCache', 'Roaming'))]) {
      const versions = await readdir(join(base, 'Claude', 'claude-code')).catch(() => [])
      for (const version of versions
        .filter((n) => /^\d+\.\d+\.\d+/.test(n))
        .sort((a, b) => b.localeCompare(a, 'en', { numeric: true })))
        files.push(join(base, 'Claude', 'claude-code', version, 'claude.exe'))
    }
  }
  for (const file of files) {
    try {
      await access(file, constants.X_OK)
      return file
    } catch {}
  }
  return null
}
export const findTool = (name) => (process.platform === 'win32' ? windowsTool(name) : macTool(name))
export function startTool(file, args, options = {}) {
  const env = { ...process.env, NO_COLOR: '1' }
  delete env.OPENCODE_GO_API_KEY
  if (process.platform === 'darwin') env.PATH = [dirname(file), env.PATH, dirname(process.execPath)].join(':')
  // Only npm shims need cmd.exe. Starting an .exe directly is faster and can be stopped cleanly.
  const shell = process.platform === 'win32' && /\.(cmd|bat)$/i.test(file)
  return spawn(shell ? `"${file}"` : file, shell ? args.map((arg) => arg || '""') : args, {
    env,
    windowsHide: true,
    shell,
    ...options,
  })
}
export function stopTool(child) {
  if (process.platform !== 'win32' || !child.pid) return child.kill()
  // A shim starts the real tool as a child, so stop the whole tree.
  spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on(
    'error',
    () => child.kill(),
  )
}
async function run(command, args, timeout) {
  const file = await findTool(command)
  if (!file) return { reason: 'missing' }
  return new Promise((resolve) => {
    const child = startTool(file, args, { stdio: ['ignore', 'pipe', 'ignore'], cwd: homedir() })
    let out = ''
    const finish = (result) => {
      clearTimeout(timer)
      resolve(result)
    }
    const timer = setTimeout(() => {
      stopTool(child)
      child.stdout.destroy()
      finish({ reason: 'timeout' })
    }, timeout)
    child.stdout.setEncoding('utf8').on('data', (part) => {
      if (out.length < 512 * 1024) out += part
    })
    child.once('error', (err) => finish({ reason: err.code === 'ENOENT' ? 'missing' : 'unsupported' }))
    child.once('close', (code) => finish({ code, out }))
  })
}
async function cliJson(command, args, timeout = 6500) {
  const { reason, code, out } = await run(command, args, timeout)
  if (reason) return { reason }
  if (code && !(command === 'claude' && code === 1)) return { reason: 'unsupported' }
  const text = out.trim()
  try {
    return { value: JSON.parse(text) }
  } catch {}
  // Some releases print a warning before the JSON.
  const start = text.search(/^(?:\{|"|\[)\s*(?:$|[{"\]])/m)
  if (start > 0) {
    try {
      return { value: JSON.parse(text.slice(start)) }
    } catch {}
  }
  return { reason: 'unsupported' }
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
export async function codexUsage() {
  const file = await findTool('codex')
  if (!file) return { reason: 'missing' }
  return new Promise((resolve) => {
    const child = startTool(file, ['app-server'], { stdio: ['pipe', 'pipe', 'ignore'] })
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
      if (child.exitCode === null) stopTool(child)
      const item = codexReading(account?.account, limits)
      resolve(item.connected ? item : { reason: !account ? 'timeout' : account.account ? 'api' : 'signed-out' })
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
function resetTime(text, now) {
  const rel = text.match(/\bin\s+(?:(\d+)\s*d\w*\s*)?(?:(\d+)\s*h\w*\s*)?(?:(\d+)\s*m\w*)?/i)
  if (rel && (rel[1] || rel[2] || rel[3]))
    return now + ((Number(rel[1] || 0) * 24 + Number(rel[2] || 0)) * 60 + Number(rel[3] || 0)) * 60000
  const clock = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i) || text.match(/\b(\d{1,2}):(\d{2})\b/)
  if (!clock) return null
  const hour = clock[3] ? (Number(clock[1]) % 12) + (/pm/i.test(clock[3]) ? 12 : 0) : Number(clock[1])
  const day = text.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})\b/i)
  const at = new Date(now)
  if (day)
    at.setMonth('janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(day[1].toLowerCase()) / 3, Number(day[2]))
  at.setHours(hour, Number(clock[2] || 0), 0, 0)
  // The text has no year, and a time without a date can mean tomorrow.
  if (at.getTime() <= now) day ? at.setFullYear(at.getFullYear() + 1) : at.setDate(at.getDate() + 1)
  // A limit resets within a week. A later date means the text was not understood.
  return at.getTime() - now <= 32 * 86400000 ? at.getTime() : null
}
// Claude Code prints times in this computer's time zone.
export function claudeUsageText(text, now = Date.now()) {
  const parts = String(text ?? '').split(/^(?=\s*current (?:session|week))/im)
  return [/^\s*current session/i, /^\s*current week(?! \((?!all))/i].map((label) => {
    const part = parts.find((p) => label.test(p))
    const value = part?.match(/(\d{1,3}(?:\.\d+)?)\s*%\s*(used|left|remaining)/i)
    if (!value) return null
    const reset = part.match(/resets?\b([^\n]*)/i)
    return meter(/used/i.test(value[2]) ? Number(value[1]) : 100 - value[1], reset ? resetTime(reset[1], now) : null)
  })
}
// "/usage" is answered by Claude Code itself, without a model request. It needs no terminal, so it also
// works with the copy inside the Claude desktop app.
let asked = 0
async function askClaude(dir) {
  if (Date.now() - asked < 120000) return
  asked = Date.now()
  const { value } = await cliJson(
    'claude',
    [
      ...['-p', '/usage', '--output-format', 'json', '--no-session-persistence'],
      ...['--strict-mcp-config', '--setting-sources', ''],
    ],
    12000,
  )
  // An old version may send the text to a model. Never let that happen twice.
  if (value?.num_turns > 0) asked = Infinity
  const windows = claudeUsageText(value?.result)
  if (windows.some(Boolean)) await store(join(dir, 'claude.json'), { windows, updated: Date.now() }).catch(() => {})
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
    if (lastAccount !== undefined && signature !== lastAccount) {
      changedAt = lastCheck
      if (Number.isFinite(asked)) asked = 0
    }
    lastCheck = Date.now()
    lastAccount = signature
    if (!account) return { reason: auth.loggedIn ? 'api' : 'signed-out' }
    await askClaude(dir)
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
        ? { error: 'Last Claude reading. Claude Code did not report newer usage.' }
        : {}),
    }
  }
  return account
    ? { ...account, error: 'Claude Code is connected but did not report usage yet. Use Claude once, then refresh.' }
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
  if ([401, 403].includes(res.status)) return { refused: true }
  if (!res.ok) return {}
  const json = await res.json()
  const windows = goWindows(json)
  return windows.some(Boolean)
    ? { connected: true, plan: goPlan(json), source: 'OpenCode Go', windows, updated: Date.now() }
    : {}
}
const toolNames = {
  opencode: 'OpenCode Zen',
  'opencode-go': 'OpenCode Go',
  anthropic: 'Anthropic',
  openai: 'OpenAI',
  google: 'Google',
  deepseek: 'DeepSeek',
  openrouter: 'OpenRouter',
  'github-copilot': 'GitHub Copilot',
}
// OpenCode 1.x keeps its sign-ins in this file and has no JSON command for them.
export async function savedConnections(
  file = join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'opencode', 'auth.json'),
) {
  let saved
  try {
    saved = JSON.parse(await readFile(file, 'utf8'))
  } catch {
    return null
  }
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return null
  const key = (id) => (typeof saved[id]?.key === 'string' && /^[\x21-\x7e]+$/.test(saved[id].key) ? saved[id].key : '')
  return {
    goKey: key('opencode-go') || key('opencode'),
    links: integrations(
      Object.keys(saved).map((id) => ({ id, name: toolNames[id] ?? id, connections: [{}] })),
    ),
  }
}
let jsonCommands = true
const isConsole = (link) => ['opencode', 'opencode-go', 'opencode-zen'].includes(link.id)
// A key that was pasted into LimitDeck.
async function pastedKey(dir) {
  try {
    const key = JSON.parse(await readFile(join(dir, 'keys.json'), 'utf8')).go
    return typeof key === 'string' ? key : ''
  } catch {
    return ''
  }
}
export async function openCodeUsage(dir) {
  const saved = await savedConnections()
  const pasted = dir ? await pastedKey(dir) : ''
  // OpenCode itself reads OPENCODE_API_KEY, so many computers have only that one.
  const key = process.env.OPENCODE_GO_API_KEY || pasted || saved?.goKey || process.env.OPENCODE_API_KEY
  const { refused, ...answer } = key ? await goByKey(key).catch(() => ({})) : {}
  let item = answer
  let links = saved?.links ?? []
  let reason
  if (!item.windows && jsonCommands) {
    const list = await cliJson('opencode', ['auth', 'list', '--format', 'json'], 5000)
    if (list.reason === 'unsupported') jsonCommands = false
    reason = list.reason
    const rows = list.value
    const listed = integrations(rows?.integrations ?? rows?.providers ?? rows)
    links = [...new Map([...links, ...listed].map((link) => [link.id, link])).values()]
    if (listed.some(isConsole))
      item = workspaceReading(
        (await cliJson('opencode', ['api', 'GET', '/api/experimental/usage/limits'], 8500)).value,
      )
  }
  const consoleLink = links.find(isConsole)
  if (!item.windows && !item.budget && (key || consoleLink)) {
    item = {
      ...item,
      connected: true,
      source: 'OpenCode',
      plan: item.plan || ({ 'opencode-go': 'Go', 'opencode-zen': 'Zen' }[consoleLink?.id] ?? ''),
      error: refused
        ? 'OpenCode did not accept the API key. Copy a new key from the OpenCode website and paste it here.'
        : 'OpenCode is connected but reports no Go limits. If you have a Go plan, paste an API key from the workspace that has the plan.',
    }
  }
  if (!item.connected) item.reason = !saved && ['missing', 'timeout'].includes(reason) ? reason : 'signed-out'
  return { ...item, ...(pasted ? { pasted: true } : {}), links: links.filter((link) => !isConsole(link)) }
}
