// Opt-in Scriptable install. The phone reads only this limited snapshot over iCloud Drive.
import { join } from 'node:path'
import { readFile, writeFile, lstat, rename, unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
const marker = '// LimitDeck iCloud widget v1'
const format = 'limitdeck-icloud-v1'
const file = 'LimitDeck-status.json'

export function snapshot(data, now = Date.now()) {
  const plans = []
  for (const [id, name] of [
    ['codex', 'ChatGPT'],
    ['claude', 'Claude'],
    ['go', 'OpenCode'],
  ]) {
    const item = data[id] || {}
    if (!item.connected && !item.windows?.length && !item.budget) continue
    const meter = (w) => (Number.isFinite(w?.left) ? { left: w.left, reset: w.reset || null } : null)
    const count =
      item.count != null && new Date(item.updated).toDateString() === new Date(now).toDateString()
        ? item.count
        : item.sessions?.length
    plans.push({
      name: [name, item.plan].filter(Boolean).join(' '),
      count: count ?? null,
      updated: item.updated || null,
      windows: (item.windows || []).map(meter),
      budget: meter(item.budget),
      manual: item.source === 'Manual',
      cached: !!item.error,
    })
  }
  return { format, updated: now, plans }
}
async function existing(path) {
  try {
    const meta = await lstat(path)
    if (!meta.isFile() || meta.size > 64000) throw Error('conflict')
    return await readFile(path, 'utf8')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    return null
  }
}
export async function phoneSync(home, dir) {
  const folder = join(home, 'Library', 'Mobile Documents', 'iCloud~dk~simonbs~Scriptable', 'Documents')
  const widget = join(folder, 'LimitDeck.js'),
    status = join(folder, file)
  const preference = join(dir, 'iphone-sync')
  let enabled = (await existing(preference)) === format
  let problem = '',
    last = 0,
    queue = Promise.resolve()
  const run = (fn) => {
    queue = queue.then(fn).catch((err) => {
      problem = ['conflict', 'missing'].includes(err.message) ? err.message : 'access'
    })
    return queue
  }
  const save = async (data) => {
    const old = await existing(status)
    if (old !== null && !old.startsWith('{"format":"' + format + '"')) throw Error('conflict')
    const tmp = join(folder, '.limitdeck-' + randomUUID() + '.tmp')
    try {
      await writeFile(tmp, JSON.stringify(snapshot(data)), { flag: 'wx', mode: 0o600 })
      await rename(tmp, status)
    } finally {
      await unlink(tmp).catch(() => {})
    }
    problem = ''
    last = Date.now()
  }
  return {
    info: () => ({ enabled, problem, last }),
    update: (data) =>
      run(async () => {
        if (enabled) await save(data)
      }),
    change: (on, data) =>
      run(async () => {
        if (!on) {
          await unlink(preference).catch((e) => {
            if (e.code !== 'ENOENT') throw e
          })
          enabled = false
          problem = ''
          last = 0
          return
        }
        const folderInfo = await lstat(folder).catch((e) => {
          if (e.code === 'ENOENT') throw Error('missing')
          throw e
        })
        if (!folderInfo.isDirectory()) throw Error('missing')
        const source = await readFile(new URL('./macOS/iPhone.js', import.meta.url), 'utf8')
        const current = await existing(widget)
        if (current !== null && current !== source) throw Error('conflict')
        if (!source.startsWith(marker)) throw Error('access')
        if (current === null) await writeFile(widget, source, { flag: 'wx', mode: 0o600 })
        await save(data)
        await writeFile(preference, format, { mode: 0o600 })
        enabled = true
      }),
  }
}
