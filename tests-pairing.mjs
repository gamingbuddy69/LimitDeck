import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { gcm } from '@noble/ciphers/aes.js'
import { runInNewContext } from 'node:vm'
import { addresses, wifiPairing, seal } from './pairing.mjs'
import { createServer } from 'node:net'
import { once } from 'node:events'

const data = {
  codex: {
    connected: true,
    plan: 'Plus',
    updated: Date.now(),
    sessions: [100, 200],
    private: 'PRIVATE',
    windows: [{ left: 83, reset: null }, null],
  },
}
test('only local private IPv4 interfaces qualify for pairing', () => {
  const list = [
    '192.168.1.3',
    '172.17.2.4',
    '10.0.0.5',
    '172.32.0.0',
    '100.76.0.4',
    '0.0.0.0',
    '127.0.0.1',
    '10.500.0.0',
    'fe80::1',
  ]
  assert.deepEqual(
    addresses({
      en: list.map((address) => ({ address })),
      internal: [{ address: '10.2.2.2', internal: true }],
    }),
    list.slice(0, 3),
  )
})
test('read-only Wi-Fi viewer, authenticated summary, persisted key and revocation', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'limitdeck-'))
  const ip = '127.0.0.1'
  const temp = createServer().listen(0, ip)
  await once(temp, 'listening')
  const { port } = temp.address()
  await new Promise((resolve) => temp.close(resolve))
  const url = 'http://' + ip + ':' + port
  const restore = () => wifiPairing(dir, () => [ip], port)
  let wifi = await restore()
  t.after(async () => {
    await wifi.stop()
    await rm(dir, { force: true, recursive: true })
  })
  assert.equal(wifi.info().enabled, false)
  await assert.rejects(wifi.change(true, '0.0.0.0', data))
  const state = await wifi.change(true, ip, data)
  assert.match(state.qr, /^data:image\/png;base64,/)
  const file = join(dir, 'wifi.json')
  const getKey = async () => Buffer.from(JSON.parse(await readFile(file)).key, 'hex')
  const key = await getKey()
  assert.ok(!JSON.stringify(wifi.info()).includes(key.toString('hex')))
  assert.equal(wifi.info().qr, undefined)
  for (const path of ['/usage', '/pair', '/manual', '/wifi.json', '/server.mjs', '/snapshot?x']) {
    assert.equal((await fetch(url + path)).status, 404)
  }
  assert.equal((await fetch(url + '/snapshot', { method: 'POST' })).status, 404)
  for (const asset of ['/', '/viewer.js', '/style.css']) assert.equal((await fetch(url + asset)).status, 200)
  const download = await fetch(url + '/LimitDeck-WiFi.scriptable')
  assert.equal(download.status, 200)
  const script = await download.text()
  assert.equal(script, await readFile('dist/LimitDeck-WiFi.scriptable', 'utf8'))
  assert.ok(!script.includes(key.toString('hex')))
  const read = async () => new Uint8Array(await (await fetch(url + '/snapshot')).arrayBuffer())
  const open = (b) => JSON.parse(new TextDecoder().decode(gcm(key, b.slice(0, 12)).decrypt(b.slice(12))))
  const first = await read()
  const decrypted = open(first)
  assert.equal(decrypted.plans[0].count, 2)
  assert.equal(decrypted.plans[0].windows[0].left, 83)
  assert.doesNotMatch(JSON.stringify(decrypted), /PRIVATE|sessions/)
  first[25] ^= 1
  assert.throws(() => open(first))
  await wifi.stop()
  wifi = await restore()
  assert.equal(wifi.info().enabled, true)
  wifi.update(data)
  assert.equal(open(await read()).plans[0].name, 'ChatGPT Plus')
  await wifi.change(false)
  await assert.rejects(getKey())
  await wifi.change(true, ip, data)
  assert.notDeepEqual(await getKey(), key)
  const latest = await read()
  assert.throws(() => open(latest))
})
test('Scriptable reads the authenticated payload and never sends the key to the host', async () => {
  const key = Buffer.alloc(32, 1)
  const pairing = 'http://192.168.10.4:4732/#ld=' + key.toString('hex')
  const script = JSON.parse(await readFile('dist/LimitDeck-WiFi.scriptable', 'utf8')).script
  let saved, requested
  class Request {
    constructor(url) {
      requested = url
    }
    async load() {
      return { getBytes: () => Array.from(seal(key, data)) }
    }
  }
  const helper = script.split('// LimitDeck Wi-Fi widget v1')[0]
  const record = await runInNewContext(helper + '\nwifi.load()', {
    Request,
    config: { runsInApp: true },
    args: { queryParameters: { pair: pairing } },
    Keychain: { set: (_, value) => (saved = value) },
    Data: { fromBytes: (bytes) => ({ toRawString: () => Buffer.from(bytes).toString() }) },
  })
  assert.equal(record.plans[0].name, 'ChatGPT Plus')
  assert.equal(saved, pairing)
  assert.equal(requested, 'http://192.168.10.4:4732/snapshot')
})
