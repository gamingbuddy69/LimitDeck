'use strict'

const { app, BrowserWindow, Menu, Tray, ipcMain, shell, nativeImage, screen } = require('electron')
const { spawn } = require('node:child_process')
const { readFile, writeFile, mkdir } = require('node:fs/promises')
const { existsSync } = require('node:fs')
const { join } = require('node:path')
const { pane, cut } = require('./glass.cjs')

const PORT = 4731
const ORIGIN = `http://127.0.0.1:${PORT}`
const PROVIDERS = {
  codex: { hosts: ['chatgpt.com'], start: 'https://chatgpt.com/codex/settings/usage' },
  claude: { hosts: ['claude.ai'], start: 'https://claude.ai/settings/usage' },
  go: { hosts: ['opencode.ai', 'console.opencode.ai'], start: 'https://opencode.ai/console' },
}
const externalHosts = new Set([
  'chatgpt.com',
  'openai.com',
  'developers.openai.com',
  'claude.ai',
  'anthropic.com',
  'code.claude.com',
  'opencode.ai',
  'console.opencode.ai',
  'apps.apple.com',
  'aistudio.google.com',
  'github.com',
  'cursor.com',
  'platform.deepseek.com',
])
const usageWindows = new Map()
let dashboard
let tray
let server
let allowQuit = false

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => showDashboard())
  app.whenReady().then(start)
}

function validProviderUrl(provider, value) {
  try {
    const url = new URL(value)
    return (
      url.protocol === 'https:' &&
      !url.port &&
      !url.username &&
      !url.password &&
      PROVIDERS[provider]?.hosts.includes(url.hostname) &&
      url.pathname.startsWith('/')
    )
  } catch {
    return false
  }
}

function sendDashboard(name, detail) {
  if (!dashboard || dashboard.isDestroyed()) return
  const event =
    detail === undefined
      ? `new Event(${JSON.stringify(name)})`
      : `new CustomEvent(${JSON.stringify(name)}, {detail:${JSON.stringify(detail)}})`
  dashboard.webContents.executeJavaScript(`window.dispatchEvent(${event})`).catch(() => {})
}

function validatedReading(provider, raw) {
  if (typeof raw !== 'string' || !/^[-0-9,]{1,60}$/.test(raw)) return false
  const values = raw.split(',').map(Number)
  if (values.length !== 7 || !values.every(Number.isInteger)) return false
  if (values[0] < 0 || values[0] > 6) return false
  return (
    values.slice(1, 4).every((n) => n >= -1 && n <= 100) && values.slice(4).every((n) => n >= 0 && n <= 44640)
  )
}

function providerPage(provider) {
  let state = usageWindows.get(provider)
  if (state) return state
  const page = new BrowserWindow({
    width: 900,
    height: 620,
    minWidth: 600,
    minHeight: 400,
    show: false,
    title: 'Sign in and open your usage page',
    backgroundColor: '#101010',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      backgroundThrottling: false,
    },
  })
  state = { page, active: false, connected: false, reading: false, timer: null, generation: 0, nextCheck: 0 }
  usageWindows.set(provider, state)
  const allowed = (value) => validProviderUrl(provider, value)
  // Sign-in buttons such as Google, Apple and Microsoft open a second window. It gets no extra access.
  page.webContents.setWindowOpenHandler(({ url }) =>
    /^https:\/\//.test(url) || url === 'about:blank'
      ? {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 520,
            height: 680,
            autoHideMenuBar: true,
            webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true },
          },
        }
      : { action: 'deny' },
  )
  page.webContents.on('did-create-window', (popup) => {
    popup.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    popup.webContents.on('will-navigate', (event, target) => {
      if (!/^https:\/\//.test(target)) event.preventDefault()
    })
  })
  page.webContents.on('will-navigate', (event, target) => {
    try {
      // Provider sign-in can redirect through an identity service. Only read the allowlisted usage page.
      if (new URL(target).protocol !== 'https:') event.preventDefault()
    } catch {
      event.preventDefault()
    }
  })
  page.on('close', (event) => {
    if (!allowQuit && state.active) {
      event.preventDefault()
      page.hide()
      state.active = false
      if (!state.connected) sendDashboard('provider-closed')
    }
  })
  page.on('show', keepOnTop)
  page.on('hide', keepOnTop)
  page.on('closed', () => {
    clearInterval(state.timer)
    usageWindows.delete(provider)
    keepOnTop()
  })
  state.load = async (visible) => {
    const saved = await readSaved(provider)
    const target = allowed(saved) ? saved : PROVIDERS[provider].start
    if (!visible && !allowed(saved)) return
    state.generation++
    state.active = true
    state.connected = !visible
    state.nextCheck = 0
    if (visible) {
      page.setTitle('Sign in and open your usage page')
      page.show()
      page.focus()
    }
    await page.loadURL(target)
    if (!state.timer) state.timer = setInterval(() => checkUsage(provider, state), 2000)
  }
  state.stop = async () => {
    state.generation++
    state.active = false
    state.connected = false
    await writeSaved(provider, '')
    page.hide()
    page.webContents.stop()
    page.webContents.loadURL('about:blank').catch(() => {})
  }
  return state
}

