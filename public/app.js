let usageReaderReady
function loadUsageReader() {
  return (usageReaderReady ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = '/usage-page.js'
    script.onload = resolve
    script.onerror = reject
    document.head.append(script)
  }))
}
const providers = {
  codex: {
    name: 'ChatGPT',
    icon: 'openai',
    label: 'ChatGPT via Codex',
    link: 'https://chatgpt.com/codex/settings/usage',
    help: 'Install Codex, then choose <strong>Sign in with browser</strong>, or run <code>codex login</code>. LimitDeck reads the active Codex plan and its limits. Regular ChatGPT message limits are separate.',
  },
  claude: {
    name: 'Claude',
    icon: 'claude',
    label: 'Claude Code',
    link: 'https://claude.ai/settings/usage',
    help: 'Works with the Claude desktop app and with Claude Code. In the desktop app, open the <strong>Code</strong> tab once so that it installs Claude Code. Then choose <strong>Sign in with browser</strong>. If your version does not report usage, enable the status line here and use Claude Code in a terminal.',
  },
  go: {
    name: 'OpenCode',
    icon: 'opencode',
    label: 'OpenCode',
    link: 'https://opencode.ai/console',
    help: 'Run <code>/connect</code> in OpenCode and choose OpenCode Go. LimitDeck finds that sign-in by itself. You can also set OPENCODE_GO_API_KEY on the host and restart LimitDeck.',
  },
  // These connect on their own when the tool is signed in on this computer, and stay hidden when it is not.
  gemini: {
    name: 'Gemini',
    icon: 'sparkle',
    label: 'Gemini CLI',
    link: 'https://aistudio.google.com/usage',
    help: 'Run <code>gemini</code> once and choose <strong>Login with Google</strong>. LimitDeck reads the daily Pro and Flash quotas. API-key and Vertex sign-ins have no quota to show.',
    extra: true,
  },
  copilot: {
    name: 'Copilot',
    icon: 'bot',
    label: 'GitHub Copilot',
    link: 'https://github.com/settings/copilot/features',
    help: 'Install the GitHub CLI and run <code>gh auth login</code>. LimitDeck reads your monthly premium requests with that sign-in.',
    extra: true,
  },
  cursor: {
    name: 'Cursor',
    icon: 'mouse-pointer-2',
    label: 'Cursor',
    link: 'https://cursor.com/dashboard?tab=usage',
    help: 'Open Cursor on this computer and sign in. LimitDeck reads the monthly plan usage with that sign-in.',
    extra: true,
  },
  deepseek: {
    name: 'DeepSeek',
    icon: 'fish',
    label: 'DeepSeek API',
    link: 'https://platform.deepseek.com/usage',
    help: 'Paste an API key from the DeepSeek platform, or set DEEPSEEK_API_KEY on the host and restart LimitDeck. LimitDeck shows your account balance.',
    extra: true,
  },
}
// A tool that was not found stays out of the way until it is installed or signed in.
const offered = (id, items = data()) =>
  !providers[id].extra || (items[id] && items[id].reason !== 'missing') || id === 'deepseek'
const core = (id) => !providers[id].extra
const ids = Object.keys(providers)
const labels = ['5h limit', 'Weekly', 'Monthly']
const tabs = ['Overview', 'Sessions', 'Connections']
const query = (s) => document.querySelector(s)
const panel = query('main'),
  modal = query('dialog')
const icon = (id) => `<svg aria-hidden="true"><use href="icons.svg#${id}"/></svg>`
const command = (name, key, label, hint = label) =>
  `<button class="command" data-action="${name}" title="${hint}"><kbd>${key}</kbd> ${label}</button>`
const read = (k, d) => JSON.parse(localStorage.getItem(k) ?? 'null') ?? d
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v))
const bridge = window.webkit?.messageHandlers?.deck
let phone = null,
  pairing = null
if (bridge) document.documentElement.classList.add('desktop')
// On Windows, the page draws its own card in a clear window.
const glass =
  bridge && location.search.includes('glass')
    ? (await import('./glass.js')).openGlass({
        panel,
        modal,
        post: (message) => bridge.postMessage(message),
        fold: () => expanded && dismiss(),
      })
    : null
const floating = location.search.includes('floating')
if (floating) document.documentElement.classList.add('floating')
const prefs = read('prefs', { interval: 5, clock: false })
const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const cleanCatName = (s) =>
  [
    ...String(s ?? '')
      .replace(/\s+/g, ' ')
      .trim(),
  ]
    .slice(0, 32)
    .join('')
    .trim()
let compact = floating || !location.search.includes('overview'),
  tab = 0,
  filter = 'all',
  busy = false,
  timer,
  toastTimer
let personal = {},
  preview = false,
  demo = false,
  remote = false,
  updated = Date.now(),
  sample,
  checking = [],
  signingIn = null
if (location.hash.startsWith('#pair=')) {
  localStorage.setItem('pair', location.hash.slice(6))
  history.replaceState(null, '', location.pathname + location.search)
}
function examples() {
  const now = Date.now()
  const start = new Date().setHours(0, 0, 0, 0)
  const rows = [
    [
      [28, 134],
      [89, 5100],
    ],
    [
      [62, 222],
      [45, 2730],
    ],
    [
      [84, 71],
      [73, 8240],
      [56, 17640],
    ],
  ]
  return Object.fromEntries(
    ids.filter(core).map((id, i) => [
      id,
      {
        windows: rows[i].map(([left, min]) => ({ left, reset: now + min * 60000 })),
        sessions: [
          [0.96, 0.82, 0.65, 0.48, 0.27, 0.17],
          [0.92, 0.74, 0.41, 0.12],
          [0.86, 0.35],
        ][i].map((f) => start + (now - start) * f),
        plan: ['Business', 'Max 5×', 'Go'][i],
        connected: true,
        source: 'Sample',
        updated: now,
      },
    ]),
  )
}
const data = () => (demo ? sample : personal)
const time = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
const date = (ms) =>
  new Date(ms).toLocaleString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
function remaining(ms) {
  if (!ms) return '—'
  const m = Math.ceil((ms - Date.now()) / 60000)
  if (m <= 0) return 'Due'
  if (prefs.clock) return m > 1440 ? new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' }) : time(ms)
  if (m >= 1440) return Math.floor(m / 1440) + 'd ' + Math.floor((m % 1440) / 60) + 'h'
  return m >= 60 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : m + 'm'
}
function age(ms) {
  const m = Math.floor((Date.now() - ms) / 60000)
  if (m < 1) return 'just now'
  return m < 60 ? m + 'm ago' : m < 1440 ? Math.floor(m / 60) + 'h ago' : Math.floor(m / 1440) + 'd ago'
}
function toast(s) {
  clearTimeout(toastTimer)
  const el = query('#toast')
  el.textContent = s
  el.classList.add('visible')
  toastTimer = setTimeout(() => el.classList.remove('visible'), 3200)
}
function activeIds() {
  return ids.filter((id) => {
    const item = data()[id]
    return item?.connected || item?.windows?.length || item?.budget || item?.balance || item?.links?.length
  })
}
function nameOf(id, items = data()) {
  return [providers[id].name, items[id]?.plan].filter(Boolean).join(' ')
}
function brand(id, badge = true, items = data()) {
  const plan = items[id]?.plan
  const p = providers[id]
  return `<span class="brand">${icon(p.icon)}${p.name}${badge && plan ? `<span class="badge">${plan}</span>` : ''}</span>`
}
function level(win) {
  return win && !(win.reset && win.reset <= Date.now()) ? win.left : null
}
const meterData = (id, j, n, reset, text) =>
  `data-meter="${id}-${j}" data-level="${n ?? ''}" data-reset="${reset ?? ''}" ${text ? 'data-coins' : ''}`
function track(n) {
  return `<span class="track" aria-hidden="true">[<span class="bar"><span class="fill" style="width:${n ?? 0}%"></span></span>]</span>`
}
const manualCount = (item) =>
  item?.count != null && new Date(item.updated).toDateString() === new Date().toDateString() ? item.count : null
