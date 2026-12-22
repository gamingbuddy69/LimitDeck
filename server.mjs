import { createServer } from 'node:http'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { claudeSetup, store } from './claude-setup.mjs'
import { wifiPairing } from './pairing.mjs'
import { phoneSync, snapshot } from './phone.mjs'
import { collect, recheck, unfinished, validManual, autoConnect } from './usage.mjs'
import { signIn, signingIn, canSignIn } from './signin.mjs'

const preview = process.argv.includes('--preview')
const windowsHost = !preview && process.argv.includes('--windows')
const desktop = !preview && (windowsHost || process.argv.includes('--desktop'))
const port = preview ? 3000 : 4731
const dir = join(homedir(), '.limitdeck')
const path = join(dir, 'manual.json')
const share = preview || desktop ? null : process.env.LIMITDECK_SHARE
if (share && !/^https:\/\/[a-z0-9.-]+\.ts\.net$/.test(share))
  throw Error('Set LIMITDECK_SHARE to your HTTPS Tailscale Serve URL without a trailing slash.')
let token
const publicFiles = {
  'index.html': 'text/html',
  'app.js': 'text/javascript',
  'glass.js': 'text/javascript',
  'usage-page.js': 'text/javascript',
  'icons.svg': 'image/svg+xml',
  'mark.svg': 'image/svg+xml',
  'style.css': 'text/css',
  'scriptable.png': 'image/png',
  'jetbrains-mono.woff2': 'font/woff2',
}
if (preview) publicFiles['LimitDeck.zip'] = 'application/zip'
let manual = {}
if (!preview) {
  await mkdir(dir, { recursive: true, mode: 0o700 })
  if (share) {
    const tokenPath = join(dir, 'pairing-key')
    try {
      token = (await readFile(tokenPath, 'utf8')).trim()
    } catch (e) {
      if (e.code !== 'ENOENT') throw e
      token = randomBytes(32).toString('hex')
      await writeFile(tokenPath, token, { mode: 0o600, flag: 'wx' })
    }
    if (!/^[0-9a-f]{64}$/.test(token)) throw Error('Invalid pairing key')
  }
  try {
    const saved = JSON.parse(await readFile(path, 'utf8'))
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) manual = saved
  } catch (e) {
    // A damaged file must not stop the app. The next save replaces it.
    if (e instanceof SyntaxError) console.warn('Saved readings could not be read. Starting without them.')
    else if (e.code !== 'ENOENT') throw e
  }
}
// Replace the file in one step, one save at a time, so a crash or two saves together cannot damage it.
let saving = Promise.resolve()
function saveManual() {
  const write = saving.then(() => store(path, manual))
  saving = write.catch(() => {})
  return write
}
const wifi = !preview ? await wifiPairing(dir) : null
const phone = desktop && !windowsHost ? await phoneSync(homedir(), dir) : null
let autoChecked = false
async function readings(rescan = false, patience = null) {
  return present(await collect(dir, rescan, patience))
}
function present(data) {
  const complete = !unfinished().length
  if (!autoChecked && !preview && complete) {
    autoChecked = true
    autoConnect(dir, data)
      .then((changed) => changed && recheck(dir, 'claude'))
      .catch(() => {})
  }
  for (const [id, m] of Object.entries(manual)) {
    if (Object.hasOwn(data, id)) {
      const cached = m.source === 'Usage page' && Date.now() - m.updated > 12 * 60000
      data[id] = {
        ...data[id],
        ...m,
        error: cached ? 'Last synced reading. Reopen the usage page to refresh.' : null,
      }
    }
  }
  // The phone gets full summaries only.
  if (complete) wifi?.update(data)
  return data
}
if (desktop) {
  const parent = process.ppid
  const gone = () => {
    if (process.ppid !== parent || process.ppid === 1) return true
    // Windows does not change the number when the parent ends, so look for the process itself.
    try {
      return !process.kill(parent, 0)
    } catch (e) {
      return e.code === 'ESRCH'
    }
  }
  setInterval(() => gone() && process.exit(0), 3000).unref()
}
if (!preview) {
  const sync = async () => {
    if (!phone?.info().enabled && !wifi.info().enabled) return
    const data = await readings()
    if (phone?.info().enabled) await phone.update(data)
  }
  setInterval(sync, 300000).unref()
  // Do not hold back the page while the tools are checked.
  sync().catch(() => {})
}
const loopback = ['127.0.0.1', 'localhost'].map((host) => host + ':' + port)
const server = createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'" +
      (preview ? '' : "; frame-ancestors 'self'"),
  )
  const respond = (code, obj) => {
    res.writeHead(code, { 'content-type': 'application/json' })
    res.end(JSON.stringify(obj))
  }
  try {
    const host = req.headers.host
    const remote =
      !preview &&
      (!loopback.includes(host) || !!req.headers['x-forwarded-for'] || !!req.headers['tailscale-user-login'])
    if (remote && (!share || (!loopback.includes(host) && host !== new URL(share).host)))
      return respond(403, {})
    const file = req.url.split('?')[0].slice(1) || 'index.html'
    if (req.method === 'GET' && Object.hasOwn(publicFiles, file)) {
      const body = await readFile(
        fileURLToPath(
          new URL(file === 'LimitDeck.zip' ? '../LimitDeck.zip' : 'public/' + file, import.meta.url),
        ),
      )
      res.writeHead(200, { 'content-type': publicFiles[file] })
      return res.end(body)
    }
    if (remote && req.headers.authorization !== 'Bearer ' + token) return respond(401, {})
    if (req.method === 'GET' && file === 'usage') {
      if (preview) return respond(200, { preview: true })
      const rescan = !remote && req.headers['x-limitdeck-rescan'] === '1'
      // The widget shows each tool as soon as its check ends.
      const partial = !remote && req.headers['x-limitdeck-partial'] === '1'
      const data = await readings(rescan, partial ? 250 : null)
      const checking = unfinished()
      if (!checking.length && phone?.info().enabled && (rescan || !phone.info().last)) phone.update(data)
      return respond(200, {
        remote,
        data,
        ...(partial ? { checking, signingIn: signingIn() } : {}),
        ...(phone ? { phone: phone.info() } : {}),
        // The phone widget reads the summary. The dashboard and older widgets read the data.
        ...(remote ? { summary: snapshot(data) } : { pairing: wifi.info() }),
      })
    }
    // The phone dialog asks often whether the phone has arrived. This does not start any tool.
    if (!preview && !remote && req.method === 'GET' && file === 'pair') return respond(200, wifi.info())
    if (
      !preview &&
      !remote &&
      req.method === 'POST' &&
      (['manual', 'claude-status', 'pair', 'keys', 'sign-in'].includes(file) || (file === 'iphone' && phone))
    ) {
      if (req.headers.origin !== 'http://' + host || req.headers['content-type'] !== 'application/json')
        return respond(403, {})
      let s = ''
      for await (const part of req) {
        s += part
        if (s.length > 2048) return respond(413, {})
      }
      if (file === 'pair') {
        const { enable, address } = JSON.parse(s)
        if (typeof enable !== 'boolean' || (enable && !wifi.info().addresses.includes(address)))
          return respond(400, {})
        // Show the code at once. The phone gets the full summary when the last tool has answered.
        const result = await wifi.change(enable, address, enable ? await readings(false, 300) : null)
        if (enable) readings().catch(() => {})
        return respond(200, result)
      }
      if (file === 'iphone') {
        const { enable } = JSON.parse(s)
        if (typeof enable !== 'boolean') return respond(400, {})
        await phone.change(enable, enable ? await readings() : null)
        return respond(200, phone.info())
      }
      if (file === 'keys') {
        // API keys stay on this computer in a file only the user can read.
        const { provider, key } = JSON.parse(s)
        if (!['deepseek', 'go'].includes(provider) || (key !== null && !(typeof key === 'string' && /^[\x21-\x7e]{8,200}$/.test(key))))
          return respond(400, {})
        const keyFile = join(dir, 'keys.json')
        let keys = {}
        try {
          keys = JSON.parse(await readFile(keyFile, 'utf8'))
        } catch {}
        if (key) keys[provider] = key
        else delete keys[provider]
        await mkdir(dir, { recursive: true })
        await store(keyFile, keys)
        const fresh = await recheck(dir, provider)
        // Live readings replace an older manual or pasted reading.
        if (key && fresh[provider].windows?.length && manual[provider]) {
          delete manual[provider]
          await saveManual()
        }
        return respond(200, { item: present(fresh)[provider] })
      }
      if (file === 'sign-in') {
        const { provider } = JSON.parse(s)
        if (typeof provider !== 'string' || !canSignIn(provider)) return respond(400, {})
        const started = await signIn(provider, async (ok) => {
          const data = await recheck(dir, provider)
          // A new sign-in replaces an older manual or pasted reading.
          if (ok && data[provider].windows && manual[provider]) {
            delete manual[provider]
            await saveManual()
          }
        })
        return respond(started ? 200 : 404, {})
      }
      if (file === 'claude-status') {
        const { operation } = JSON.parse(s)
        if (!['install', 'remove'].includes(operation)) return respond(400, {})
        const setup = await claudeSetup(operation)
        return respond(setup === 'custom' ? 409 : 200, { setup })
      }
      const { id, windows, count = null, source, tier } = JSON.parse(s)
      if (
        !validManual(id, windows) ||
        (tier != null && (!Number.isInteger(tier) || tier < 0 || tier > 6)) ||
        (count !== null && (!Number.isInteger(count) || count < 0 || count > 9999))
      )
        return respond(400, {})
      if (windows && ['Usage page', 'Pasted'].includes(source) && ['claude', 'go', 'codex'].includes(id)) {
        const plan =
          id === 'codex'
            ? { 1: 'Plus', 2: 'Pro', 3: 'Business', 4: 'Enterprise', 5: 'Go' }[tier] || ''
            : id === 'go'
              ? tier === 5
                ? 'Go Plus'
                : tier === 6
                  ? 'Go Teams'
                  : 'Go'
              : tier === 1
                ? 'Pro'
                : tier === 2
                  ? 'Max'
                  : ''
        manual[id] = { windows, source, plan, updated: Date.now() }
      } else if (windows) manual[id] = { windows, count, source: 'Manual', updated: Date.now() }
      else delete manual[id]
      await saveManual()
      if (phone?.info().enabled) await phone.update(await readings())
      else if (wifi.info().enabled) await readings()
      return respond(200, { ok: true })
    }
    return respond(404, {})
  } catch (e) {
    respond(e instanceof SyntaxError ? 400 : 500, {})
  }
})
server.listen(port, preview ? '0.0.0.0' : '127.0.0.1', () => {
  console.log('LimitDeck running at http://127.0.0.1:' + port)
  if (share) console.log('Private read-only pairing link: ' + share + '/#pair=' + token)
})
