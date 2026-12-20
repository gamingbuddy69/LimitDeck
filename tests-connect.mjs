import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const conf = await mkdtemp(join(tmpdir(), 'limitdeck-claude-'))
const dir = await mkdtemp(join(tmpdir(), 'limitdeck-home-'))
process.env.CLAUDE_CONFIG_DIR = conf
const { autoConnect } = await import('./usage.mjs')
const settings = join(conf, 'settings.json')
const signedIn = { claude: { setup: 'available', plan: 'Max' } }

test('autoConnect skips Claude without a subscription sign-in', async () => {
  assert.equal(await autoConnect(dir, { claude: { setup: 'available', plan: '' } }), false)
  await assert.rejects(readFile(settings, 'utf8'))
})

test('autoConnect keeps a custom status line', async () => {
  assert.equal(await autoConnect(dir, { claude: { setup: 'custom', plan: 'Max' } }), false)
})

test('autoConnect enables the status line once, then respects removal', async () => {
  await writeFile(settings, JSON.stringify({ theme: 'dark' }))
  assert.equal(await autoConnect(dir, signedIn), true)
  const config = JSON.parse(await readFile(settings, 'utf8'))
  assert.equal(config.theme, 'dark')
  assert.equal(config.statusLine.type, 'command')
  await writeFile(settings, JSON.stringify({ theme: 'dark' }))
  assert.equal(await autoConnect(dir, signedIn), false)
  assert.equal(JSON.parse(await readFile(settings, 'utf8')).statusLine, undefined)
})

test.after(() => Promise.all([rm(conf, { recursive: true }), rm(dir, { recursive: true })]))