function overview(id) {
  const item = data()[id] || {},
    count = manualCount(item) ?? item.sessions?.length
  const title = providers[id].label
  const info = demo ? '' : status(item)
  const rows = meters(item)
  return `<section class="provider">
    <div class="spread plan">
      <button title="${title} details" data-detail="${id}">${brand(id)}</button>
      ${core(id) ? `<button class="sessionBtn" data-session="${id}">${count == null ? 'Sessions' : count + ' session' + (count === 1 ? '' : 's')}</button>` : ''}
    </div>
    ${info ? `<small>${info}</small>` : ''}
    ${
      rows.length
        ? rows
            .map(({ win, label, text }, j) => {
              const n = level(win),
                reset = win?.reset
              return `<button class="meter ${n != null && n <= 15 ? 'low' : ''}" ${meterData(id, j, n, reset, text)} data-detail="${id}" title="${reset ? 'Resets ' + date(reset) : 'Open details'}">
        <span class="name">${label}<span class="suffix">${j && !['Budget', 'Balance'].includes(label) ? ' limit' : ''}</span>:</span>${text ? '<span class="track"></span>' : track(n)}
        <span class="pct">${reading(n, text)}</span>
        <span class="times">${reset ? (reset <= Date.now() ? '(update due)' : `(<span class="prefix">resets${prefs.clock ? '' : ' in'} </span>${remaining(reset)})`) : ''}</span>
      </button>`
            })
            .join('')
        : `<button class="basic" style="margin-top:12px" data-detail="${id}">${missing(id, item)} ${icon('arrow-right')}</button>`
    }
  </section>`
}
function sessions() {
  const visible = ids.filter((id) => filter === 'all' || filter === id)
  const counts = visible.filter((id) => manualCount(data()[id]) != null)
  const list = visible
    .filter((id) => !counts.includes(id))
    .flatMap((id) => (data()[id]?.sessions || []).map((at) => ({ id, at })))
    .sort((a, b) => b.at - a.at)
  return `<div class="spread subhead"><h2>Today’s sessions</h2><small>${list.length + counts.reduce((sum, id) => sum + manualCount(data()[id]), 0)} recorded</small></div>
    <div class="filters">${['all', ...ids.filter(core)].map((id) => `<button class="choice ${id === filter ? 'active' : ''}" data-filter="${id}">${providers[id]?.name || 'All'}</button>`).join('')}</div>
    <div class="scroll">${counts.map((id) => `<div class="entry">${brand(id, false)}<small>${manualCount(data()[id])} · Manual</small></div>`).join('')}${list.map(({ id, at }) => `<div class="entry">${brand(id, false)}<time>${time(at)}</time></div>`).join('') || (counts.length ? '' : '<p class="empty">No sessions recorded today.</p>')}</div>
    <p class="note">${demo ? 'These sample sessions illustrate a day of activity.' : 'Session start times on the host computer, from Codex, Claude Code and OpenCode. Manual counts have no start times.'}</p>`
}
function meters(item) {
  const rows = (item.windows || []).map((win, i) => ({ win, label: item.labels?.[i] ?? labels[i] }))
  if (item.budget) rows.push({ win: item.budget, label: 'Budget' })
  const b = item.balance
  if (b && Number.isFinite(b.amount))
    rows.push({ win: null, label: 'Balance', text: b.amount.toFixed(2) + ' ' + String(b.currency).slice(0, 3) })
  return rows
}
const reading = (n, text) => text ?? (n == null ? '—' : n + '% left')
function missing(id, item) {
  if (signingIn === id) return 'Finish the sign-in in your browser…'
  if (id === 'go' && item.connected) return 'Connected · Open to read Go limits'
  if (id === 'claude' && item.connected) return 'Connected · Waiting for the first usage reading'
  if (item.reason) return reasonText(item, id)
  if (item.links?.length) return item.links.map((p) => p.name).join(' · ') + ' · No quota reported'
  return 'No quota reported'
}
function status(item) {
  if (!item) return 'Not detected'
  if (item.windows?.length || item.budget || item.balance)
    return (item.error ? 'Cached' : item.source) + ' · ' + age(item.updated)
  if (item.connected) return 'Detected · No quota yet'
  if (item.reason) return reasonText(item)
  if (item.links?.length) return 'Provider connections only'
  if (item.error) return 'Check connection'
  return 'Not detected'
}
function reasonText(item, id) {
  if (id && signingIn === id) return 'Finish the sign-in in your browser…'
  if (id && checking.includes(id) && !item?.reason) return 'Checking…'
  if (id === 'claude' && item?.reason === 'missing') return 'Open the Code tab in Claude, or connect here'
  if (id && core(id) && item?.reason === 'signed-out') return 'Not signed in yet'
  if (id === 'deepseek' && item?.reason === 'missing') return 'Add an API key to connect'
  if (id === 'deepseek' && item?.reason === 'signed-out') return 'API key not accepted'
  if (id && providers[id].extra && item?.reason === 'missing') return 'Not found on this computer'
  if (item?.reason === 'expired') return 'Run gemini once to renew the sign-in'
  return (
    {
      missing: 'Command-line tool not found',
      timeout: 'Check timed out',
      unsupported: 'CLI did not return usage',
      api: 'API access only',
      'signed-out': 'No subscription sign-in found',
    }[item?.reason] || 'Not connected'
  )
}
function connectionRow(id) {
  const item = data()[id] || {}
  const message = item.connected ? missing(id, item) : reasonText(item, id)
  return `<button class="connectRow" data-detail="${id}"><span>${brand(id)}<small>${message}</small></span><strong>${remote ? 'Details' : 'Connect'} ${icon('arrow-right')}</strong></button>`
}
function linked(items) {
  const links = items.go?.links
  if (!links?.length) return ''
  return `<section class="linked"><small>Linked through OpenCode · no quota reported</small><p>${links.map((p) => p.name).join(' · ')}</p></section>`
}
function connections() {
  return `<div class="spread subhead"><h2>Connections</h2><button class="basic" data-action="devices">${icon('smartphone')} Phone</button></div>
    <p>${preview ? 'Demo only. Download LimitDeck to detect signed-in providers on your Mac or PC.' : remote ? 'Read-only · Sign in to providers on the host computer.' : 'Sign in to a provider on this computer. LimitDeck checks again when you return.'}</p>
    ${ids
      .map((id) => {
        const item = personal[id]
        return `<section class="connection">
        <div class="spread">${brand(id, true, personal)}<button class="basic" data-detail="${id}">${preview ? 'Setup' : item?.windows?.length || item?.budget || item?.balance ? 'Manage' : remote ? 'Details' : item?.connected ? 'Details' : 'Connect'}</button></div>
        <p>${preview ? providers[id].label : item?.reason || signingIn === id || (!item && checking.includes(id)) ? reasonText(item, id) : status(item)}</p></section>`
      })
      .join('')}
    ${linked(personal)}
    <div class="spread note">${preview ? '<a class="basic" href="LimitDeck.zip" download>Download ZIP</a>' : `<button class="basic primary" data-action="connect-all" ${busy ? 'disabled' : ''} title="Find every AI tool on this computer and connect it">${busy ? 'Connecting…' : 'Connect all'}</button>`}<button class="basic" data-action="toggle">${demo ? 'Use my data' : 'View demo'}</button></div>`
}
function emptyState() {
  if (checking.length && !demo)
    return '<div class="discover"><h2>Sniffing out your AI tools…</h2><p>This takes a few seconds.</p><p class="steps" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></p></div>'
  return `<div class="discover"><h2>${preview ? 'Preview mode' : 'No providers detected'}</h2>
  <p>${preview ? 'Run LimitDeck on your computer to find your plans.' : remote ? 'Sign in to a provider on the host computer.' : bridge ? 'Choose Connections to sign in to your providers.' : 'Sign in to an AI tool on this computer, such as Claude Code, Codex, OpenCode, Gemini CLI, GitHub Copilot or Cursor, then choose Connect all.'}</p>
  ${phone || pairing ? '<button class="basic" data-action="devices">Phone</button> ' : ''}<button class="basic" data-action="mode">Connections ${icon('arrow-right')}</button>
  ${preview ? '<button class="basic" data-action="toggle">View demo</button>' : '<button class="basic primary" data-action="connect-all">Connect all</button>'}</div>`
}
function overviewPage() {
  const active = activeIds()
  if (!active.length) return emptyState()
  return (
    active.map(overview).join('') +
    ids
      .filter((id) => !active.includes(id) && offered(id))
      .map(connectionRow)
      .join('') +
    linked(data()) +
    (demo ? '' : '<button class="basic note" data-action="mode">Manage connections</button>')
  )
}
// All artwork uses the same pixel grid. The paws rest on the panel's top line at y=18.
const companion = `<svg class="cat" aria-hidden="true" viewBox="0 0 44 21" fill="currentColor" shape-rendering="crispEdges">
  <defs>
    <g id="ears">
      <path d="M3 11V4h2v1h1v1h1v1h2v4z"/>
      <path fill="#777" d="M4 6h1v1h1v1H4z"/>
    </g>
    <path id="paw" d="M0 0h5v2H4v1H1V2H0z"/>
    <path id="heart" d="M1 0h2v1h1V0h2v1h1v2H6v1H5v1H4v1H3V5H2V4H1V3H0V1h1z"/>
    <path id="spark" d="M2 0h1v2h2v1H3v2H2V3H0V2h2z"/>
  </defs>
  <g class="lounging">
    <g class="tail"><path d="M21 16h8v-1h2v-2h1V9h1V8h2v1h1v5h-1v2h-1v1h-2v1H21z"/>
      <path fill="#777" d="M32 11h4v1h-4zM31 14h4v1h-4z"/></g>
    <g class="haunch">
      <path d="M13 10h11v1h2v1h1v2h1v4H12z"/>
      <path fill="#999" d="M21 10h2v3h-2zM24 11h1v3h-1z"/>
    </g>
    <g class="head">
      <use href="#ears" class="ear"/>
      <g transform="translate(22 0) scale(-1 1)"><use href="#ears" class="earR"/></g>
      <path d="M6 7h10v1h2v2h2v2h1v5h-1v1H2v-1H1v-5h1v-2h2V8h2z"/>
      <path fill="#999" d="M9 7h1v2H9zM12 7h1v2h-1z"/>
      <g fill="#000" class="face">
        <path class="closedEyes" d="M5 13h4v1H5zM13 13h4v1h-4z"/>
        <g class="gaze"><path class="openEyes" d="M6 11h2v3H6zM14 11h2v3h-2z"/></g>
        <path class="happyEyes" d="M5 12h1v-1h2v1h1v1H8v-1H6v1H5zM13 12h1v-1h2v1h1v1h-1v-1h-2v1h-1z"/>
        <path d="M10 14h2v1h-2z"/>
        <path class="smile" d="M9 15h1v1h2v-1h1v1h-1v1h-2v-1H9z"/>
        <path fill="#888" d="M3 15h3v1H3zM16 15h3v1h-3z"/>
        <g class="yawnMouth"><path d="M9 15h4v1h1v2H8v-2h1z"/><path fill="#666" d="M10 17h2v1h-2z"/></g>
        <path class="frown" d="M10 16h2v1h1v1h-1v-1h-2v1H9v-1h1z"/>
      </g>
      <path class="sweat" fill="#ccc" d="M17 1h1v1h1v2h-3V2h1z"/>
      <g class="puff"><use href="#spark" x="-3" y="7"/><use href="#spark" x="20" y="7"/><use href="#spark" transform="translate(9 17) scale(.6)"/></g>
    </g>
    <g class="leftPaw"><use href="#paw" x="4" y="17"/><path fill="#999" d="M6 18h1v1H6z"/></g>
    <g class="rightPaw"><use href="#paw" x="13" y="17"/><path fill="#999" d="M15 18h1v1h-1z"/></g>
    <g class="wavePaw">
      <path d="M17 16v-5h1V9h1V8h3v1h1v5h-1v3h-2v1h-3z"/>
      <path fill="#666" d="M18 10h1v1h-1zM20 9h1v1h-1zM22 10h1v1h-1zM19 12h3v2h-3z"/>
    </g>
  </g>
  <g class="sleep">
    <path d="M23 4h5v1h-1v1h-1v1h-1v1h3v1h-5V8h1V7h1V6h1V5h-3z"/>
    <path class="farZ" d="M31 0h4v1h-1v1h-1v1h2v1h-4V3h1V2h1V1h-2z"/>
  </g>
  <path class="alert" d="M24 1h2v5h-2zM24 7h2v2h-2z"/>
  <g class="love">
    <use href="#heart" x="23" y="2"/>
    <use href="#heart" transform="translate(32 4) scale(.62)"/>
    <use href="#spark" transform="translate(19 -1) scale(.55)"/>
  </g>
  <g class="stars"><use href="#spark" x="-4" y="6"/><use href="#spark" x="32" y="1"/></g>
  <g class="runner">
    <g class="runTail">
      <path d="M13 10H8V9H6V7H5V4H4V3H2v1H1v4h1v2h2v2h3v1h6z"/>
      <path fill="#777" d="M1 6h4v1H1zM3 9h3v1H3z"/>
    </g>
    <g class="hindLegs"><path fill="#888" d="M11 12h4v3h2v2h-5z"/><path d="M9 12h5v3h-1v1h2v2h-5v-1H9z"/></g>
    <g class="foreLegs"><path fill="#888" d="M19 13h3v2h-1v2h-4v-2h2z"/><path d="M22 13h4v3h2v2h-5v-1h-1z"/></g>
    <path d="M8 11h1V9h2V8h11v1h3v2h1v4H9v-1H8z"/>
    <path fill="#999" d="M11 8h2v3h-2zM15 8h2v2h-2z"/>
    <path d="M19 2h2v1h1v1h1v1h5V4h1V3h1V2h2v7h1v2h2v2h-2v1h-2v1H20v-1h-2v-2h-1V8h1V7h1z"/>
    <path fill="#777" d="M20 4h1v1h1v1h-2zM31 4h-1v1h-1v1h2zM24 5h1v2h-1zM27 5h1v2h-1zM24 12h3v1h-3z"/>
    <path fill="#000" d="M27 9h2v2h-2zM33 11h2v1h-2z"/>
  </g>
  <g class="butterfly"><path class="wings" d="M0 0h2v1h1v1h1V1h1V0h2v2h-1v1h1v1h-2V3h-1v1H3V3H2v1H0V3h1V2H0z"/></g>
</svg><span class="mew" aria-hidden="true">mew!</span><span class="say achoo" aria-hidden="true">achoo!</span><span class="say eep" aria-hidden="true">eep…</span>`

