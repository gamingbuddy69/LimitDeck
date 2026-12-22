import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { windowsTool, claudeUsageText, savedConnections, openCodeUsage, startTool, stopTool } from './discovery.mjs'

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
async function withServer(dir, check) {
  const { spawn } = await import('node:child_process')
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => name.toUpperCase() !== 'PATH'))
  const server = spawn(process.execPath, ['server.mjs'], {
    env: { ...env, PATH: '', HOME: dir, USERPROFILE: dir, APPDATA: dir, LOCALAPPDATA: dir },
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

test('the window keeps on the screen and the cat returns to its place', async () => {
  const { place } = (await import('./windows/place.cjs')).default
  const area = { x: 0, y: 0, width: 1920, height: 1032 }
  const frame = { width: 16, height: 39 }
  const small = { x: 1380, y: 700, width: 516, height: 287 }
  const big = place({ old: small, area, frame, compact: false, height: 814, home: null })
  assert.deepEqual(big, { x: 1920 - 786, y: 1032 - 853, width: 786, height: 853 })
  assert.deepEqual(place({ old: big, area, frame, compact: true, height: 248, home: { small, big } }), small)
  // A big window that the user moved stays where it is.
  const moved = { ...big, x: 200, y: 100 }
  const back = place({ old: moved, area, frame, compact: true, height: 248, home: { small, big } })
  assert.deepEqual([back.x, back.y], [200, 100])
  assert.equal(place({ old: small, area, frame, compact: false, height: 5000, home: null }).height, 1032)
})
