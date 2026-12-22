// One-click sign-in with each tool's own command. It opens the normal browser, where the user is often
// already signed in. LimitDeck never sees the password or the token.
import { findTool, startTool, stopTool } from './discovery.mjs'

const commands = { claude: ['auth', 'login', '--claudeai'], codex: ['login'] }
export const canSignIn = (id) => Object.hasOwn(commands, id)
let active = null
export const signingIn = () => active?.id ?? null

export async function signIn(
  id,
  finished,
  { find = findTool, start = startTool, stop = stopTool, limit = 300000 } = {},
) {
  if (!canSignIn(id)) return false
  const file = await find(id)
  if (!file) return false
  if (active) {
    clearTimeout(active.timer)
    stop(active.child)
  }
  const child = start(file, commands[id], { stdio: 'ignore' })
  const session = { id, child, timer: setTimeout(() => stop(child), limit) }
  session.timer.unref?.()
  active = session
  let ended = false
  const end = async (code) => {
    if (ended) return
    ended = true
    clearTimeout(session.timer)
    // Keep the state until the new readings are in, so the page never shows the old result.
    if (active === session) await Promise.resolve(finished(code === 0)).catch(() => {})
    if (active === session) active = null
  }
  child.once('error', () => end(1))
  child.once('exit', end)
  return true
}
