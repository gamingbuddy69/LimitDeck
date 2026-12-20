import { claudeSetup, store } from './claude-setup.mjs'
import { mkdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { claudeWindows } from './discovery.mjs'
const dir = join(homedir(), '.limitdeck')
await mkdir(dir, { recursive: true, mode: 0o700 })
const operation = process.argv[2]
if (operation === 'install' || operation === 'remove') {
  const result = await claudeSetup(operation)
  console.log(
    result === 'custom'
      ? 'Existing custom status line left unchanged. See README.md for integration instructions.'
      : result === 'enabled'
        ? 'Installed. Restart Claude Code and send a message.'
        : 'LimitDeck status line is off.',
  )
} else {
  let input = ''
  for await (const chunk of process.stdin) input += chunk
  const windows = claudeWindows(JSON.parse(input).rate_limits)
  if (windows.some(Boolean)) await store(join(dir, 'claude.json'), { windows, updated: Date.now() })
  console.log(windows.map((w, i) => (i ? '7d' : '5h') + ' ' + (w ? w.left + '% left' : '—')).join('  ·  '))
}
