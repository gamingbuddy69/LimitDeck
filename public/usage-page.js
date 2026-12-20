// Shared by the local paste preview and the optional provider window.
// The output is seven integers. No HTML, account names or sign-in fields leave the page.
function readUsageText(provider, input) {
  const go = provider === 'go'
  const codex = provider === 'codex'
  if (!codex && !go && provider !== 'claude') return ''
  const text = input
    .slice(0, 60000)
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/[–‑—]/g, '-')
  const labels = codex
    ? /\b(?:5[ -]?(?:hours?|hrs?|h)|five[ -]hour|weekly|7[ -]days?|code review|credits|additional usage|spark)\b/gi
    : go
      ? /\b(?:rolling(?: window)?|5[ -]?(?:hours?|hrs?|h)|five[ -]hour|weekly|7[ -]days?|monthly|30[ -]days?|daily|extra usage)\b/gi
      : /\b(?:current session|5[ -]hours?|all models|weekly limits?|weekly|7[ -]days?|sonnet(?: only)?|opus(?: only)?|extra usage|additional usage|spend limit)\b/gi
  const matches = Array.from(text.matchAll(labels))
  const readings = [-1, -1, -1],
    resets = [0, 0, 0]
  for (let i = 0; i < matches.length; i++) {
    const label = matches[i][0].toLowerCase()
    const pos = matches[i].index + label.length
    const index = /^(rolling|5|five|current)/.test(label)
      ? 0
      : /^(weekly|7|all)/.test(label)
        ? 1
        : /^(monthly|30)/.test(label)
          ? 2
          : -1
    if (index < 0 || readings[index] !== -1) continue
    const part = text.slice(pos, Math.min(pos + 160, matches[i + 1]?.index ?? text.length))
    const value = part.match(
      /(?:^|[^\d.,-])(\d{1,3}(?:\.\d+)?)\s*%\s*(used|consumed|left|remaining|available)?/i,
    )
    if (!value || Number(value[1]) > 100) continue
    if (!value[2] && /(?:of (?:your|the) monthly|of (?:the )?allowance|discount|off\b)/i.test(part)) continue
    const remaining =
      /left|remaining|available/i.test(value[2] || '') ||
      /(?:remaining|left)\s*:?\s*$/i.test(part.slice(0, value.index + 1))
    if (codex && !remaining && !value[2]) continue
    readings[index] = Math.round(remaining ? Number(value[1]) : 100 - Number(value[1]))
    const rel = part.match(
      /resets?\s+in\s+(?:(\d+)\s*d(?:ays?)?\s*)?(?:(\d+)\s*h(?:ours?|rs?)?\s*)?(?:(\d+)\s*m(?:in(?:ute)?s?)?)?/i,
    )
    if (rel) {
      const minutes = Number(rel[1] || 0) * 1440 + Number(rel[2] || 0) * 60 + Number(rel[3] || 0)
      if (minutes > 0 && minutes <= [300, 10080, 44640][index]) resets[index] = minutes
    }
  }
  if (readings.every((n) => n < 0)) return ''
  const tier = codex
    ? ['', 'plus', 'pro', 'business', 'enterprise', 'go'].indexOf(
        (text.match(/\bChatGPT\s+(plus|pro|business|enterprise|go)\b/i)?.[1] || '').toLowerCase(),
      )
    : go
      ? /\bGo Plus\s+(plan|subscription)\b/i.test(text)
        ? 5
        : /\bGo Teams\s+(plan|subscription)\b/i.test(text)
          ? 6
          : 4
      : /\b(?:Claude Max|Max plan|Max subscription)\b/i.test(text)
        ? 2
        : /\b(?:Claude Pro|Pro plan|Pro subscription)\b/i.test(text)
          ? 1
          : 0
  return [tier, ...readings, ...resets].join(',')
}
function visibleUsage(provider) {
  if (location.protocol !== 'https:' || location.port) return ''
  const path = location.pathname
  if (provider === 'codex') {
    if (location.hostname !== 'chatgpt.com' || !/^\/codex\/settings\/usage\/?$/.test(path)) return ''
  } else if (provider === 'claude') {
    if (
      location.hostname !== 'claude.ai' ||
      !/^\/(?:[a-z]{2}(?:-[A-Z]{2})?\/)?settings\/usage\/?$/.test(path)
    )
      return ''
  } else if (provider === 'go') {
    if (
      !['opencode.ai', 'console.opencode.ai'].includes(location.hostname) ||
      !/(?:^|\/)(?:go|go-subscription|subscription|usage)(?:\/|$)/i.test(path)
    )
      return ''
  } else return ''
  if (document.querySelector('input[type=password]')) return ''
  const area = document.querySelector('main,[role=main]') || document.body
  if (!area) return ''
  const text = area.innerText
  if (provider === 'go' && !/\b(?:go|allowance)\b/i.test(text)) return ''
  return readUsageText(provider, text)
}
