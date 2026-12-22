import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { windowsTool, claudeUsageText, savedConnections, openCodeUsage, startTool, stopTool } from './discovery.mjs'
import { snapshot } from './phone.mjs'

async function folder(t) {
  const dir = await mkdtemp(join(tmpdir(), 'limitdeck-discovery-'))
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }))
  const tool = async (path) => {
    const file = join(dir, path)
    await mkdir(join(file, '..'), { recursive: true })
    await writeFile(file, '', { mode: 0o700 })
    return file
  }
  const env = {
    APPDATA: join(dir, 'AppData', 'Roaming'),
    LOCALAPPDATA: join(dir, 'AppData', 'Local'),
    PATH: '',
  }
  return { dir, tool, env }
}

test('Windows finds the Claude Code copy inside the Claude desktop app, newest first', async (t) => {
  const { dir, tool, env } = await folder(t)
  assert.equal(await windowsTool('claude', dir, env), null)
  const store = await tool('AppData/Local/Packages/Claude_abc/LocalCache/Roaming/Claude/claude-code/2.1.300/claude.exe')
  assert.equal(await windowsTool('claude', dir, env), store)
  await tool('AppData/Roaming/Claude/claude-code/2.1.99/claude.exe')
  const newest = await tool('AppData/Roaming/Claude/claude-code/2.1.119/claude.exe')
  assert.equal(await windowsTool('claude', dir, env), newest)
  const own = await tool('.local/bin/claude.exe')
  assert.equal(await windowsTool('claude', dir, env), own)
})

test('Windows never starts an app alias such as the Claude desktop app itself', async (t) => {
  const { dir, tool, env } = await folder(t)
  await tool('AppData/Local/Microsoft/WindowsApps/claude.exe')
  await tool('AppData/Local/AnthropicClaude/claude.exe')
  env.PATH = [join(env.LOCALAPPDATA, 'Microsoft', 'WindowsApps'), join(env.LOCALAPPDATA, 'AnthropicClaude')].join(';')
  assert.equal(await windowsTool('claude', dir, env), null)
  const npm = await tool('AppData/Roaming/npm/claude.cmd')
  assert.equal(await windowsTool('claude', dir, env), npm)
})

test('Claude plan usage text becomes the five-hour and weekly meters', () => {
  const now = new Date(2026, 11, 21, 13, 0).getTime()
  const text = `You are currently using your subscription to power your Claude Code usage

Current session: 38% used · resets 3:30pm (Europe/Paris)
Current week (all models): 55% used · resets Dec 24, 9am (Europe/Paris)
Current week (Sonnet only): 12% used · resets Dec 24, 9am (Europe/Paris)`
  assert.deepEqual(claudeUsageText(text, now), [
    { left: 62, reset: new Date(2026, 11, 21, 15, 30).getTime() },
    { left: 45, reset: new Date(2026, 11, 24, 9, 0).getTime() },
  ])
  const past = claudeUsageText('Current session: 5% used · resets 1am', now)
  assert.equal(past[0].reset, new Date(2026, 11, 22, 1, 0).getTime())
  const year = claudeUsageText('Current week (all models)\n 5% used\n Resets Jan 2 at 09:15', now)
  assert.deepEqual(year, [null, { left: 95, reset: new Date(2027, 0, 2, 9, 15).getTime() }])
  assert.equal(claudeUsageText('Current session: 5% used · resets in 2h 5m', now)[0].reset, now + 125 * 60000)
  assert.deepEqual(claudeUsageText('Current session: 5% used', now)[0], { left: 95, reset: null })
  assert.deepEqual(claudeUsageText('Estimated cost: $0.0000\nUsage: 0 input, 0 output', now), [null, null])
  assert.deepEqual(claudeUsageText(undefined, now), [null, null])
})