const yarn = `<button class="yarn" data-action="yarn" aria-label="Play with yarn (Y)">
  <svg aria-hidden="true" viewBox="0 0 24 13" shape-rendering="crispEdges" fill="currentColor">
    <path class="thread" d="M0 10h2V9h3v1h2v1h3v-1h4v1h-3v1H6v-1H4v-1H2v1H0z"/>
    <g class="ball">
      <path d="M15 1h5v1h2v2h1v5h-1v2h-2v1h-5v-1h-2V9h-1V4h1V2h2z"/>
      <path fill="#111" d="M13 5h1V4h1V3h1V2h1v2h-1v1h-1v1h-2zM13 8h2V7h1V6h1V5h1V3h1v3h-1v1h-1v1h-1v1h-3zM16 10h2V9h1V8h1V6h1v3h-1v1h-1v1h-3zM20 3h1v1h1v1h-2z"/>
    </g>
  </svg>
</button>`

const treat = `<button class="treat" data-action="treat" aria-label="Give the cat a treat (T)">
  <svg aria-hidden="true" viewBox="0 0 14 8" shape-rendering="crispEdges" fill="currentColor">
    <path d="M3 1h5v1h2v1h1v2h-1v1H8v1H3V6H2V5H1V3h1V2h1zM11 3h1V2h1V1h1v6h-1V6h-1V5h-1z"/>
    <path fill="#111" d="M3 3h1v1H3z"/><path fill="#777" d="M6 3h1v2H6zM8 3h1v2H8z"/>
  </svg>
</button>`
const bubble = '<span class="bubble" aria-hidden="true" hidden><span></span><span class="rest"></span></span>'

const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let reactionIndex = 0,
  idleIndex = 0,
  wasLow = false
let reactionTimer, chaseFrame
function clearTricks() {
  clearTimeout(reactionTimer)
  cancelAnimationFrame(chaseFrame)
  const stage = query('.catStage')
  if (!stage) return
  stage.removeAttribute('data-trick')
  stage.style.cssText = ''
}

// Only the eye dots move, one pixel at a time.
panel.addEventListener('pointermove', (e) => {
  if (!panel.classList.contains('awake') || reduced.matches || e.pointerType !== 'mouse') return
  const cat = query('.cat')
  if (!cat) return
  const rect = cat.getBoundingClientRect()
  const x = e.clientX - (rect.left + rect.width * 0.25)
  const y = e.clientY - (rect.bottom - rect.width * 0.22)
  const gaze = cat.querySelector('.gaze')
  const dx = Math.abs(x) < 20 ? 0 : Math.sign(x)
  const dy = Math.abs(y) < 16 ? 0 : Math.sign(y)
  const shift = `translate(${dx} ${dy})`
  if (gaze.getAttribute('transform') !== shift) gaze.setAttribute('transform', shift)
})

function react(trick) {
  clearTricks()
  const stage = query('.catStage')
  if (!stage) return
  // Restart even if two taps arrive in the same animation frame.
  void stage.offsetWidth
  stage.dataset.trick = trick
  reactionTimer = setTimeout(clearTricks, durations[trick] ?? 1450)
}
const durations = { wash: 2050, yawn: 2450, sneeze: 1850, flutter: 3650, worry: 2650, bow: 1950, nom: 2300 }
// Tricks that play by themselves; hovering or reduced motion stops them.
const idleTricks = ['wash', 'yawn', 'flutter']
function lowOnUsage() {
  const id = featured()
  return !!id && meters(data()[id] || {}).some(({ win }) => (level(win) ?? 100) <= 15)
}

function playYarn() {
  addLove()
  if (reduced.matches) return react('purr')
  say(pick(['mine!', 'got it!', 'again, again!']))
  clearTricks()
  const stage = query('.catStage')
  if (!stage) return
  stage.dataset.trick = 'chase'
  const perch = query('.perch')
  const toy = query('.yarn')
  const pixel = perch.offsetWidth / 44
  const ballX = toy.offsetLeft + (toy.offsetWidth * 17.5) / 24
  const start = perch.offsetLeft
  const contact = ballX - start - pixel * 35
  const travel = Math.max(25, stage.clientWidth - ballX - Math.max(120, stage.clientWidth * 0.31))
  const started = performance.now()
  const unit = (n) => Math.min(1, Math.max(0, n))
  const arc = (t) => 4 * t * (1 - t)
  function frame(now) {
    if (!stage.isConnected || reduced.matches || now - started >= 3000) return clearTricks()
    chaseFrame = requestAnimationFrame(frame)
    const t = Math.max(0, now - started) / 1000
    let catX = 0,
      lift = 0,
      yarnX = 0,
      bounce = 0,
      direction = 1
    // A crouch, pounce, then two progressively smaller bounces.
    if (t < 0.25) {
      catX = -pixel * t * 8
      lift = -pixel * 1.5
    } else if (t < 0.75) {
      const f = (t - 0.25) * 2
      catX = contact * f - 2 * pixel * (1 - f)
      lift = 5 * pixel * arc(f)
    } else if (t < 1.75) {
      const f = t - 0.75
      yarnX = travel * f * (2 - f)
      bounce = pixel * (f < 0.5 ? 9 * arc(2 * f) : f < 0.75 ? 4 * arc((f - 0.5) * 4) : 1.5 * arc((f - 0.75) * 4))
      const follow = unit((f - 0.12) / 0.8)
      catX = contact + travel * follow
      lift = 1.7 * pixel * arc((follow * 3) % 1)
    } else {
      // A second swat rolls the yarn back, then the cat bounds home.
      const f = unit((t - 1.75) / 0.66)
      yarnX = travel * (1 - f) * (1 - f)
      bounce = 3 * pixel * arc(f)
      const back = unit((t - 1.95) / 0.91)
      direction = t < 1.9375 ? 1 : -1
      catX = (contact + travel) * (1 - back)
      lift = pixel * (back < 0.5 ? 5 : 2) * arc((back * 2) % 1)
    }
    const stride = lift > 0 ? 2 * Math.sin(4 * Math.PI * t) : 0
    const set = (key, value) => stage.style.setProperty('--' + key, value)
    set('cat-x', Math.round(catX) + 'px')
    set('cat-y', Math.round(-lift) + 'px')
    set('direction', direction)
    set('stride', stride + 'px')
    set('yarn-x', Math.round(yarnX) + 'px')
    set('yarn-y', Math.round(-bounce) + 'px')
    set('spin', Math.round(((yarnX / (toy.offsetWidth * 0.23)) * 180) / Math.PI) + 'deg')
  }
  frame(started)
}
let expanded = false
let leaveTimer
let suppressHover = false
let preferred = read('featuredPlan', null)
function featured() {
  const active = activeIds()
  return active.includes(preferred)
    ? preferred
    : active.find((id) => data()[id].windows?.length || data()[id].budget) || active[0]
}
function planBlock(id, primary = false) {
  const item = data()[id] || {}
  const count = manualCount(item) ?? item.sessions?.length
  const name = nameOf(id)
  const rows = meters(item)
  const usage = rows.length
    ? rows
        .map(({ win: w, label, text }, j) => {
          const n = level(w)
          return `<span class="petMeter ${n != null && n <= 15 ? 'low' : ''}" ${meterData(id, j, n, w?.reset, text)}>
      <span class="name">${label === '5h limit' ? '5h' : label}:</span>${text ? '<span class="track"></span>' : track(n)}
      <span class="pct">${reading(n, text)}</span>
      <span class="times">${w?.reset ? '(' + remaining(w.reset) + ')' : ''}</span>
    </span>`
        })
        .join('')
    : `<span class="missing">${missing(id, item)}</span>`
  const status =
    item.error && (item.windows?.length || item.budget)
      ? 'Cached'
      : ['Manual', 'Pasted'].includes(item.source)
        ? item.source
        : ''
  const summary = [status, count == null ? '' : count + ' session' + (count === 1 ? '' : 's')]
    .filter(Boolean)
    .join(' · ')
  return `<button class="petPlan" data-plan="${id}" ${primary ? 'data-action="reveal" aria-controls="others" aria-expanded="' + expanded + '"' : 'title="Show ' + name + ' first"'}>
      <span class="spread">${brand(id)}<span class="sessionTotal">${summary}${primary ? '' : icon('pin')}</span></span>
      ${usage}
    </button>`
}
// ---- A companion, not only a gauge: it talks, likes to be stroked and fed, and shares the full view. ----
const pick = (list) => list[Math.floor(Math.random() * list.length)]
let typing, hush
function say(text, ms = 2600) {
  const box = query('.bubble')
  if (prefs.quiet || !box) return
  clearInterval(typing)
  clearTimeout(hush)
  const [shown, rest] = box.children
  const chars = [...text]
  // The hidden rest keeps the bubble at its final size while the text types itself.
  const step = (i) => {
    shown.textContent = chars.slice(0, i).join('')
    rest.textContent = chars.slice(i).join('')
  }
  let i = reduced.matches ? chars.length : 1
  step(i)
  box.hidden = true
  void box.offsetWidth
  box.hidden = false
  typing = setInterval(() => (i < chars.length ? step(++i) : clearInterval(typing)), 26)
  hush = setTimeout(() => (box.hidden = true), ms + chars.length * 26)
}
function greet() {
  const hour = new Date().getHours()
  const hello = hour < 5 ? 'still awake?' : hour < 12 ? 'good morning!' : hour < 18 ? 'hi there!' : 'good evening!'
  const name = cleanCatName(prefs.catName)
  say(name ? `${hello} I’m ${name}` : hello)
}
function aboutMeter({ level: n, reset, coins }) {
  if (coins != null) return pick(['shiny coins!', 'treat money!'])
  if (n === '') return 'no number yet…'
  const back = Number(reset) > Date.now() ? ` back ${prefs.clock ? 'at' : 'in'} ${remaining(Number(reset))}` : ''
  if (n <= 0) return 'all gone. nap time!' + back
  if (n <= 15) return pick(['almost empty!', 'go easy…']) + back
  if (n < 40) return pick(['small bites now.', 'save me some.']) + back
  return n < 70 ? pick(['doing fine!', 'half a bowl. nice']) : pick(['so much left!', 'full bowl! zoom!'])
}
// Hearts fill when you play and fade slowly, one every three hours.
let lovedAt = 0
function love() {
  const { n = 2, at = Date.now() } = read('love', {})
  return Math.min(5, Math.max(0, n - Math.floor((Date.now() - at) / 10800000)))
}
const heartRow = () =>
  [0, 1, 2, 3, 4]
    .map((i) => `<svg viewBox="0 0 7 6" ${i < love() ? 'class="on"' : ''}><use href="#heart"/></svg>`)
    .join('')