let usageScript
async function checkUsage(provider, state) {
  if (!state.active || state.reading || state.page.isDestroyed()) return
  const wc = state.page.webContents
  if (state.nextCheck > 0) {
    if (--state.nextCheck === 0) state.load(false).catch(() => {})
    return
  }
  const current = wc.getURL()
  if (wc.isLoading() || !validProviderUrl(provider, current)) return
  state.page.setTitle(
    `${new URL(current).hostname} · ${provider === 'claude' ? 'Open Settings → Usage' : provider === 'go' ? 'Open Go subscription' : 'Open Codex usage'}`,
  )
  state.reading = true
  const token = state.generation
  try {
    usageScript ||= await readFile(join(app.getAppPath(), 'public', 'usage-page.js'), 'utf8')
    const result = await wc.executeJavaScriptInIsolatedWorld(1001, [
      { code: `(()=>{${usageScript}\nreturn visibleUsage(${JSON.stringify(provider)})})()` },
    ])
    if (token !== state.generation || !state.active || !validatedReading(provider, result)) return
    if (wc.getURL() !== current) return
    const url = new URL(current)
    await writeSaved(provider, `${url.origin}${url.pathname}`)
    if (token !== state.generation || !state.active) return
    sendDashboard('usage-reading', { id: provider, csv: result })
    state.connected = true
    state.nextCheck = 150
    if (state.page.isVisible()) {
      state.page.hide()
      sendDashboard('provider-closed')
      showDashboard()
    }
    // A hidden web app uses much memory and processor time. Close it until the next check.
    wc.loadURL('about:blank').catch(() => {})
  } catch {
    /* A page may be navigating while the reader checks it. */
  } finally {
    state.reading = false
  }
}

const statePath = () => join(app.getPath('userData'), 'provider-pages.json')
async function readSaved(provider) {
  try {
    return JSON.parse(await readFile(statePath(), 'utf8'))[provider] || ''
  } catch {
    return ''
  }
}
let pendingSave = Promise.resolve()
function writeSaved(provider, value) {
  const write = pendingSave.then(() => persistPage(provider, value))
  pendingSave = write.catch(() => {})
  return write
}
async function persistPage(provider, value) {
  await mkdir(app.getPath('userData'), { recursive: true })
  let saved = {}
  try {
    saved = JSON.parse(await readFile(statePath(), 'utf8'))
  } catch {}
  if (value) saved[provider] = value
  else delete saved[provider]
  await writeFile(statePath(), JSON.stringify(saved), { mode: 0o600 })
}