test('OpenCode connections come from its sign-in file without exposing keys', async (t) => {
  const { dir } = await folder(t)
  const file = join(dir, 'opencode', 'auth.json')
  assert.equal(await savedConnections(file), null)
  await mkdir(join(dir, 'opencode'))
  await writeFile(
    file,
    JSON.stringify({
      'opencode-go': { type: 'api', key: 'go-secret' },
      anthropic: { type: 'oauth', access: 'other-secret' },
      '<script>': { type: 'api', key: 'x' },
    }),
  )
  const saved = await savedConnections(file)
  assert.equal(saved.goKey, 'go-secret')
  assert.deepEqual(saved.links, [
    { id: 'opencode-go', name: 'OpenCode Go' },
    { id: 'anthropic', name: 'Anthropic' },
  ])

  process.env.XDG_DATA_HOME = dir
  const real = globalThis.fetch
  t.after(() => {
    globalThis.fetch = real
    delete process.env.XDG_DATA_HOME
  })
  let sent
  globalThis.fetch = async (url, options) => {
    sent = options.headers.Authorization
    return Response.json({ usage: { rolling: { percent: 30, resetsAt: Date.now() + 1000 } } })
  }
  const item = await openCodeUsage()
  assert.equal(sent, 'Bearer go-secret')
  assert.equal(item.connected, true)
  assert.equal(item.windows[0].left, 70)
  assert.ok(!JSON.stringify(item).includes('secret'))
  globalThis.fetch = async () => new Response('', { status: 404 })
  const blocked = await openCodeUsage()
  assert.equal(blocked.connected, true)
  assert.equal(blocked.reason, undefined)
  assert.match(blocked.error, /no Go limits/)
})

test(
  'Windows starts an npm shim in a folder with spaces and stops its whole tree',
  {
    skip: process.platform !== 'win32',
  },
  async (t) => {
    const { dir } = await folder(t)
    const file = join(dir, 'my tools', 'tool.cmd')
    await mkdir(join(dir, 'my tools'))
    await writeFile(
      join(dir, 'my tools', 'tool.js'),
      'console.log(JSON.stringify(process.argv.slice(2))); setInterval(() => {}, 1000)',
    )
    await writeFile(file, `@"${process.execPath}" "%~dp0tool.js" %*\r\n`)
    const child = startTool(file, ['-p', '/usage', '--setting-sources', ''], { stdio: ['ignore', 'pipe', 'ignore'] })
    const line = await new Promise((resolve) => child.stdout.once('data', (data) => resolve(String(data).trim())))
    assert.deepEqual(JSON.parse(line), ['-p', '/usage', '--setting-sources', ''])
    // The output closes only after the inner process stops too.
    const closed = new Promise((resolve) => child.once('close', resolve))
    stopTool(child)
    await closed
  },
)

// Run a test against the real server, then stop it. Windows cannot delete the folder while a process uses it,
// and t.after() hooks run in the order they were added, so the server must stop before the test ends.
// The path is empty because the user's own tools must not run here: OpenCode leaves a service in the folder.
async function withServer(dir, check, more = {}) {
  const { spawn } = await import('node:child_process')
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => name.toUpperCase() !== 'PATH'))
  const server = spawn(process.execPath, ['server.mjs'], {
    env: { ...env, PATH: '', HOME: dir, USERPROFILE: dir, APPDATA: dir, LOCALAPPDATA: dir, ...more },
    stdio: 'ignore',
  })
  const stopped = new Promise((resolve) => server.once('exit', resolve))
  try {
    await check(server)
  } finally {
    server.kill()
    await stopped
  }
}

test('the local server answers a widget before slow tools finish', async (t) => {
  const { dir, tool } = await folder(t)
  const wait = 'setTimeout(() => {}, 1500)'
  if (process.platform === 'win32')
    await writeFile(await tool('.local/bin/opencode.cmd'), `@"${process.execPath}" -e "${wait}"\r\n`)
  else await writeFile(await tool('.local/bin/opencode'), `#!${process.execPath}\n${wait}\n`)
  await withServer(dir, async () => {
    const get = () =>
      fetch('http://127.0.0.1:4731/usage', { headers: { 'X-LimitDeck-Partial': '1' } }).then((r) => r.json())
    let result
    for (let i = 0; i < 60 && !result; i++) {
      await new Promise((resolve) => setTimeout(resolve, 100))
      result = await get().catch(() => null)
    }
    assert.ok(result.checking.includes('go'), 'the slow tool is still being checked')
    assert.equal(result.signingIn, null)
    for (let i = 0; i < 100 && result.checking.length; i++) {
      await new Promise((resolve) => setTimeout(resolve, 200))
      result = await get()
    }
    assert.deepEqual(result.checking, [])
    assert.deepEqual(Object.keys(result.data).sort(), [
      'claude',
      'codex',
      'copilot',
      'cursor',
      'deepseek',
      'gemini',
      'go',
    ])
  })
})

