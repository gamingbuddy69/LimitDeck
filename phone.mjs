// Opt-in Scriptable install. The phone reads only this limited snapshot over iCloud Drive.
import { join } from 'node:path'
import { readFile, writeFile, lstat, rename, unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
const marker = '// LimitDeck iCloud widget v1'
const format = 'limitdeck-icloud-v1'
const file = 'LimitDeck-status.json'

const tools = [
  ['codex', 'ChatGPT'],
  ['claude', 'Claude'],
  ['go', 'OpenCode'],
]
// Older widgets give each entry in `plans` the labels 5h, 7d and Mo. These tools have labels of their own,
// so they go in a second list that older widgets do not read.
const others = [
  ['gemini', 'Gemini'],
  ['copilot', 'Copilot'],
  ['cursor', 'Cursor'],
  ['deepseek', 'DeepSeek'],
]
function summary(data, tools, now) {
  const plans = []
  for (const [id, name] of tools) {
    const item = data[id] || {}
    if (!item.connected && !item.windows?.length && !item.budget) continue
    const meter = (w) => (Number.isFinite(w?.left) ? { left: w.left, reset: w.reset || null } : null)
    const count =
      item.count != null && new Date(item.updated).toDateString() === new Date(now).toDateString()
        ? item.count
        : item.sessions?.length
    const { amount, currency } = item.balance || {}
    plans.push({
      // Some tools report a plan name that starts with their own name.
      name: item.plan?.startsWith(name) ? item.plan : [name, item.plan].filter(Boolean).join(' '),
      count: count ?? null,
      updated: item.updated || null,
      windows: (item.windows || []).map(meter),
      labels: item.labels || null,
      budget: meter(item.budget),
      balance: Number.isFinite(amount) ? { amount, currency } : null,
      manual: item.source === 'Manual',
      cached: !!item.error && !!(item.windows?.length || item.budget),
    })
  }
  return plans
}
export function snapshot(data, now = Date.now()) {
  return { format, updated: now, plans: summary(data, tools, now), more: summary(data, others, now) }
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
  const replace = async (path, text) => {
    const tmp = join(folder, '.limitdeck-' + randomUUID() + '.tmp')
    try {
      await writeFile(tmp, text, { flag: 'wx', mode: 0o600 })
      await rename(tmp, path)
    } finally {
      await unlink(tmp).catch(() => {})
    }
  }
  const save = async (data) => {
    const old = await existing(status)
    if (old !== null && !old.startsWith('{"format":"' + format + '"')) throw Error('conflict')
    await replace(status, JSON.stringify(snapshot(data)))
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
        if (!source.startsWith(marker)) throw Error('access')
        if (current === null) await writeFile(widget, source, { flag: 'wx', mode: 0o600 })
        else if (!current.startsWith(marker)) throw Error('conflict')
        else if (current !== source) await replace(widget, source)
        await save(data)
        await writeFile(preference, format, { mode: 0o600 })
        enabled = true
      }),
  }
}
