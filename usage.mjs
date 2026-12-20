import { codexUsage, claudeUsage, openCodeUsage } from './discovery.mjs'
export { codexWindows, claudeWindows, goWindows, codexUsage } from './discovery.mjs'
import { claudeSetup } from './claude-setup.mjs'
import { homedir } from 'node:os'
import { join, basename } from 'node:path'
import { readdir, stat } from 'node:fs/promises'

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
const collectors = { codex: codexUsage, claude: claudeUsage, go: openCodeUsage }
let cache = {},
  pending,
  checked = 0
async function poll(dir) {
  const start = new Date().setHours(0, 0, 0, 0)
  const result = await Promise.all(
    Object.entries(collectors).map(async ([id, read]) => {
      const [item, sessions, setup] = await Promise.all([
        read(dir).catch(() => ({ error: 'Unable to check this provider.' })),
        (id === 'go' ? goSessions(start) : sessionsFromFiles(id, start)).catch(() => null),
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