const heartTitle = () =>
  `${cleanCatName(prefs.catName) || 'Your cat'} feels loved: ${love()} of 5. Stroke, feed or play.`
function addLove() {
  if (Date.now() - lovedAt < 3000) return
  lovedAt = Date.now()
  const n = Math.min(5, love() + 1)
  save('love', { n, at: Date.now() })
  const row = query('.hearts')
  if (!row) return
  row.innerHTML = heartRow()
  row.title = heartTitle()
  row.setAttribute('aria-label', heartTitle())
  row.children[n - 1].classList.add('new')
}
const shapes = {
  heart: ['0 0 7 6', 'M1 0h2v1h1V0h2v1h1v2H6v1H5v1H4v1H3V5H2V4H1V3H0V1h1z'],
  spark: ['0 0 5 5', 'M2 0h1v2h2v1H3v2H2V3H0V2h2z'],
  crumb: ['0 0 2 2', 'M0 0h2v2H0z'],
}
const layer = document.createElement('div')
layer.id = 'fx'
layer.setAttribute('aria-hidden', 'true')
document.body.append(layer)
function puff(x, y, shape, count = 1, size = 14, spread = 26) {
  if (reduced.matches || layer.childElementCount > 40) return
  const origin = layer.getBoundingClientRect()
  x -= origin.left
  y -= origin.top
  for (let i = 0; i < count; i++) {
    const [box, path] = shapes[shape]
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', box)
    svg.innerHTML = `<path d="${path}"/>`
    svg.style.cssText = `left:${Math.round(x - size / 2)}px;top:${Math.round(y - size / 2)}px;width:${size}px;height:${size}px`
    layer.append(svg)
    const angle = count === 1 ? -Math.PI / 2 + (Math.random() - 0.5) : (i / count) * 2 * Math.PI + Math.random() * 0.5
    const to = `translate(${Math.round(Math.cos(angle) * spread)}px, ${Math.round(Math.sin(angle) * spread)}px)`
    svg.animate(
      [
        { transform: 'none', opacity: 1 },
        { transform: to, opacity: 1, offset: 0.7 },
        { transform: to, opacity: 0 },
      ],
      { duration: count === 1 ? 900 : 480, easing: 'ease-out' },
    ).onfinish = () => svg.remove()
  }
}
function catCenter() {
  const box = query('.cat')?.getBoundingClientRect()
  return box && [box.left + box.width * 0.27, box.top + box.height * 0.5]
}
function party(name) {
  react('hop')
  say(`yay! ${name} is here!`, 3600)
  addLove()
  const at = catCenter()
  if (at) puff(...at, 'spark', 10, 15, 58)
}
let eating = false
function feed() {
  const stage = query('.catStage')
  const fish = query('.treat svg')
  if (!fish || eating || stage.dataset.trick === 'chase') return
  addLove()
  react('nom')
  if (reduced.matches) return say('nom nom!')
  eating = true
  const from = fish.getBoundingClientRect()
  const cat = query('.cat').getBoundingClientRect()
  const dx = cat.left + (cat.width * 11) / 44 - from.left - from.width / 2
  const dy = cat.top + (cat.height * 16) / 21 - from.top - from.height / 2
  // The toss is an arc; the fish shrinks into the open mouth.
  const frames = Array.from({ length: 11 }, (_, i) => {
    const t = i / 10
    return {
      transform: `translate(${dx * t}px, ${dy * t - 104 * t * (1 - t)}px) rotate(${-30 * i}deg) scale(${t > 0.85 ? 0.6 : 1})`,
    }
  })
  fish.animate(frames, { duration: 560, fill: 'forwards' }).onfinish = (done) => {
    fish.style.visibility = 'hidden'
    done.target.cancel()
    say(pick(['nom nom nom', 'yum! fish!', 'best day ever']))
    const mouth = [cat.left + (cat.width * 11) / 44, cat.top + (cat.height * 17) / 21]
    puff(...mouth, 'crumb', 5, 4, 18)
    setTimeout(() => puff(...mouth, 'crumb', 4, 4, 15), 420)
    setTimeout(() => {
      eating = false
      fish.style.visibility = ''
      fish.animate(
        [
          { transform: 'translateY(8px)', opacity: 0 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 300, easing: 'ease-out' },
      )
    }, 1900)
  }
}
// Move the mouse over the fur to stroke the cat. Hearts rise from under the pointer.
let rubbed = 0,
  strokes = 0,
  doze
panel.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return
  if (!compact && sample) {
    panel.classList.add('awake')
    clearTimeout(doze)
    doze = setTimeout(() => !compact && panel.classList.remove('awake'), 12000)
  }
  if (!e.target.closest('.perch')) return
  rubbed += Math.abs(e.movementX) + Math.abs(e.movementY)
  if (rubbed < 55) return
  rubbed = 0
  puff(e.clientX, e.clientY - 8, 'heart', 1, 14, 30)
  if (++strokes % 4) return
  const trick = query('.catStage').dataset.trick
  if (!['purr', 'chase', 'nom'].includes(trick)) react('purr')
  addLove()
  say(pick(['purrrr…', 'more, please', 'right there!', 'you are my favorite']))
})
let talkedAbout, talk
panel.addEventListener('pointerover', (e) => {
  if (e.pointerType !== 'mouse') return
  const row = e.target.closest('[data-meter]')
  if (row?.dataset.meter === talkedAbout) return
  clearTimeout(talk)
  talkedAbout = row?.dataset.meter
  if (row) talk = setTimeout(() => say(aboutMeter(row.dataset)), 160)
})
// Fill a bar from its last value.
const levels = new Map()
function fillMeters() {
  for (const row of panel.querySelectorAll('[data-meter]')) {
    const { meter, level: text } = row.dataset
    if (text === '') continue
    const n = Number(text)
    const before = levels.get(meter)
    if (before === n) continue
    levels.set(meter, n)
    if (before != null && n - before >= 40) say(`${providers[meter.split('-')[0]].name} is full again!`)
    if (!reduced.matches)
      row
        .querySelector('.fill')
        ?.animate([{ width: (before ?? 0) + '%' }, { width: n + '%' }], { duration: 640, easing: 'ease-in-out' })
  }
}
// The first complete check sets the known tools. A tool that connects later gets a welcome.
let friends = null
function welcome() {
  const now = activeIds()
  const added = friends && !demo ? now.filter((id) => !friends.has(id)) : []
  if (!friends) setTimeout(greet, 500)
  friends = new Set(now)
  if (added.length) party(added.map((id) => providers[id].name).join(' & '))
}
document.addEventListener('pointerdown', (e) => {
  if (e.target.closest('button:not(.perch, .petPlan, :disabled)')) puff(e.clientX, e.clientY, 'spark', 5, 8, 20)
})

// Applied as DOM attributes, so the name needs no HTML escaping here.
function nameCat(perch) {
  const name = cleanCatName(prefs.catName)
  perch.setAttribute('aria-label', `Pet ${name || 'the cat'}${compact ? ' and toggle other plans' : ''}`)
  if (name) perch.title = name
  else perch.removeAttribute('title')
}
function catStage() {
  return `<div class="catStage">
      <button class="perch" data-action="cat" aria-controls="others" aria-expanded="${expanded}">${companion}</button>
      ${yarn}${treat}${bubble}
    </div>`
}
const miniStage = () =>
  `<div class="catStage mini"><button class="perch" data-action="cat">${companion}</button>${bubble}</div>`
