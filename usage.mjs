import { codexUsage, claudeUsage, openCodeUsage } from './discovery.mjs'
import { deepseekUsage } from './providers/deepseek.mjs'
import { geminiUsage } from './providers/gemini.mjs'
import { copilotUsage } from './providers/copilot.mjs'
import { cursorUsage } from './providers/cursor.mjs'
import { claudeSetup, store } from './claude-setup.mjs'
export { codexWindows, claudeWindows, goWindows, codexUsage } from './discovery.mjs'
import { homedir } from 'node:os'
import { join, basename } from 'node:path'
import { readdir, stat, readFile, mkdir } from 'node:fs/promises'

export function validManual(id, windows) {
  if (!['codex', 'claude', 'go'].includes(id)) return false
  if (windows === null) return true
  return (
    Array.isArray(windows) &&
    windows.length === (id === 'go' ? 3 : 2) &&
    windows.some(Boolean) &&
    windows.every(
      (w) =>
        w === null ||
        (Number.isInteger(w.left) &&
          w.left >= 0 &&
          w.left <= 100 &&
          (w.reset === null ||
            (Number.isSafeInteger(w.reset) && w.reset > Date.now() && w.reset < 8640000000000000))),
    )
  )
}
async function sessionsFromFiles(id, start) {
  const config = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')
  const base =
    id === 'codex'
      ? join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'sessions')
      : join(config, 'projects')
  const dirs = await readdir(base, { withFileTypes: true })
  const result = []
  const inspect = async (folder) => {
    const files = await readdir(folder).catch(() => [])
    for (const name of files) {
      if (!name.endsWith('.jsonl')) continue
      if (id === 'codex' && !name.startsWith('rollout-')) continue
      if (id === 'claude' && !/^[\da-f-]{36}\.jsonl$/i.test(name)) continue
      const file = await stat(join(folder, basename(name))).catch(() => null)
      if (file?.isFile() && file.birthtimeMs >= start && file.birthtimeMs <= Date.now())
        result.push(file.birthtimeMs)
    }
  }
  if (id === 'codex') {
    // Codex versions use either local or UTC directory dates.
    const dates = new Set(
      [start, Date.now(), start - new Date(start).getTimezoneOffset() * 60000].map((t) =>
        new Date(t).toISOString().slice(0, 10),
      ),
    )
    for (const date of dates) await inspect(join(base, ...date.split('-')))
  } else {
    for (const d of dirs) if (d.isDirectory()) await inspect(join(base, d.name))
  }
  return result
}
async function goSessions(start) {
  const { DatabaseSync } = await import('node:sqlite')
  const path =
    process.env.OPENCODE_DB ||
    join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'opencode', 'opencode.db')
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    return db
      .prepare(
        'SELECT time_created FROM session WHERE parent_id IS NULL AND time_created >= ? AND time_created <= ?',
      )
      .all(start, Date.now())
      .map((row) => row.time_created)
  } finally {
    db.close()
  }
}
const collectors = {
  codex: codexUsage,
  claude: claudeUsage,
  go: openCodeUsage,
  gemini: () => geminiUsage(),
  copilot: () => copilotUsage(),
  cursor: () => cursorUsage(),
  deepseek: () => deepseekUsage(),
}
// Only these tools keep local session files that LimitDeck can count.
const sessionReaders = { codex: true, claude: true, go: true }
let cache = {},
  pending,
  checked = 0
async function poll(dir) {
  const start = new Date().setHours(0, 0, 0, 0)
  const result = await Promise.all(
    Object.entries(collectors).map(async ([id, read]) => {
      const [item, sessions, setup] = await Promise.all([
        read(dir).catch(() => ({ error: 'Unable to check this provider.' })),
        sessionReaders[id] ? (id === 'go' ? goSessions(start) : sessionsFromFiles(id, start)).catch(() => null) : null,
        id === 'claude' ? claudeSetup().catch(() => 'unavailable') : null,
      ])
      return [id, { ...item, sessions, ...(setup ? { setup } : {}) }]
    }),
  )
  // Replace the entire snapshot so a removed account cannot keep its old meters.
  cache = Object.fromEntries(result)
  checked = Date.now()
}
export async function collect(dir, rescan = false) {
  if (!pending && (rescan || Date.now() - checked >= 30000))
    pending = poll(dir).finally(() => {
      pending = null
    })
  await pending
  return structuredClone(cache)
}

// Connect what can be connected without a click, once per tool. Removing it later is respected.
export async function autoConnect(dir, data) {
  const file = join(dir, 'auto.json')
  let done = {}
  try {
    done = JSON.parse(await readFile(file, 'utf8'))
  } catch {}
  const claude = data.claude
  if (done.claude || claude?.setup !== 'available' || !claude.plan) return false
  const setup = await claudeSetup('install').catch(() => null)
  await mkdir(dir, { recursive: true })
  await store(file, { ...done, claude: true })
  return setup === 'enabled'
}