test('a paired phone also gets the summary for its widget, and the summary has nothing private', async (t) => {
  const { dir, tool } = await folder(t)
  // This Claude Code tells LimitDeck the name of the account. One session started today.
  const account = { loggedIn: true, authMethod: 'claude.ai', subscriptionType: 'max', email: 'private@example.com' }
  const usage = { result: 'Current session: 38% used\nCurrent week (all models): 55% used' }
  const code = `const [account, usage] = ${JSON.stringify([account, usage])}
console.log(JSON.stringify(process.argv.includes('/usage') ? usage : account))`
  if (process.platform === 'win32') {
    await writeFile(await tool('.local/bin/claude.js'), code)
    await writeFile(await tool('.local/bin/claude.cmd'), `@"${process.execPath}" "%~dp0claude.js" %*\r\n`)
  } else await writeFile(await tool('.local/bin/claude'), `#!${process.execPath}\n${code}\n`)
  await tool('.claude/projects/app/01234567-89ab-cdef-0123-456789abcdef.jsonl')
  const check = async () => {
    // Tailscale Serve adds this header to each request from another device.
    const phone = { 'X-Forwarded-For': '100.64.0.7' }
    const ask = (headers) => fetch('http://127.0.0.1:4731/usage', { headers })
    let refused
    for (let i = 0; i < 60 && !refused; i++) {
      await new Promise((resolve) => setTimeout(resolve, 100))
      refused = await ask(phone).catch(() => null)
    }
    assert.equal(refused?.status, 401)
    assert.deepEqual(await refused.json(), {})
    const token = await readFile(join(dir, '.limitdeck', 'pairing-key'), 'utf8')
    const { summary, ...before } = await (await ask({ ...phone, Authorization: 'Bearer ' + token })).json()
    // Widgets that are already on a phone read these fields.
    assert.deepEqual(Object.keys(before), ['remote', 'data'])
    assert.equal(before.remote, true)
    const { claude } = before.data
    assert.deepEqual([claude.plan, claude.windows[0].left, claude.windows[1].left], ['Max', 62, 45])
    assert.equal(claude.sessions.length, 1)
    assert.ok(summary, 'the answer has the summary')
    assert.deepEqual(summary, snapshot(before.data, summary.updated))
    assert.deepEqual([summary.plans[0].name, summary.plans[0].count], ['Claude Max', 1])
    for (const secret of ['private', token, claude.sessions[0], 'sessions'])
      assert.ok(!JSON.stringify(summary).includes(secret), 'the summary has no ' + secret)
    // The page on the computer does not use the summary.
    assert.equal((await (await ask()).json()).summary, undefined)
  }
  await withServer(dir, check, {
    LIMITDECK_SHARE: 'https://computer.example.ts.net',
    CLAUDE_CONFIG_DIR: join(dir, '.claude'),
  })
})

test('a damaged readings file does not stop the server, and the next save repairs it', async (t) => {
  for (const damaged of ['{"claude":', 'null', '[]']) {
    const { dir } = await folder(t)
    const file = join(dir, '.limitdeck', 'manual.json')
    await mkdir(join(dir, '.limitdeck'))
    await writeFile(file, damaged)
    await withServer(dir, async (server) => {
      let page
      for (let i = 0; i < 60 && !page && server.exitCode === null; i++) {
        await new Promise((resolve) => setTimeout(resolve, 100))
        page = await fetch('http://127.0.0.1:4731/').catch(() => null)
      }
      assert.equal(page?.status, 200, 'the server starts with ' + damaged)
      const save = (id) =>
        fetch('http://127.0.0.1:4731/manual', {
          method: 'POST',
          headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1:4731' },
          body: JSON.stringify({ id, windows: [{ left: 50, reset: null }, null] }),
        })
      // Two sign-in windows can report at the same moment.
      const saved = await Promise.all([save('claude'), save('codex')])
      assert.deepEqual(
        saved.map((r) => r.status),
        [200, 200],
      )
      assert.deepEqual(Object.keys(JSON.parse(await readFile(file, 'utf8'))).sort(), ['claude', 'codex'])
    })
  }
})