function moreLabel(open) {
  const n = activeIds().length - 1
  if (n > 0 && data().go?.links?.length && !data().go.connected && !data().go.windows)
    return open ? 'hide all' : n + ' more'
  if (activeIds().length < ids.length) return open ? 'hide all' : 'all providers'
  return open ? 'hide plans' : n + ' more plan' + (n === 1 ? '' : 's')
}
function petBox() {
  const first = featured()
  const others = activeIds().filter((id) => id !== first)
  if (!first) return `<div class="petBox">${emptyState()}<div id="others" inert></div></div>`
  return `<div class="petBox">
    ${demo ? '<span class="petMode">[demo data]</span>' : ''}
    ${planBlock(first, true)}
    <div class="petControls">
      <button data-action="more" aria-controls="others" aria-expanded="${expanded}"><span class="caret" aria-hidden="true">⌄</span><span id="moreLabel">${moreLabel(expanded)}</span></button>
      <span class="hearts" role="img" aria-label="${escapeHtml(heartTitle())}" title="${escapeHtml(heartTitle())}">${heartRow()}</span>
      ${!bridge && !floating && window.documentPictureInPicture ? command('float', 'f', 'float', 'Float above other apps') : ''}
      ${phone || pairing ? '<button data-action="devices" title="Use on an iPhone or Android phone">phone</button>' : ''}
      ${command('compact', 'c', 'full view')}
    </div>
    <div id="others" ${expanded ? '' : 'inert'}><div>
      ${others.map((id) => planBlock(id)).join('')}
      ${ids
        .filter((id) => !activeIds().includes(id) && offered(id))
        .map(connectionRow)
        .join('')}
      ${activeIds()
        .filter((id) => !meters(data()[id]).length)
        .map(
          (id) =>
            `<button class="onlyDetail" data-detail="${id}">Connect ${providers[id].name} ${icon('arrow-right')}</button>`,
        )
        .join('')}
      ${!others.length && meters(data()[first]).length ? `<button class="onlyDetail" data-detail="${first}">${status(data()[first])} · Details ↗</button>` : ''}
      ${
        data().go?.links?.length && (data().go?.windows?.length || data().go?.budget)
          ? `<button class="onlyDetail" data-action="mode">${data()
              .go.links.map((p) => p.name)
              .join(' · ')} ↗</button>`
          : ''
      }
    </div></div>
    </div>`
}
function reveal(open) {
  clearTimeout(leaveTimer)
  if (!compact || !sample || modal.open) return
  if (open && idleTricks.includes(query('.catStage')?.dataset.trick)) clearTricks()
  expanded = open
  panel.classList.toggle('awake', open)
  query('#others').inert = !open
  if (query('#moreLabel')) query('#moreLabel').textContent = moreLabel(open)
  panel.querySelectorAll('[aria-controls="others"]').forEach((el) => el.setAttribute('aria-expanded', String(open)))
}
function dismiss() {
  if (!compact) return
  suppressHover = hoverArea.matches(':hover')
  if (query('#others')?.contains(document.activeElement)) query('[data-action=more]')?.focus({ preventScroll: true })
  reveal(false)
}
const hoverArea = floating ? document.body : panel
// The title bar of the Windows card does not open the list, but an open list stays open while you use the bar.
const stayArea = glass ? document.body : hoverArea
hoverArea.addEventListener('pointerenter', (e) => {
  clearTimeout(leaveTimer)
  if (e.pointerType === 'mouse' && !suppressHover) reveal(true)
})
function leave() {
  clearTimeout(leaveTimer)
  leaveTimer = setTimeout(() => {
    if (!stayArea.matches(':hover') && !panel.querySelector(':focus-visible')) reveal(false)
  }, 240)
}
stayArea.addEventListener('pointerleave', (e) => {
  suppressHover = false
  if (e.pointerType === 'mouse') leave()
})
// The card gets smaller when a dialog closes, so the pointer can be outside it then.
if (glass) modal.addEventListener('close', leave)
panel.addEventListener('focusout', () => {
  requestAnimationFrame(() => {
    if (expanded && !panel.contains(document.activeElement) && !panel.matches(':hover')) reveal(false)
  })
})
document.addEventListener('pointerdown', (e) => {
  if (expanded && !panel.contains(e.target) && !e.target.closest('.titleBar')) dismiss()
})
function feature(id) {
  preferred = id
  save('featuredPlan', id)
  dismiss()
  render()
}
function render() {
  const focused = document.activeElement
  const focusKey = focused?.closest('main')
    ? ['action', 'tab', 'filter', 'session', 'plan'].find((k) => focused.dataset[k])
    : null
  // Long lists keep their place when new data arrives.
  const lists = ['.scroll', `#view[data-view="${tab}"]`, '#others > div']
  const places = lists.map((list) => query(list)?.scrollTop)
  const awake = compact ? expanded : panel.matches('.full.awake')
  panel.className = (compact ? 'compact' : 'full') + (awake ? ' awake' : '')
  const mode = demo ? 'demo data' : 'my data'
  const controls = [
    command('tabs', '←/→', 'tabs', 'Switch tabs'),
    command('refresh', 'r', busy ? 'loading' : 'refresh', 'Last checked ' + age(updated)),
    command('compact', 'c', 'pet'),
    !floating && command('float', 'f', 'float', 'Float above other apps'),
    command('settings', 's', 'settings'),
  ].filter(Boolean)
  // Retain the animated sprite and its timeline when usage data changes.
  if (compact) {
    const box = query('.petBox')
    if (box) {
      box.outerHTML = petBox()
      query('.perch').setAttribute('aria-expanded', String(expanded))
    } else panel.innerHTML = catStage() + petBox()
  } else {
    const page = `<header>
      <h1><span aria-hidden="true">&gt;_</span> Session status</h1>
      <button class="mode" data-action="mode" title="Manage connections">[${mode}]</button>
    </header>
    <nav aria-label="Usage">
      ${tabs.map((t, j) => `<button class="tab ${j === tab ? 'active' : ''}" data-tab="${j}" aria-pressed="${j === tab}">${t}</button>`).join('')}
    </nav>
    <div id="view" data-view="${tab}">${tab === 0 ? overviewPage() : tab === 1 ? sessions() : connections()}</div>
    <footer>${controls.join('<span aria-hidden="true">·</span>')}</footer>`
    const box = query('#page')
    if (box) box.innerHTML = page
    else panel.innerHTML = `<div id="page">${page}</div>` + miniStage()
  }
  nameCat(query('.perch'))
  fillMeters()
  lists.forEach((list, i) => {
    if (places[i] && query(list)) query(list).scrollTop = places[i]
  })
  if (focusKey) query(`[data-${focusKey}="${focused.dataset[focusKey]}"]`)?.focus({ preventScroll: true })
}
function dialog(title, body) {
  modal.innerHTML = `<div class="spread top"><h2>${title}</h2>${command('close', 'esc', 'close')}</div>${body}`
  if (modal.open) return
  // A modal dialog covers the complete clear window and locks its title bar, so the card holds its own dialog.
  if (glass) modal.show()
  else modal.showModal()
}
function settings() {
  dialog(
    'Widget settings',
    `
    <label class="spread">Show first in pet view<select id="featured"><option value="">Automatic</option>${activeIds()
      .map((id) => `<option value="${id}" ${preferred === id ? 'selected' : ''}>${nameOf(id)}</option>`)
      .join('')}</select></label>
    <label class="spread">Cat name<input id="catName" type="text" maxlength="64" placeholder="Name your cat" value="${escapeHtml(cleanCatName(prefs.catName))}"></label>
    <label class="spread"><span>Cat talks<small>Small speech bubbles about your plans.</small></span><input id="catTalks" type="checkbox" ${prefs.quiet ? '' : 'checked'}></label>
    <label class="spread">Check for updates<select id="interval">${[1, 5, 15, 0].map((n) => `<option value="${n}" ${prefs.interval === n ? 'selected' : ''}>${n ? 'Every ' + n + ' min' : 'Manually'}</option>`).join('')}</select></label>
    <label class="spread"><span>Show reset times<small>Use local dates and times instead of countdowns.</small></span><input id="clock" type="checkbox" ${prefs.clock ? 'checked' : ''}></label>
    <label class="spread"><span>Demo data<small>Keep sample readings separate from your plans.</small></span><input id="demo" type="checkbox" ${demo ? 'checked' : ''}></label>
    <div class="spread"><span>iPhone & Android</span><button class="basic" data-action="devices">Connect a phone</button></div>
    <button class="basic primary" data-action="apply">Save settings</button>`,
  )
}
window.addEventListener('show-phone', devices)
function phoneSetup() {
  const reason = {
    missing:
      'Open Scriptable on your iPhone once. Make sure both devices use the same iCloud Drive, then retry after the Scriptable folder appears in Finder.',
    access: 'Allow LimitDeck to access iCloud Drive on your Mac, then retry.',
    conflict: 'Another file already uses this widget name in Scriptable. It was left untouched.',
  }[phone.problem]
  const done = phone.enabled && !reason
  dialog(
    'iPhone widget',
    done
      ? `
    <p><strong>Installed in iCloud Drive.</strong> Give it a moment to sync to Scriptable on your phone.</p>
    <p>Hold the Home Screen → Edit → Add Widget → Scriptable. Add a widget, then hold it and choose Edit Widget → Script → <strong>LimitDeck</strong>.</p>
    <p>Each size shows all plans. Tap the widget for a large view. Keep the Mac app open for fresh readings. iOS decides when to refresh.</p>
    <button data-action="phone-install" class="basic">Update the widget</button>
    <button data-action="phone-stop" class="basic">Stop sync</button>`
      : `
    <div class="store"><a href="https://apps.apple.com/app/id1405459188" target="_blank" rel="noreferrer"><img src="scriptable.png" alt="Get Scriptable on the App Store"></a>
    <p>Scan with your iPhone to get <strong>Scriptable</strong>. Open it once using the same iCloud Drive as this Mac.</p></div>
    <p>Install adds LimitDeck to Scriptable and syncs plan names, percentages, account balances, reset times and session counts through iCloud Drive.</p>
    ${reason ? '<p role="alert">' + reason + '</p>' : ''}
    <button class="basic primary" data-action="phone-install">${reason ? 'Try again' : 'Install iPhone widget'}</button>
    ${phone.enabled ? '<button data-action="phone-stop" class="basic">Stop sync</button>' : ''}`,
  )
}
async function changePhone(enable, button) {
  button.disabled = true
  button.textContent = enable ? 'Installing…' : 'Stopping…'
  try {
    const response = await fetch('/iphone', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enable }),
    })
    if (!response.ok) throw Error()
    phone = await response.json()
    if (!modal.open) return
    if (enable || phone.problem) phoneSetup()
    else
      dialog(
        'Sync stopped',
        '<p>No more readings will be sent. The widget and last snapshot remain in your Scriptable folder until you remove them.</p>',
      )
  } catch {
    button.disabled = false
    button.textContent = 'Retry'
    toast('Could not reach the Mac app')
  }
}
let phoneTimer
function wifiDialog(qr = '', error = '') {
  clearInterval(phoneTimer)
  const { enabled, addresses, address, port, problem } = pairing
  dialog(
    'Connect your phone',
    `
    ${
      qr
        ? `<div class="pairing"><img class="pairCode" alt="Private pairing QR" src="${qr}">
      <ol>
        <li>Connect the phone to the same Wi-Fi as this computer.</li>
        <li>Open the phone’s camera and point it at the code.</li>
        <li>Tap the link. If the phone says the page is not secure, choose to continue.</li>
      </ol></div>
      <p id="phoneStatus" role="status" class="waiting">Waiting for your phone…</p>
      <details class="cliSetup" id="phoneHelp"><summary>The page does not open</summary>
        <ul>
          <li>Turn off mobile data and any VPN on the phone, then scan again.</li>
          <li>Do not use a guest Wi-Fi. It keeps devices apart.</li>
          <li>Type <code>http://${address}:${port}</code> in the phone’s browser. If nothing opens, a firewall or the router blocks the connection. On Windows, open <strong>Allow an app through Windows Firewall</strong> and allow <strong>Node.js</strong> or <strong>LimitDeck</strong> for your network.</li>
        </ul></details>
      <p><small>Keep this code private. Anyone with it on this Wi-Fi can read your usage summary.</small></p>`
        : `<p>See your plans on an iPhone or an Android phone. The phone needs no app and no account.</p>
      ${addresses.length > 1 ? `<label class="spread">Network<select id="wifiAddress">${addresses.map((ip) => `<option ${ip === address ? 'selected' : ''}>${ip}</option>`).join('')}</select></label>` : ''}
      ${addresses.length ? '' : '<p>This computer has no Wi-Fi or home network now. Connect it, then check again.</p>'}
      ${error || problem ? `<p role="alert">${error || problem}</p>` : ''}
      ${addresses.length ? '<button class="basic primary" data-action="wifi-start">Show the QR code</button>' : '<button class="basic" data-action="wifi-retry">Check again</button>'}`
    }
    ${enabled || problem ? '<button class="basic" data-action="wifi-stop">Stop sharing with phones</button>' : ''}
    ${phone && !qr ? '<div class="row"><button class="basic" data-action="icloud">iPhone widget through iCloud</button></div>' : ''}`,
  )
  if (qr) watchPhone()
}
// Tell the user when the phone arrives. Without this, a blocked network looks the same as a slow one.
function watchPhone() {
  const since = Date.now()
  const line = query('#phoneStatus')
  const check = async () => {
    if (!modal.open || !line.isConnected) return clearInterval(phoneTimer)
    const state = await fetch('/pair', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
    if (!line.isConnected) return
    const { device } = state ?? {}
    // A phone that is already open asks for new readings each minute.
    const here = device && device.at > since - 90000
    if (here) pairing = state
    line.classList.toggle('waiting', !(here && device.synced))
    if (here && device.synced) line.textContent = `✓ ${device.name} connected. Follow the steps on the phone to keep it on the Home Screen.`
    else if (here) line.textContent = `${device.name} opened the page. Getting your readings…`
    else if (Date.now() - since > 25000) {
      line.textContent = 'No phone has reached this computer yet.'
      if (!line.dataset.helped) query('#phoneHelp').open = true
      line.dataset.helped = 'yes'
    }
  }
  phoneTimer = setInterval(check, 1500)
  check()
}
async function changeWifi(enable, button) {
  button.disabled = true
  const address = query('#wifiAddress')?.value ?? pairing.addresses[0]
  try {
    const response = await fetch('/pair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enable, address }),
    })
    if (!response.ok) throw Error()
    const { qr, ...state } = await response.json()
    pairing = state
    if (button.isConnected && modal.open) wifiDialog(qr)
  } catch {
    if (button.isConnected && modal.open) wifiDialog('', 'Sharing could not start. Another program may use port 4732. Close other LimitDeck copies, then try again.')
  }
}
function devices() {
  if (pairing) {
    wifiDialog()
    // Sharing is already on, so show the code at once.
    const show = query('[data-action=wifi-start]')
    if (pairing.enabled && pairing.addresses.length === 1 && show) changeWifi(true, show)
    return
  }
  if (phone) return phoneSetup()
  dialog(
    'Use on your devices',
    `<h3>Mac & Windows</h3><p>Run <code>npm ci &amp;&amp; npm start</code> in the downloaded folder with Node.js 22.13 or newer. Use Chrome or Edge and select <strong>f float</strong> for an always-on-top widget. Hover over the cat to see all plans. Select another plan to show it first.</p>
   <h3>iPhone and Android</h3><p>Open LimitDeck on your computer, choose <strong>Phone</strong> and scan the QR code with the phone’s camera. Then add the page to the Home Screen.</p>
   <p>Keep the host awake for updates. Demo readings stay in this browser.</p>
   ${preview ? '<a class="basic primary" href="LimitDeck.zip" download>Download LimitDeck</a>' : ''}`,
  )
}
function claudeAction(item) {
  if (item?.setup === 'custom')
    return '<p>Your custom Claude status line is unchanged. See README.md to integrate it.</p>'
  if (item?.setup === 'available') return '<button class="basic primary" data-action="install">Enable usage</button>'
  if (item?.setup === 'enabled') return '<button class="basic" data-action="remove">Remove status line</button>'
  return '<p>Check Claude settings on the host.</p>'
}
// One click for everything that can be connected from here; the rest is found on the next scan.
async function connectAll(btn) {
  btn.disabled = true
  setDemo(false)
  if (personal.claude?.setup === 'available' && personal.claude.plan && !personal.claude.windows)
    await fetch('/claude-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operation: 'install' }),
    }).catch(() => null)
  await refresh(false, true)
  const found = activeIds().map((id) => providers[id].name)
  toast(found.length ? 'Connected: ' + found.join(', ') : 'No signed-in AI tools found')
  // One tool is ready for its browser sign-in: offer it right away.
  const next = ids.find((id) => personal[id]?.signIn && personal[id].reason === 'signed-out')
  if (next && !modal.open) detail(next)
}
async function changeClaude(operation, btn) {
  btn.disabled = true
  try {
    const response = await fetch('/claude-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operation }),
    })
    if (!response.ok) throw Error()
    modal.close()
    setDemo(false)
    await refresh(false, true)
    dialog(
      operation === 'install' ? 'Usage enabled' : 'Status line removed',
      operation === 'install'
        ? '<p>Restart Claude Code and send a message. Your limits will appear here automatically.</p>'
        : '<p>Restart Claude Code to apply the change. The stored snapshot was cleared.</p>',
    )
  } catch {
    dialog(
      'Couldn’t change the status line',
      '<p>Check your Claude Code settings. An existing custom status line must be integrated separately.</p>',
    )
  }
}
const resumed = new Set()
const pageTitle = (id) =>
  id === 'codex' ? 'Codex → Settings → Usage' : id === 'go' ? 'Go subscription' : 'Settings → Usage'