async function startServer() {
  const root = app.getAppPath()
  const bundledNode = join(root, 'runtime', 'node.exe')
  // Packaged builds ship their own runtime; running from source falls back to Node on PATH.
  const node = existsSync(bundledNode) ? bundledNode : 'node'
  server = spawn(node, [join(root, 'server.mjs'), '--windows'], {
    cwd: root,
    windowsHide: true,
    stdio: 'ignore',
    env: {
      ...process.env,
      NODE_OPTIONS: '',
      NODE_PATH: '',
      Path: [
        process.env.Path,
        join(app.getPath('home'), '.local', 'bin'),
        join(app.getPath('home'), '.opencode', 'bin'),
        join(app.getPath('appData'), 'npm'),
      ].join(';'),
    },
  })
  server.once('error', (error) => {
    if (!allowQuit) {
      const { dialog } = require('electron')
      dialog.showErrorBox(
        'LimitDeck could not start',
        `Could not start the bundled Node runtime. ${error.message}`,
      )
      app.quit()
    }
  })
  for (let attempt = 0; attempt < 80; attempt++) {
    if (server.exitCode !== null)
      throw new Error('Another LimitDeck may still use port 4731. Quit it or restart the computer. Then try again.')
    try {
      // The server of an older LimitDeck does not have this file, and the window stays empty without it.
      const response = await fetch(`${ORIGIN}/glass.js`, { signal: AbortSignal.timeout(400) })
      if (response.ok) return
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error('The local LimitDeck server did not become ready on port 4731.')
}

function makeTrayIcon() {
  return nativeImage.createFromPath(join(__dirname, 'LimitDeck.ico')).resize({ width: 16, height: 16 })
}

function updateTrayMenu() {
  const launch = app.getLoginItemSettings({
    name: 'app.limitdeck.desktop',
    path: process.execPath,
  }).openAtLogin
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Show LimitDeck', click: showDashboard },
      { label: 'Hide LimitDeck', click: () => dashboard?.hide() },
      { type: 'separator' },
      // From source, Electron runs from the npx cache, which is not a stable sign-in target.
      {
        visible: app.isPackaged,
        label: 'Launch on sign in',
        type: 'checkbox',
        checked: launch,
        click: (item) => {
          app.setLoginItemSettings({
            name: 'app.limitdeck.desktop',
            openAtLogin: item.checked,
            path: process.execPath,
          })
          updateTrayMenu()
        },
      },
      { type: 'separator' },
      {
        label: 'Quit LimitDeck',
        click: () => {
          allowQuit = true
          app.quit()
        },
      },
    ]),
  )
}

// The cat stays above other programs, but the full view, a dialog or an open sign-in window does not.
let compact = true
function keepOnTop() {
  if (!dashboard || dashboard.isDestroyed()) return
  const top = compact && ![...usageWindows.values()].some((s) => !s.page.isDestroyed() && s.page.isVisible())
  if (dashboard.isAlwaysOnTop() !== top) dashboard.setAlwaysOnTop(top, 'floating')
}

// Fits the clear window to a screen. The page keeps the card inside it.
function fitGlass(display) {
  // A minimized window has no real position. The restore event brings it here again.
  if (!dashboard || dashboard.isDestroyed() || dashboard.isMinimized()) return
  const old = dashboard.getBounds()
  const next = pane(display ?? screen.getDisplayMatching(old))
  if (Object.keys(next).some((k) => Math.abs(next[k] - old[k]) > 2)) dashboard.setBounds(next)
}
let settling
// Windows can move or size the window by itself, for example when a screen is removed. Correct it when that ends.
function settleGlass() {
  clearTimeout(settling)
  settling = setTimeout(fitGlass, 200)
}

function coverCard(area) {
  const zoom = dashboard.webContents.getZoomFactor()
  const [x, y, width, height] = area.map((n) => n * zoom)
  dashboard.setShape(cut([x, y, width, height], dashboard.getBounds()))
  if (process.platform === 'win32')
    dashboard.setThumbnailClip({
      x: Math.max(0, Math.round(x)),
      y: Math.max(0, Math.round(y)),
      width: Math.round(width),
      height: Math.round(height),
    })
  // The first area means that the card is ready.
  if (!shown) {
    shown = true
    dashboard.show()
  }
}
let shown = false