test('the server sends each module that the page imports', async (t) => {
  const { dir } = await folder(t)
  const app = await readFile(new URL('./public/app.js', import.meta.url), 'utf8')
  const modules = [...app.matchAll(/import\('\.(\/[\w-]+\.js)'\)|from '\.(\/[\w-]+\.js)'/g)].map((m) => m[1] ?? m[2])
  assert.ok(modules.length)
  await withServer(dir, async (server) => {
    for (const path of modules) {
      let reply
      for (let i = 0; i < 60 && !reply && server.exitCode === null; i++) {
        await new Promise((resolve) => setTimeout(resolve, 100))
        reply = await fetch('http://127.0.0.1:4731' + path).catch(() => null)
      }
      assert.equal(reply?.status, 200, path)
      assert.equal(reply.headers.get('content-type'), 'text/javascript')
    }
  })
})

test('the server stops when the app that started it is gone', async (t) => {
  const { dir } = await folder(t)
  const { spawn } = await import('node:child_process')
  // The app starts the server and is then ended by the Task Manager, so it cannot stop the server itself.
  const start = `const server = require('node:child_process').spawn(process.execPath, ['server.mjs', '--windows'], { stdio: 'ignore' })
    console.log(server.pid)
    setInterval(() => {}, 1000)`
  const env = { ...process.env, HOME: dir, USERPROFILE: dir, APPDATA: dir, LOCALAPPDATA: dir }
  const app = spawn(process.execPath, ['-e', start], { env, stdio: ['ignore', 'pipe', 'inherit'] })
  const pid = Number(await new Promise((resolve) => app.stdout.once('data', resolve)))
  const runs = () => {
    try {
      return process.kill(pid, 0)
    } catch {
      return false
    }
  }
  t.after(() => runs() && process.kill(pid))
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  let ready = false
  for (let i = 0; i < 60 && !ready; i++) {
    await wait(100)
    ready = await fetch('http://127.0.0.1:4731/').then(
      (r) => r.ok,
      () => false,
    )
  }
  assert.ok(ready)
  app.kill('SIGKILL')
  for (let i = 0; i < 60 && runs(); i++) await wait(100)
  assert.equal(runs(), false)
})