function decode(id, csv) {
  if (!ids.includes(id) || typeof csv !== 'string' || !/^[-0-9,]{1,60}$/.test(csv)) return null
  const values = csv.split(',').map(Number)
  if (values.length !== 7 || !values.every(Number.isInteger)) return null
  const windows = values.slice(1, id === 'go' ? 4 : 3).map((left, i) => {
    if (left < 0 || left > 100) return null
    const min = values[i + 4]
    return { left, reset: min > 0 && min <= 44640 ? Date.now() + min * 60000 : null }
  })
  return windows.some(Boolean) ? { windows, tier: values[0] } : null
}
function pageActions(id, item) {
  if (remote || preview) return ''
  const title = providers[id].name
  const live = item?.windows?.length && !['Usage page', 'Pasted', 'Manual'].includes(item.source)
  if (live) return '<p>Connected. No more steps are necessary.</p>' + (item.pasted ? '<button class="basic" data-forget="go">Remove key</button>' : '')
  const own = item?.source === 'Usage page'
  const browser = item?.signIn && !item.connected
  const open = (primary) =>
    `<a class="basic ${primary ? 'primary' : ''}" href="${providers[id].link}" target="_blank" rel="noreferrer">Open ${title} in your browser ${icon('arrow-up-right')}</a>`
  const copy = `<ol><li>Open <strong>${pageTitle(id)}</strong> in your normal browser.</li><li>Select everything on that page and copy it.</li><li>Paste it into LimitDeck.</li></ol>
    ${open(!browser && id !== 'go' && !own)}<div class="row"><button class="basic" data-paste="${id}">Paste usage text</button></div>`
  const embedded = bridge
    ? `<p>LimitDeck can read the page by itself in its own small browser window. You must sign in there again, and Google sign-in can be blocked.</p>
    <div class="row"><button class="basic" data-connect="${id}">${own ? 'Reopen' : 'Use'} the LimitDeck window</button></div>`
    : ''
  const first = own
    ? '<p>Connected through the LimitDeck window.</p>'
    : browser
      ? `<p>Your normal browser opens. Approve the sign-in there, then come back. LimitDeck connects by itself.</p>
    <button class="basic primary" data-signin="${id}">${signingIn === id ? 'Open the sign-in page again' : 'Sign in with browser'}</button>`
      : id === 'go'
        ? `<ol><li>Open OpenCode in your normal browser and copy an API key.</li><li>Paste the key here. LimitDeck then updates by itself.</li></ol>
    <div class="row">${open(false)}</div>${keyForm('go', item)}`
        : copy
  return `${first}
    ${['Usage page', 'Pasted'].includes(item?.source) ? `<button class="basic" data-clear="${id}">${own ? 'Stop page sync' : 'Remove pasted reading'}</button>` : ''}
    ${first === copy && !embedded ? '' : `<details class="cliSetup"><summary>Other ways to connect</summary>${first === copy ? '' : copy}${embedded}</details>`}`
}
async function signIn(id, btn) {
  btn.disabled = true
  const r = await fetch('/sign-in', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: id }),
  }).catch(() => null)
  modal.close()
  if (!r?.ok) return toast('Could not start the sign-in. Try another way to connect.')
  setDemo(false)
  signingIn = id
  render()
  toast('Approve the sign-in in your browser')
  await refresh()
}
async function pasteUsage(id) {
  try {
    await loadUsageReader()
  } catch {
    usageReaderReady = null
    toast('Unable to load the reader')
    return
  }
  dialog(
    'Import ' + providers[id].name,
    `
    <p>Copy the usage section from <strong>${pageTitle(id)}</strong>. Include the labels and percentages. Leave out personal information.</p>
    <p><a target="_blank" rel="noreferrer" href="${providers[id].link}">Open provider dashboard ↗</a></p>
    <textarea id="usageText" aria-label="Usage text" placeholder="${id === 'go' ? '5-hour limit 35% used' : 'Current session 35% used'}"></textarea>
    <p id="importPreview" role="status">Only the parsed readings are saved. This is a one-time import.</p>
    <button class="basic primary" disabled id="importBtn">Save reading</button>`,
  )
  const field = query('#usageText'),
    btn = query('#importBtn')
  field.oninput = () => {
    const result = decode(id, readUsageText(id, field.value))
    btn.disabled = !result
    query('#importPreview').textContent = result
      ? result.windows
          .map((w, i) => (w ? labels[i] + ' · ' + w.left + '% left' : ''))
          .filter(Boolean)
          .join('   /   ')
      : 'No percentage found. Include the English limit labels and usage percentages.'
    btn.onclick = () => {
      if (result) manual(id, result.windows, null, 'Pasted', result.tier)
    }
  }
  field.focus()
}
window.addEventListener('usage-reading', async (e) => {
  if (!bridge || preview || remote) return
  const id = e.detail?.id
  const result = decode(id, e.detail?.csv)
  if (!result) return
  const first = personal[id]?.source !== 'Usage page'
  resumed.add(id)
  await manual(id, result.windows, null, 'Usage page', result.tier, !first)
})
function detail(id) {
  const p = providers[id],
    item = personal[id]
  dialog(
    item?.plan ? nameOf(id, personal) : bridge ? p.name : p.label,
    `${core(id) ? pageActions(id, item) : id === 'deepseek' && !remote && !preview ? keyForm('deepseek', item) : ''}
    ${!remote && !preview ? `<details class="cliSetup" ${id === 'claude' && item?.connected && !item?.windows ? 'open' : ''}><summary>${core(id) ? 'Command-line setup' : 'How to connect'}</summary><p>${p.help}</p>${id === 'claude' ? claudeAction(item) : ''}</details>` : `<p>${p.help}</p>`}
    ${id === 'go' ? linked(personal) : ''}
    ${item?.budget ? '<p>Budget shows the lowest remaining percentage across all-service monthly Console spend limits. It can be shared by a workspace.</p>' : ''}
    ${core(id) && !remote && !preview && !(item?.windows?.length && item.source !== 'Usage page') ? '' : `<div class="row"><a href="${p.link}" class="basic" target="_blank" rel="noreferrer">Provider dashboard ${icon('arrow-up-right')}</a></div>`}
    <div class="spread"><span>${item?.reason ? reasonText(item, id) : status(item)}</span>${!remote && core(id) ? `<button class="basic" data-edit="${id}">Enter manually</button>` : ''}</div>
    ${item?.error ? `<p>${item.error}</p>` : ''}
    ${
      meters(item || {})
        .map(
          ({ win: w, label, text }) =>
            `<div class="spread"><span>${label} · ${reading(level(w), text)}</span><small>${w?.reset ? date(w.reset) : 'No reset time'}</small></div>`,
        )
        .join('') || ''
    }
    ${item?.source === 'Manual' && !remote ? `<button class="basic" data-clear="${id}">Remove manual readings</button>` : ''}
    ${demo ? '<p>The overview currently shows sample data.</p>' : ''}
    ${preview ? '<button class="basic primary" data-action="devices">Set up automatic updates</button>' : ''}`,
  )
}
function keyForm(id, item) {
  const saved = id === 'go' ? item?.pasted : item?.connected || item?.reason === 'signed-out'
  return `<form id="apiKey" data-id="${id}"><label class="spread">API key<input name="key" type="password" autocomplete="off" spellcheck="false" placeholder="${saved ? 'Saved · paste to replace' : 'sk-…'}"></label>
    <p id="keyMessage" role="alert"></p><div class="row"><button class="basic primary">Save key</button>${saved ? `<button class="basic" type="button" data-forget="${id}">Remove key</button>` : ''}</div></form>`
}
async function saveKey(id, key) {
  const r = await fetch('/keys', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: id, key }),
  }).catch(() => null)
  if (!r?.ok) {
    if (query('#keyMessage')) query('#keyMessage').textContent = 'The key could not be saved. Check it and try again.'
    return
  }
  setDemo(false)
  await refresh()
  detail(id)
}
const localTime = (t) => (t ? new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '')
function edit(id) {
  const item = personal[id]
  dialog(
    providers[id].name + ' · Manual entry',
    `<form id="manual" data-id="${id}">
    <p>Enter the percentage remaining for each limit. Reset times are optional and use your device’s time zone. Manual readings override automatic updates until removed.</p>
    <div class="field"><small>Limit</small><small>% left</small><small>Resets at</small></div>
    ${labels
      .slice(0, id === 'go' ? 3 : 2)
      .map((label, j) => {
        const w = item?.windows?.[j]
        return `<label class="field"><small>${label}</small><input type="number" aria-label="${label} remaining" min="0" max="100" name="left" value="${level(w) ?? ''}" placeholder="—"><input name="reset" type="datetime-local" aria-label="${label} reset" value="${level(w) != null ? localTime(w.reset) : ''}"></label>`
      })
      .join('')}
    <label class="spread" style="margin-top:16px">Sessions today<input type="number" min="0" max="9999" name="count" style="width:120px" placeholder="Automatic" value="${manualCount(item) ?? ''}"></label>
    <p id="message" role="alert"></p><button class="basic primary">Save readings</button></form>`,
  )
}
modal.onsubmit = async (e) => {
  e.preventDefault()
  if (e.target.id === 'apiKey') {
    const key = new FormData(e.target).get('key').trim()
    if (key) saveKey(e.target.dataset.id, key)
    else query('#keyMessage').textContent = 'Paste a key first.'
    return
  }
  const f = new FormData(e.target)
  const windows = f
    .getAll('left')
    .map((s, i) => (s === '' ? null : { left: Number(s), reset: Date.parse(f.getAll('reset')[i]) || null }))
  if (!windows.some(Boolean) || windows.some((w) => w?.reset && w.reset <= Date.now())) {
    query('#message').textContent = 'Enter at least one percentage and use future reset times.'
    return
  }
  await manual(e.target.dataset.id, windows, f.get('count') === '' ? null : Number(f.get('count')))
}
async function manual(id, windows, count = null, source = 'Manual', tier = 0, quiet = false) {
  try {
    if (preview) {
      if (windows) personal[id] = { windows, count, source: 'Manual', updated: Date.now() }
      else delete personal[id]
      save('personal', personal)
    } else {
      const r = await fetch('/manual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, windows, count, source, tier }),
      })
      if (!r.ok) throw Error()
    }
    if (bridge && source !== 'Usage page' && personal[id]?.source === 'Usage page') {
      bridge.postMessage({ action: 'stop', provider: id })
      resumed.delete(id)
    }
    if (!quiet) {
      modal.close()
      setDemo(false)
      tab = 0
    }
    await refresh()
    if (!quiet)
      toast(windows ? (source === 'Usage page' ? providers[id].name + ' synced' : 'Readings saved') : 'Reading removed')
  } catch {
    dialog('Couldn’t save', '<p>Check the connection to your local server.</p>')
  }
}
function setDemo(enabled) {
  demo = enabled
  save('demo', demo)
}
function schedule() {
  clearInterval(timer)
  if (prefs.interval) timer = setInterval(() => refresh(), prefs.interval * 60000)
}
let lastScan = 0
window.addEventListener('focus', () => {
  // Each check starts several command-line tools, so a click on the widget must not repeat it.
  if (sample && !remote && !preview && !demo && prefs.interval && Date.now() - lastScan > 60000) refresh(false, true)
})
let running = null,
  signInTimer
