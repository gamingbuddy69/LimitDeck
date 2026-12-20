import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, mkdir, rm } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { codexWindows, goWindows, claudeWindows, validManual } from './usage.mjs'
const when = Date.UTC(2035, 0, 1)
test('Codex maps by duration and preserves a zero balance', () => {
  assert.deepEqual(
    codexWindows({
      rateLimitsByLimitId: {
        codex: {
          primary: { usedPercent: 100, windowDurationMins: 10080 },
          secondary: { usedPercent: 72, windowDurationMins: 300, resetsAt: when / 1000 },
        },
      },
    }),
    [
      { left: 28, reset: when },
      { left: 0, reset: null },
    ],
  )
  assert.deepEqual(codexWindows({ rateLimits: { primary: { usedPercent: 32, windowDurationMins: 60 } } }), [
    null,
    null,
  ])
})
test('Claude handles missing windows and fractional percentages', () => {
  assert.deepEqual(claudeWindows({ five_hour: { used_percentage: 38.01, resets_at: when / 1000 } }), [
    { left: 62, reset: when },
    null,
  ])
})
test('Go understands ISO dates and uses all 3 meters', () => {
  assert.deepEqual(
    goWindows({
      usage: {
        rolling: { percent: 0, resetsAt: new Date(when).toISOString() },
        weekly: { percent: 100 },
        monthly: { percent: 50 },
      },
    }),
    [
      { left: 100, reset: when },
      { left: 0, reset: null },
      { left: 50, reset: null },
    ],
  )
})
test('Reject invalid manual readings', () => {
  const valid = { left: 0, reset: null }
  assert.equal(validManual('go', [valid, null, null]), true)
  for (const body of [
    [null, null],
    [valid],
    [valid, { left: 101, reset: null }],
    [{ left: 25, reset: 1 }, null],
  ])
    assert.equal(validManual('codex', body), false)
  assert.equal(validManual('other', null), false)
})
test('Claude integration retains settings, ignores prompt contents and removes cleanly', async (t) => {
  const home = await mkdtemp(join(process.cwd(), '.test-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  const dir = join(home, '.claude')
  await mkdir(dir)
  const path = join(dir, 'settings.json')
  const run = (args = [], input = '') => {
    const result = spawnSync(process.execPath, ['claude.mjs', ...args], {
      input,
      env: { ...process.env, HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: dir },
    })
    assert.equal(result.status, 0, String(result.stderr))
  }
  const config = { theme: 'light', statusLine: { command: 'my-custom-command' } }
  await writeFile(path, JSON.stringify(config))
  run(['install'])
  assert.deepEqual(JSON.parse(await readFile(path)), config)
  delete config.statusLine
  await writeFile(path, JSON.stringify(config))
  run(['install'])
  assert.match(JSON.parse(await readFile(path)).statusLine.command, /claude.mjs/)
  run([], JSON.stringify({ session_id: 'private', rate_limits: { seven_day: { used_percentage: 55 } } }))
  const snapshot = await readFile(join(home, '.limitdeck', 'claude.json'), 'utf8')
  assert(!snapshot.includes('private'))
  assert.equal(JSON.parse(snapshot).windows[1].left, 45)
  run(['remove'])
  assert.deepEqual(JSON.parse(await readFile(path)), config)
})

import { claudeAccount, codexReading, integrations, workspaceReading, tier } from './discovery.mjs'
test('Codex uses the reported plan and does not assume Plus or expose account details', () => {
  const account = { type: 'chatgpt', email: 'private@example.com', planType: 'business' }
  const data = codexReading(account, { rateLimits: { primary: { usedPercent: 79 } } })
  assert.equal(data.plan, 'Business')
  assert.equal(data.windows[0].left, 21)
  assert.ok(!JSON.stringify(data).includes('private'))
  assert.equal(codexReading(undefined, { rateLimits: { planType: 'pro' } }).plan, 'Pro')
  assert.equal(codexReading({ type: 'chatgpt' }, {}).plan, '')
  assert.deepEqual(codexReading(null, { rateLimits: { planType: 'plus' } }), {})
  assert.deepEqual(codexReading({ type: 'apiKey' }, {}), {})
  assert.equal(tier('unrecognized', 'enterprise'), 'Enterprise')
  assert.equal(tier('<script>'), '')
})
test('Claude selects Max tier, rejects API access and never copies an email', () => {
  const auth = {
    loggedIn: true,
    authMethod: 'claude.ai',
    planTier: 'max_5x',
    subscriptionType: 'max',
    email: 'personal',
  }
  assert.deepEqual(claudeAccount(auth), { connected: true, source: 'Claude Code', plan: 'Max 5×' })
  assert.equal(claudeAccount({ ...auth, loggedIn: false }), null)
  assert.equal(claudeAccount({ ...auth, authMethod: 'api_key' }), null)
  assert.equal(claudeAccount({ ...auth, planTier: null, subscriptionType: 'pro' }).plan, 'Pro')
})
test('OpenCode only shares integration names with connections', () => {
  const connection = { label: 'user@example.com', credentialID: 'secret' }
  assert.deepEqual(
    integrations([
      { id: 'google', name: 'Google Gemini', connections: [connection] },
      { id: 'unused', connections: [] },
      { id: 'other', name: '<img src=x>', connections: [connection] },
      { id: 'invalid|id', connections: [connection] },
    ]),
    [
      { id: 'google', name: 'Google Gemini' },
      { id: 'other', name: 'other' },
    ],
  )
  assert.deepEqual(integrations({}), [])
})
test('OpenCode CLI separates Go and Console limits and ignores model-specific budgets', () => {
  const budget = { coverage: 'all', per: 'set', limit: 50, spent: 11, resetsAt: when }
  const result = workspaceReading({
    data: {
      go: { weekly: { percent: 33, resetsAt: when } },
      budgets: [budget, { ...budget, spent: 49, coverage: 'models' }],
      workspace: { name: 'private' },
    },
  })
  assert.equal(result.plan, 'Go')
  assert.equal(result.windows[1].left, 67)
  assert.equal(result.windows[1].reset, when)
  assert.equal(result.budget.left, 78)
  assert.ok(!JSON.stringify(result).includes('private'))
  const standalone = workspaceReading({ data: { budgets: [budget] } })
  assert.equal(standalone.plan, 'Console')
  assert.equal(standalone.windows, undefined)
  assert.deepEqual(workspaceReading({ data: null }), {})
})

import { phoneSync, snapshot } from './phone.mjs'
test('iCloud widget shares counts but omits account and session metadata', async () => {
  const data = {
    codex: {
      connected: true,
      plan: 'Plus',
      windows: [{ left: 92, reset: when }, { left: 0 }],
      updated: Date.now(),
      sessions: [123456, 456789],
      email: 'private',
    },
    go: { links: [{ name: 'private' }] },
  }
  const result = snapshot(data)
  assert.equal(result.plans.length, 1)
  assert.equal(result.plans[0].count, 2)
  assert.equal(result.plans[0].windows[1].left, 0)
  assert.doesNotMatch(JSON.stringify(result), /private|123456|456789/)
  const script = await readFile('macOS/iPhone.js', 'utf8')
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
  const run = new AsyncFunction(
    'config',
    'ListWidget',
    'Color',
    'Script',
    'FileManager',
    'Font',
    'args',
    script,
  )
  for (const widgetFamily of ['small', 'medium', 'large']) {
    const lines = []
    class View {
      setPadding() {}
      addText(s) {
        lines.push(s)
        return {}
      }
      addStack() {
        return new View()
      }
      addSpacer() {}
    }
    const fm = {
      iCloud: () => ({
        joinPath: () => '',
        documentsDirectory: () => '',
        downloadFileFromiCloud: async () => {},
        readString: () => JSON.stringify(result),
      }),
    }
    await run(
      { widgetFamily },
      View,
      View,
      { setWidget() {}, complete() {} },
      fm,
      { boldMonospacedSystemFont() {}, regularMonospacedSystemFont() {} },
      {},
    )
    assert.ok(lines.includes('ChatGPT Plus'))
    assert.match(lines.join(' '), /92%/)
  }
})
test('iPhone setup waits for Scriptable, installs once and stops updates on request', async (t) => {
  const home = await mkdtemp(join(process.cwd(), '.test-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  const phone = await phoneSync(home, home)
  assert.equal(phone.info().enabled, false)
  await phone.change(true, {})
  assert.equal(phone.info().problem, 'missing')
  const folder = join(home, 'Library', 'Mobile Documents', 'iCloud~dk~simonbs~Scriptable', 'Documents')
  await mkdir(folder, { recursive: true })
  await phone.change(true, {})
  assert.equal(phone.info().enabled, true)
  const file = join(folder, 'LimitDeck-status.json')
  const installed = join(folder, 'LimitDeck.js')
  assert.equal(await readFile(installed, 'utf8'), await readFile('macOS/iPhone.js', 'utf8'))
  const after = await phoneSync(home, home)
  await after.update({ claude: { connected: true, plan: 'Max' } })
  assert.equal(JSON.parse(await readFile(file)).plans[0].name, 'Claude Max')
  await after.change(false)
  await after.update({})
  assert.equal(JSON.parse(await readFile(file)).plans[0].name, 'Claude Max')
  await writeFile(installed, 'user script')
  await after.change(true, {})
  assert.equal(after.info().problem, 'conflict')
  assert.equal(await readFile(installed, 'utf8'), 'user script')
})

import { runInNewContext } from 'node:vm'
import { macTool } from './discovery.mjs'
const readerSource = await readFile('public/usage-page.js', 'utf8')
function pageReader(url, id, text, login = false) {
  return runInNewContext('(()=>{' + readerSource + '\nreturn visibleUsage(provider)})()', {
    provider: id,
    location: new URL(url),
    document: { querySelector: (s) => (s === 'input[type=password]' ? login : { innerText: text }) },
  })
}
test('isolated page reader limits outputs to recognized usage readings', () => {
  const text =
    'Claude Max\nprivate@example.org\nCurrent session\nResets in 2 hr 5 min\n28% used\nWeekly limits\nAll models\n70% used\nSonnet only\n4% used'
  const url = 'https://claude.ai/settings/usage'
  assert.equal(pageReader(url, 'claude', text), '2,72,30,-1,125,0,0')
  assert.equal(pageReader(url, 'claude', text, true), '')
  for (const other of [
    'http://claude.ai/settings/usage',
    'https://claude.ai/chat/123',
    'https://claude.ai.example.org/settings/usage',
    'https://opencode.ai/go',
  ])
    assert.equal(pageReader(other, 'claude', text), '')
  const go = 'Go subscription\n5-hour limit 100% used\nWeekly 25% remaining\nMonthly 90% used'
  assert.equal(pageReader('https://opencode.ai/workspace/wrk_xyz/go', 'go', go), '4,0,25,10,0,0,0')
  assert.equal(pageReader('https://opencode.ai/workspace/wrk_xyz/keys', 'go', go), '')
  assert.equal(pageReader(url, 'claude', 'Current session · loading...'), '')
})
test('Mac launcher finds versioned Node tools and desktop app executables', async (t) => {
  const home = await mkdtemp(join(process.cwd(), '.test-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  const apps = join(home, 'Applications')
  const tool = async (path, name) => {
    const dir = join(home, path)
    await mkdir(dir, { recursive: true })
    const file = join(dir, name)
    await writeFile(file, '', { mode: 0o700 })
    return file
  }
  const go = await tool('Applications/OpenCode.app/Contents/MacOS', 'opencode-cli')
  const claude = await tool(
    'Library/Application Support/Claude/claude-code/2.1.100/claude.app/Contents/MacOS',
    'claude',
  )
  assert.equal(await macTool('opencode', home, '', apps), go)
  assert.equal(await macTool('claude', home, '', apps), claude)
  const nvm = await tool('.nvm/versions/node/v22.1.0/bin', 'claude')
  assert.equal(await macTool('claude', home, '', apps), nvm)
})

test('Codex usage reader checks origin, path and direction of percentages', () => {
  const url = 'https://chatgpt.com/codex/settings/usage'
  const text =
    'ChatGPT Business\n5 hour usage limit\n72% remaining\nWeekly usage limit 11% used\nCode review 40% left'
  assert.equal(pageReader(url, 'codex', text), '3,72,89,-1,0,0,0')
  assert.equal(pageReader(url, 'codex', '5h limit 5%'), '')
  assert.equal(pageReader(url, 'codex', text, true), '')
  assert.equal(pageReader('https://chatgpt.com/', 'codex', text), '')
  assert.equal(pageReader('https://example.org/codex/settings/usage', 'codex', text), '')
})