test('the Windows app does not use the server of an older LimitDeck', async () => {
  const main = await readFile(new URL('./windows/main.cjs', import.meta.url), 'utf8')
  // An older server that still runs does not send the module that draws the card, so the window would stay empty.
  const start = main.slice(main.indexOf('async function startServer('), main.indexOf('function makeTrayIcon('))
  assert.match(start, /fetch\(`\$\{ORIGIN\}\/glass\.js`/)
  assert.match(start, /Another LimitDeck/)
})

test('the launchers build the phone files at each start, so an update also reaches the phone', async () => {
  for (const file of ['Start on Mac.command', 'Start on Windows.cmd']) {
    const text = await readFile(new URL('./' + encodeURIComponent(file), import.meta.url), 'utf8')
    const line = text.split(/\r?\n/).find((line) => line.includes('build:phone'))
    assert.match(line, /^if .*node_modules.esbuild\b/, file)
  }
})

test('the Windows app listens for messages before it loads the page', async () => {
  const main = await readFile(new URL('./windows/main.cjs', import.meta.url), 'utf8')
  const listens = main.indexOf("ipcMain.on('deck-message'")
  assert.ok(listens > 0 && listens < main.indexOf('await dashboard.loadURL('))
})

test('OpenCode uses a pasted key or OPENCODE_API_KEY, and says when a key is refused', async (t) => {
  const { dir } = await folder(t)
  const { OPENCODE_API_KEY, OPENCODE_GO_API_KEY, XDG_DATA_HOME, PATH } = process.env
  const { fetch } = globalThis
  t.after(() => {
    globalThis.fetch = fetch
    for (const [name, value] of Object.entries({ OPENCODE_API_KEY, OPENCODE_GO_API_KEY, XDG_DATA_HOME, PATH }))
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
  })
  delete process.env.OPENCODE_GO_API_KEY
  process.env.XDG_DATA_HOME = dir
  process.env.PATH = ''
  process.env.OPENCODE_API_KEY = 'from-environment'
  const sent = []
  globalThis.fetch = async (url, options) => {
    sent.push(options.headers.Authorization)
    return Response.json({ usage: { rolling: { percent: 30, resetsAt: Date.now() + 1000 } } })
  }
  assert.equal((await openCodeUsage(dir)).windows[0].left, 70)
  await writeFile(join(dir, 'keys.json'), JSON.stringify({ go: 'pasted-key' }))
  const item = await openCodeUsage(dir)
  assert.equal(item.pasted, true)
  assert.deepEqual(sent, ['Bearer from-environment', 'Bearer pasted-key'])
  assert.ok(!JSON.stringify(item).includes('pasted-key'))
  globalThis.fetch = async () => new Response('', { status: 401 })
  assert.match((await openCodeUsage(dir)).error, /did not accept the API key/)
})

test('the clear window fills the free screen area, but never the complete screen', async () => {
  const { pane } = (await import('./windows/glass.cjs')).default
  const bounds = { x: 0, y: 0, width: 1920, height: 1080 }
  const workArea = { x: 0, y: 0, width: 1920, height: 1032 }
  assert.deepEqual(pane({ bounds, workArea }), workArea)
  // Without a taskbar, one line stays free. Windows treats a window over the complete screen as a full-screen game.
  assert.deepEqual(pane({ bounds, workArea: bounds }), { ...bounds, height: 1079 })
  const second = { x: 1920, y: -200, width: 2560, height: 1440 }
  assert.deepEqual(pane({ bounds: second, workArea: second }), { ...second, height: 1439 })
})

test('the clear window never hides the programs below it', async () => {
  const { cut } = (await import('./windows/glass.cjs')).default
  const size = { width: 1920, height: 1032 }
  const has = (shape, x, y) => shape.some((r) => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height)
  // Chrome and similar programs stop when one plain rectangle covers them, so each shape needs cut corners.
  for (const area of [
    [700, 300, 500, 318],
    [0, 0, 1920, 1032],
    [1420.5, 714.2, 499.5, 317.8],
    [-40, -40, 60, 60],
    [1915, 1030, 500, 300],
  ]) {
    const shape = cut(area, size)
    assert.equal(shape.length, 2)
    const left = Math.min(...shape.map((r) => r.x))
    const top = Math.min(...shape.map((r) => r.y))
    const right = Math.max(...shape.map((r) => r.x + r.width))
    const bottom = Math.max(...shape.map((r) => r.y + r.height))
    for (const [x, y] of [
      [left, top],
      [right - 1, top],
      [left, bottom - 1],
      [right - 1, bottom - 1],
    ]) {
      assert.ok(!has(shape, x, y), `corner ${x},${y} of ${area}`)
    }
    assert.ok(has(shape, left + 1, top) && has(shape, left, top + 1) && has(shape, right - 1, bottom - 2))
    assert.ok(left >= 0 && top >= 0 && right <= size.width && bottom <= size.height)
    for (const r of shape) for (const n of Object.values(r)) assert.ok(Number.isInteger(n) && n >= 0)
  }
  // A part of a pixel counts, so nothing of the card is cut off.
  const [wide, tall] = cut([10.6, 20.6, 100, 50], size)
  assert.deepEqual([tall.x, wide.y, tall.x + tall.width, wide.y + wide.height], [10, 20, 111, 71])
  const main = await readFile(new URL('./windows/main.cjs', import.meta.url), 'utf8')
  assert.ok(main.includes('setShape('))
  assert.equal(main.split('setShape(').length, main.split('setShape(cut(').length)
})

test('the card keeps on the screen and the cat returns to its place', async () => {
  const { land, union, inside } = await import('./public/glass.js')
  const room = { width: 1920, height: 1032 }
  const spot = { x: 1380, y: 700 }
  const small = { width: 500, height: 318 }
  assert.deepEqual(land(spot, small, room), spot)
  // The full view needs more room, so it moves up and to the left. The place of the cat does not change.
  assert.deepEqual(land(spot, { width: 770, height: 895.4 }, room), { x: 1150, y: 136 })
  assert.deepEqual(land(spot, small, room), spot)
  assert.deepEqual(land({ x: -90, y: -5 }, small, room), { x: 0, y: 0 })
  // On a very small screen the top left corner stays visible.
  assert.deepEqual(land(spot, { width: 770, height: 895 }, { width: 640, height: 480 }), { x: 0, y: 0 })
  assert.deepEqual(union([10, 20, 30, 40], [0, 50, 10, 100]), [0, 20, 40, 130])
  assert.ok(inside([10, 20, 30, 40], [10, 20, 30, 40]) && !inside([10, 20, 30, 41], [10, 20, 30, 40]))
})