function refresh(user = false, rescan = user) {
  // A second request waits for the first one, so its caller always gets new data.
  if (running) return running.then(() => refresh(user, rescan))
  running = scan(user, rescan).finally(() => (running = null))
  return running
}
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
async function scan(user, rescan) {
  busy = true
  lastScan = Date.now()
  const scan = query('[data-action=scan]')
  if (scan) {
    scan.disabled = true
    scan.textContent = 'Checking…'
  }
  const control = query('[data-action=refresh]')
  if (control) control.lastChild.textContent = ' loading'
  try {
    const pair = localStorage.getItem('pair')
    let shown = ''
    for (let first = true; first || checking.length; first = false) {
      if (!first) await pause(300)
      const r = await fetch('/usage', {
        headers: {
          ...(pair ? { Authorization: 'Bearer ' + pair } : {}),
          'X-LimitDeck-Partial': '1',
          ...(rescan && first && !remote && !preview ? { 'X-LimitDeck-Rescan': '1' } : {}),
        },
        cache: 'no-store',
        signal: AbortSignal.timeout(20000),
      })
      if (r.status === 401) {
        dialog(
          'Pair this device',
          '<p>Open the private link printed by your LimitDeck host. Check README.md for pairing instructions.</p>',
        )
        return
      }
      if (!r.ok) throw Error()
      const result = await r.json()
      checking = result.checking || []
      const signedIn = signingIn && !result.signingIn ? signingIn : null
      signingIn = result.signingIn || null
      preview = !!result.preview
      remote = !!result.remote
      phone = result.phone || null
      pairing = result.pairing || null
      personal = preview ? read('personal', {}) : result.data
      demo = read('demo', preview)
      updated = Date.now()
      if (signedIn) signInDone(signedIn)
      sample ??= examples()
      if (bridge && !remote && !preview) {
        for (const id of ids) {
          if (personal[id]?.source === 'Usage page' && !resumed.has(id)) {
            resumed.add(id)
            bridge.postMessage({ provider: id, action: 'resume' })
          }
        }
      }
      // Show each tool as soon as its check ends.
      const now = JSON.stringify([personal, checking.length > 0, signingIn])
      if (checking.length && now !== shown) render()
      shown = now
    }
    if (user) {
      toast(demo ? 'Demo data refreshed' : preview ? 'Manual readings reloaded' : 'Checked for new readings')
    }
  } catch {
    if (!sample)
      panel.innerHTML =
        '<section id="view" class="provider"><h2>Host unavailable</h2><p>Start LimitDeck and try again.</p><button class="basic" data-action="refresh">Retry</button></section>'
    else toast('Refresh failed · Showing previous readings')
  } finally {
    busy = false
    checking = []
    clearTimeout(signInTimer)
    if (signingIn) signInTimer = setTimeout(() => refresh(), 1500)
    if (sample) render()
    // Fret once when the first plan drops to 15% or less.
    if (sample) welcome()
    const low = !!sample && lowOnUsage()
    if (low && !wasLow && compact && !reduced.matches && !query('.catStage')?.dataset.trick) react('worry')
    wasLow = low
  }
}
function signInDone(id) {
  const item = personal[id]
  if (!item?.connected) return toast(providers[id].name + ' sign-in did not finish. Try again.')
  if (item.windows && resumed.delete(id)) bridge?.postMessage({ action: 'stop', provider: id })
  toast(providers[id].name + ' connected')
}
async function float() {
  if (!window.documentPictureInPicture)
    return dialog(
      'Floating window',
      '<p>Open LimitDeck directly in desktop Chrome or Edge to float it above other apps. On a phone, use the Home Screen page.</p><button class="basic primary" data-action="devices">Device setup</button>',
    )
  try {
    const win = await window.documentPictureInPicture.requestWindow({ width: 430, height: 253 })
    const iframe = win.document.createElement('iframe')
    iframe.src = '/?floating'
    iframe.style = 'width:100%;height:100%;border:none;display:block'
    win.document.body.style = 'margin:0;height:100dvh;background:#000'
    win.document.body.append(iframe)
  } catch {
    dialog(
      'Floating window unavailable',
      '<p>Open the dashboard in a standalone Chrome or Edge tab, then try again.</p>',
    )
  }
}
document.addEventListener('click', (e) => {
  if (e.target === modal) {
    const b = modal.getBoundingClientRect()
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) modal.close()
  }
  if (glass && modal.open && e.target === document.body) modal.close()
  const btn = e.target.closest('button')
  if (!btn) return
  const d = btn.dataset
  if (d.tab) {
    tab = Number(d.tab)
    filter = 'all'
    render()
  }
  if (d.session) {
    tab = 1
    filter = d.session
    render()
  }
  if (d.filter) {
    filter = d.filter
    render()
  }
  if (d.plan && !d.action) feature(d.plan)
  if (d.paste) pasteUsage(d.paste)
  if (d.connect && bridge) {
    modal.close()
    bridge.postMessage({ provider: d.connect, action: 'connect' })
  }
  if (d.signin) signIn(d.signin, btn)
  if (d.detail) detail(d.detail)
  if (d.forget) saveKey(d.forget, null)
  if (d.edit) edit(d.edit)
  if (d.clear) manual(d.clear, null)
  switch (d.action) {
    case 'install':
    case 'remove':
      changeClaude(d.action, btn)
      break
    case 'scan':
      setDemo(false)
      refresh(true)
      break
    case 'connect-all':
      connectAll(btn)
      break
    case 'refresh':
      say(pick(['let me look…', 'sniff sniff…']), 1400)
      refresh(true)
      break
    case 'settings':
      settings()
      break
    case 'wifi-start':
    case 'wifi-stop':
      changeWifi(d.action === 'wifi-start', btn)
      break
    case 'wifi-retry':
      refresh().then(devices)
      break
    case 'icloud':
      phoneSetup()
      break
    case 'phone-install':
    case 'phone-stop':
      changePhone(d.action === 'phone-install', btn)
      break
    case 'devices':
      devices()
      break
    case 'float':
      float()
      break
    case 'close':
      modal.close()
      break
    case 'tabs':
      changeTab(1)
      break
    case 'mode':
      tab = 2
      showView(false)
      break
    case 'toggle':
      setDemo(!demo)
      tab = 0
      render()
      break
    case 'treat':
      feed()
      break
    case 'yarn':
      playYarn()
      break
    case 'cat':
      if (expanded) dismiss()
      else reveal(true)
      addLove()
      react(['purr', 'wave', 'hop', 'sneeze', 'bow'][reactionIndex++ % 5])
      break
    case 'reveal':
    case 'more':
      if (expanded) dismiss()
      else reveal(true)
      break
    case 'compact':
      showView(!compact)
      break
    case 'apply':
      preferred = query('#featured').value
      save('featuredPlan', preferred)
      prefs.catName = cleanCatName(query('#catName').value)
      prefs.quiet = !query('#catTalks').checked
      prefs.clock = query('#clock').checked
      prefs.interval = Number(query('#interval').value)
      save('prefs', prefs)
      setDemo(query('#demo').checked)
      schedule()
      modal.close()
      render()
      break
  }
})
// Change between the pet and the full view. The Mac window takes its final size first, while the page is
// hidden, and the new view then fades in. Drawing the full page in the small window gave two visible jumps.
let switching = false,
  sizeWindow = () => {}
