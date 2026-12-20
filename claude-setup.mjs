import { readFile, writeFile, mkdir, rename, unlink } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
export async function store(file, data) {
  const tmp = file + '.' + process.pid + '.tmp'
  await writeFile(tmp, JSON.stringify(data, null, 2) + '\n', { mode: 0o600, flag: 'wx' })
  await rename(tmp, file)
}
const quote = (arg) => "'" + arg.replaceAll("'", "'\\''") + "'"
const command = [process.execPath, fileURLToPath(new URL('./claude.mjs', import.meta.url))]
  .map((p) => quote(process.platform === 'win32' ? p.replaceAll('\\', '/') : p))
  .join(' ')
export async function claudeSetup(operation = 'check') {
  const conf = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')
  const path = join(conf, 'settings.json')
  if (operation === 'install') await mkdir(conf, { recursive: true })
  let config = {}
  try {
    config = JSON.parse(await readFile(path, 'utf8'))
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
  }
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw Error('Invalid Claude settings')
  if (config.statusLine && config.statusLine.command !== command) return 'custom'
  if (operation === 'install' && !config.statusLine) {
    config.statusLine = { type: 'command', command }
    await store(path, config)
  } else if (operation === 'remove' && config.statusLine) {
    delete config.statusLine
    await store(path, config)
  }
  if (operation === 'remove') {
    try {
      await unlink(join(homedir(), '.limitdeck', 'claude.json'))
    } catch (e) {
      if (e.code !== 'ENOENT') throw e
    }
  }
  return config.statusLine ? 'enabled' : 'available'
}
