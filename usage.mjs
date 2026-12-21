import { codexUsage, claudeUsage, openCodeUsage, findTool } from './discovery.mjs'
import { canSignIn } from './signin.mjs'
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
// A file's creation time never changes, so each session file is checked only once.
const born = new Map()
async function birth(file) {
  if (!born.has(file)) {
    const info = await stat(file).catch(() => null)
    if (!info?.isFile()) return null
    born.set(file, info.birthtimeMs)
  }
  return born.get(file)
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
      const at = await birth(join(folder, basename(name)))
      if (at !== null && at >= start && at <= Date.now()) result.push(at)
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
const checking = new Set()
export const unfinished = () => [...checking]
async function readOne(dir, id) {
  const start = new Date().setHours(0, 0, 0, 0)
  const [item, sessions, setup, tool] = await Promise.all([
    collectors[id](dir).catch(() => ({ error: 'Unable to check this provider.' })),
    sessionReaders[id] ? (id === 'go' ? goSessions(start) : sessionsFromFiles(id, start)).catch(() => null) : null,
    id === 'claude' ? claudeSetup().catch(() => 'unavailable') : null,
    canSignIn(id) ? findTool(id).catch(() => null) : null,
  ])
  // Replace the entire reading so a removed account cannot keep its old meters.
  cache[id] = { ...item, sessions, ...(setup ? { setup } : {}), ...(tool ? { signIn: true } : {}) }
}
async function poll(dir) {
  for (const id of Object.keys(collectors)) checking.add(id)
  await Promise.all(
    [...checking].map((id) =>
      readOne(dir, id)
        .catch(() => {})
        .finally(() => checking.delete(id)),
    ),
  )
  checked = Date.now()
}
// With a patience in milliseconds, return what is known by then. unfinished() lists the rest.
export async function collect(dir, rescan = false, patience = null) {
  if (!pending && (rescan || Date.now() - checked >= 30000))
    pending = poll(dir).finally(() => {
      pending = null
    })
  if (patience === null) await pending
  else if (pending) {
    let timer
    await Promise.race([pending, new Promise((resolve) => (timer = setTimeout(resolve, patience)))])
    clearTimeout(timer)
  }
  return structuredClone(cache)
}
// Read one tool again after its sign-in or key changed. A check that already runs could still hold the old state.
export async function recheck(dir, id) {
  await pending
  await readOne(dir, id)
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
  // Plan usage already arrives without the status line in current Claude Code versions.
  if (done.claude || claude?.setup !== 'available' || !claude.plan || claude.windows) return false
  const setup = await claudeSetup('install').catch(() => null)
  await mkdir(dir, { recursive: true })
  await store(file, { ...done, claude: true })
  return setup === 'enabled'
}
