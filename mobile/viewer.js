import { gcm } from '@noble/ciphers/aes.js'
import { hexToBytes } from '@noble/ciphers/utils.js'

const status = document.querySelector('#status')
const plans = document.querySelector('main')
const pairing = /^#ld=([0-9a-f]{64})$/.exec(location.hash)
function add(parent, tag, text) {
  const node = document.createElement(tag)
  node.textContent = text
  parent.append(node)
  return node
}
function display(snapshot) {
  const date = (t) => new Date(t).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })
  const age = Date.now() - snapshot.updated
  status.textContent = (age > 600000 ? 'Last seen' : 'Synced') + ' · ' + date(snapshot.updated)
  plans.replaceChildren()
  if (!snapshot.plans.length) add(plans, 'p', 'Connect a provider on the computer.')
  for (const plan of snapshot.plans) {
    const section = add(plans, 'section', '')
    const heading = add(section, 'h2', plan.name)
    if (plan.count != null) add(heading, 'small', plan.count + (plan.count === 1 ? ' session' : ' sessions'))
    const meters = plan.windows.length ? plan.windows : [null, null, plan.budget]
    if (!meters.some(Boolean)) add(section, 'p', 'Quota unavailable')
    meters.forEach((w, i) => {
      if (!w) return
      const n = Math.round(w.left * 0.12)
      const expired = w.reset && w.reset <= Date.now()
      const value = expired
        ? 'Refresh due'
        : '[' + '█'.repeat(n) + '░'.repeat(12 - n) + '] ' + w.left + '% left'
      add(section, 'p', ['5h ', '7d ', 'Mo '][i] + value)
      if (w.reset && !expired) add(section, 'small', 'Resets ' + date(w.reset))
    })
    if (plan.cached || plan.manual || plan.updated)
      add(
        section,
        'small',
        (plan.manual ? 'Manual' : plan.cached ? 'Cached' : 'Reading') +
          (plan.updated ? ' · ' + date(plan.updated) : ''),
      )
  }
}
async function refresh() {
  if (!pairing) {
    status.textContent = 'Scan the QR in LimitDeck → Devices.'
    return
  }
  try {
    const response = await fetch('/snapshot', {
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(7000),
    })
    if (!response.ok) throw Error()
    const body = new Uint8Array(await response.arrayBuffer())
    const plain = gcm(hexToBytes(pairing[1]), body.slice(0, 12)).decrypt(body.slice(12))
    display(JSON.parse(new TextDecoder().decode(plain)))
  } catch {
    status.textContent = 'Offline · Check Wi-Fi or rescan the desktop QR. Any readings below are cached.'
  }
}
if (pairing)
  document.querySelector('#pair').href =
    'scriptable:///run/LimitDeck%20WiFi?pair=' + encodeURIComponent(location.href)
document.querySelector('#refresh').onclick = refresh
setInterval(refresh, 60000)
refresh()
