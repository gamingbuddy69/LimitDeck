// Only the encrypted summary and the read-only viewer belong on this listener.
import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { isIPv4 } from 'node:net'
import { createCipheriv, randomBytes } from 'node:crypto'
import { readFile, writeFile, unlink, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { snapshot } from './phone.mjs'

export function addresses(interfaces = networkInterfaces()) {
  return [
    ...new Set(
      Object.values(interfaces)
        .flat()
        .filter(
          (a) =>
            a &&
            !a.internal &&
            isIPv4(a.address) &&
            /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address),
        )
        .map((a) => a.address),
    ),
  ]
}
export function seal(key, data) {
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, nonce)
  return Buffer.concat([
    nonce,
    cipher.update(JSON.stringify(snapshot(data))),
    cipher.final(),
    cipher.getAuthTag(),
  ])
}
const assets = new Map([
  ['/LimitDeck-WiFi.scriptable', ['generated/LimitDeck-WiFi.scriptable', 'application/octet-stream']],
  ['/', ['mobile/index.html', 'text/html; charset=utf-8']],
  ['/viewer.js', ['generated/viewer.js', 'text/javascript']],
  ['/style.css', ['mobile/style.css', 'text/css']],
  ['/mark.svg', ['public/mark.svg', 'image/svg+xml']],
])
export function phoneServer(address, port, current) {
  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    )
    const fail = () => {
      res.writeHead(404)
      res.end()
    }
    if (req.headers.host !== address + ':' + port || req.method !== 'GET') return fail()
    if (req.url === '/snapshot') {
      const body = current()
      if (!body) return fail()
      res.writeHead(200, { 'content-type': 'application/octet-stream' })
      return res.end(body)
    }
    const asset = assets.get(req.url)
    if (!asset) return fail()
    try {
      const body = await readFile(new URL('./' + asset[0], import.meta.url))
      if (req.url === '/LimitDeck-WiFi.scriptable') {
        res.setHeader('Content-Disposition', 'attachment; filename="LimitDeck-WiFi.scriptable"')
      }
      res.writeHead(200, { 'content-type': asset[1] })
      res.end(body)
    } catch {
      fail()
    }
  })
}
export async function wifiPairing(dir, available = addresses, port = 4732) {
  const file = join(dir, 'wifi.json')
  let listener,
    address,
    key,
    encrypted,
    problem = '',
    busy = false
  const info = () => ({ enabled: !!listener, address, addresses: available(), problem })
  const update = (data) => {
    if (listener) encrypted = seal(key, data)
  }
  async function stop() {
    encrypted = undefined
    key = undefined
    if (listener) {
      const old = listener
      listener = undefined
      await new Promise((resolve) => {
        old.close(resolve)
        old.closeAllConnections()
      })
    }
    address = undefined
    problem = ''
  }
  async function start(ip, secret) {
    if (!available().includes(ip) || !/^[0-9a-f]{64}$/.test(secret)) throw Error('network')
    const next = phoneServer(ip, port, () => encrypted)
    await new Promise((resolve, reject) => {
      next.once('error', reject)
      next.listen(port, ip, resolve)
    })
    listener = next
    key = Buffer.from(secret, 'hex')
    address = ip
    problem = ''
  }
  try {
    const saved = JSON.parse(await readFile(file, 'utf8'))
    await start(saved.address, saved.key)
  } catch (error) {
    if (error.code !== 'ENOENT') problem = 'Reconnect to your home network or pair again.'
  }
  async function change(enable, ip, data) {
    if (busy) throw Error('busy')
    busy = true
    try {
      if (!enable) {
        await unlink(file).catch((e) => {
          if (e.code !== 'ENOENT') throw e
        })
        await stop()
        return info()
      }
      if (!available().includes(ip)) throw Error('network')
      const { default: qr } = await import('./generated/qr.cjs')
      if (!listener || address !== ip) {
        await stop()
        const secret = randomBytes(32).toString('hex')
        await start(ip, secret)
        try {
          await writeFile(file + '.new', JSON.stringify({ address: ip, key: secret }), { mode: 0o600 })
          await rename(file + '.new', file)
        } catch (e) {
          await stop()
          throw e
        }
      }
      update(data)
      const link = 'http://' + address + ':' + port + '/#ld=' + key.toString('hex')
      return { ...info(), qr: await qr.toDataURL(link, { width: 300, margin: 4 }) }
    } finally {
      busy = false
    }
  }
  return { info, change, update, stop }
}