function showDashboard() {
  if (!dashboard || dashboard.isDestroyed()) return
  dashboard.show()
  dashboard.focus()
}

async function start() {
  app.setAppUserModelId('app.limitdeck.desktop')
  try {
    await startServer()
  } catch (error) {
    require('electron').dialog.showErrorBox('LimitDeck could not start', error.message)
    allowQuit = true
    app.quit()
    return
  }
  const free = pane(screen.getPrimaryDisplay())
  dashboard = new BrowserWindow({
    ...free,
    show: false,
    title: 'LimitDeck',
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    roundedCorners: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
    },
  })
  // Never show the window without a shape: it would block the complete screen.
  dashboard.setShape(cut([free.width / 2 - 250, free.height / 2 - 160, 500, 320], free))
  try {
    dashboard.setIcon(nativeImage.createFromPath(join(__dirname, 'LimitDeck.ico')))
  } catch {}
  dashboard.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url)
      if (parsed.protocol === 'https:' && externalHosts.has(parsed.hostname)) shell.openExternal(parsed.href)
    } catch {}
    return { action: 'deny' }
  })
  dashboard.webContents.on('will-navigate', (event, url) => {
    if (url !== `${ORIGIN}/` && !url.startsWith(`${ORIGIN}/`)) event.preventDefault()
  })
  dashboard.on('close', (event) => {
    if (!allowQuit) {
      event.preventDefault()
      dashboard.hide()
    }
  })
  for (const change of ['restore', 'show', 'move', 'resize']) dashboard.on(change, settleGlass)
  for (const change of ['display-metrics-changed', 'display-added', 'display-removed']) screen.on(change, settleGlass)
  dashboard.on('closed', () => {
    dashboard = null
  })
  // The card is a part of the page. Without the page, the window would be an invisible area that blocks clicks.
  dashboard.webContents.on('render-process-gone', () => {
    if (!allowQuit) setTimeout(() => dashboard?.webContents.reload(), 1000)
  })
  // The page sends its first area while it loads, so listen before that.
  ipcMain.on('deck-message', (_event, message) => {
    if (!dashboard || _event.sender !== dashboard.webContents) return
    if (
      message.provider &&
      PROVIDERS[message.provider] &&
      ['connect', 'resume', 'stop'].includes(message.action)
    ) {
      const state = providerPage(message.provider)
      if (message.action === 'stop') state.stop()
      else state.load(message.action === 'connect').catch(() => sendDashboard('provider-closed'))
      return
    }
    if (message.url) {
      try {
        const url = new URL(message.url)
        if (url.protocol === 'https:' && externalHosts.has(url.hostname)) shell.openExternal(url.href)
      } catch {}
      return
    }
    if (message.window === 'minimize') dashboard.minimize()
    else if (message.window === 'hide') dashboard.hide()
    // The user drags the card to another screen.
    else if (message.window === 'carry') fitGlass(screen.getDisplayNearestPoint(screen.getCursorScreenPoint()))
    if (!message.area) return
    compact = Boolean(message.compact)
    keepOnTop()
    coverCard(message.area)
  })
  await dashboard.loadURL(`${ORIGIN}/?glass`)
  tray = new Tray(makeTrayIcon())
  tray.setToolTip('LimitDeck')
  tray.on('click', showDashboard)
  updateTrayMenu()
}

app.on('before-quit', () => {
  allowQuit = true
  for (const state of usageWindows.values()) {
    clearInterval(state.timer)
    state.generation++
    state.page.destroy()
  }
  if (server && server.exitCode === null) server.kill()
})
app.on('window-all-closed', (event) => {
  event?.preventDefault?.()
})