const heights = read('heights', {})
const resized = () =>
  new Promise((resolve) => {
    // A hidden window draws no frames, so the time limit must also end the wait for a frame.
    setTimeout(resolve, 150)
    window.addEventListener('resize', () => requestAnimationFrame(resolve), { once: true })
  })
async function showView(small) {
  if (switching) return
  const change = small !== compact
  if (glass && change)
    return glass.morph(() => {
      expanded = false
      compact = small
      suppressHover = panel.matches(':hover')
      render()
    })
  expanded = false
  compact = small
  levels.clear()
  suppressHover = panel.matches(':hover')
  if (!bridge || !change) return render()
  switching = true
  document.documentElement.classList.add('switching')
  try {
    if (sizeWindow(heights[small] ?? (small ? 248 : 720))) await resized()
    render()
    if (sizeWindow()) await resized()
  } finally {
    switching = false
    document.documentElement.classList.remove('switching')
    sizeWindow()
  }
}
function changeTab(step) {
  tab = (tab + step + tabs.length) % tabs.length
  filter = 'all'
  render()
  query('.tab.active')?.focus({ preventScroll: true })
}
document.addEventListener('keydown', (e) => {
  if (modal.open || e.metaKey || e.ctrlKey || e.altKey || e.repeat || !sample) return
  if (compact && e.key.toLowerCase() === 'y') {
    playYarn()
    return
  }
  if (compact && e.key.toLowerCase() === 't') {
    feed()
    return
  }
  if (compact && e.key === 'Escape') {
    dismiss()
    return
  }
  if (compact && e.key.toLowerCase() === 's') {
    settings()
    return
  }
  if (compact && e.key.toLowerCase() === 'r') {
    refresh(true)
    return
  }
  if (compact && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
    e.preventDefault()
    reveal(true)
    const plans = [...panel.querySelectorAll('[data-plan],.connectRow')]
    if (!plans.length) return
    const index = Math.max(0, plans.indexOf(document.activeElement))
    plans[(index + (e.key === 'ArrowDown' ? 1 : -1) + plans.length) % plans.length].focus()
    return
  }
  if (!compact && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
    e.preventDefault()
    changeTab(e.key === 'ArrowLeft' ? -1 : 1)
    return
  }
  const action = { c: 'compact', r: 'refresh', s: 'settings', f: 'float' }[e.key.toLowerCase()]
  if (action) query(`[data-action="${action}"]`)?.click()
})
window.addEventListener('storage', () => {
  preferred = read('featuredPlan', null)
  Object.assign(prefs, read('prefs', prefs))
  schedule()
  refresh()
})
setInterval(() => {
  if (!sample || modal.open) return
  if (new Date(updated).toDateString() !== new Date().toDateString()) {
    sample = examples()
    refresh()
  } else render()
}, 30000)
setInterval(() => {
  if (!sample || modal.open || panel.matches('.awake') || document.hidden || reduced.matches) return
  const stage = query('.catStage')
  if (!stage || stage.dataset.trick) return
  // The butterfly visits once per round; a low first plan makes the cat fret between naps.
  const round = lowOnUsage() ? ['worry', 'wash', 'worry', 'yawn'] : ['wash', 'yawn', 'wash', 'flutter', 'yawn', 'wash']
  react(round[idleIndex++ % round.length])
}, 17500)
reduced.addEventListener('change', () => {
  const trick = query('.catStage')?.dataset.trick
  if (reduced.matches && ['chase', 'worry', ...idleTricks].includes(trick)) clearTricks()
})
schedule()
refresh()

// AppKit sizes the floating panel to its contents while keeping the cat's perch fixed.
if (bridge && !glass) {
  let last = ''
  // Returns true when the window gets a new size. A given height is a forecast from the last time.
  sizeWindow = (forecast) => {
    if (!sample) return false
    const small = compact && !modal.open
    const height =
      forecast ??
      (modal.open
        ? 645
        : compact
          ? Math.ceil(panel.getBoundingClientRect().height) + 26
          : Math.max(480, Math.ceil(panel.getBoundingClientRect().height) + 44))
    if (!forecast && !modal.open && !expanded && heights[small] !== height) {
      heights[small] = height
      save('heights', heights)
    }
    const key = small + '-' + height
    if (last === key) return false
    last = key
    bridge.postMessage({ compact: small, height })
    return true
  }
  const follow = () => {
    if (!switching) sizeWindow()
  }
  window.addEventListener('provider-closed', () => {
    last = ''
    sizeWindow()
  })
  new ResizeObserver(follow).observe(panel)
  new MutationObserver(follow).observe(modal, { attributes: true, attributeFilter: ['open'] })
}
if (bridge) {
  document.addEventListener('click', (event) => {
    const link = event.target.closest('a')
    if (link && link.protocol === 'https:') {
      event.preventDefault()
      bridge.postMessage({ url: link.href })
    }
  })
}
