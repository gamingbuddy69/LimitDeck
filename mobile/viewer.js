import { gcm } from '@noble/ciphers/aes.js'
import { hexToBytes } from '@noble/ciphers/utils.js'

const status = document.querySelector('#status')
const plans = document.querySelector('main')
// The link holds the key. Keep it so the Home Screen icon still works if the phone drops the end of the link.
const stored = {
  get: () => {
    try {
      return localStorage.getItem('ld') || ''
    } catch {
      return ''
    }
  },
  set: (value) => {
    try {
      value ? localStorage.setItem('ld', value) : localStorage.removeItem('ld')
    } catch {}
  },
}
const pairing = /^#ld=([0-9a-f]{64})$/.exec(location.hash) || /^#ld=([0-9a-f]{64})$/.exec(stored.get())
const link = pairing && location.origin + '/' + pairing[0]
if (pairing && !location.hash) history.replaceState(null, '', link)

const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
const android = /Android/.test(navigator.userAgent)
const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches
for (const node of document.querySelectorAll('.iphone')) node.hidden = !iphone
for (const node of document.querySelectorAll('.android')) node.hidden = !android
document.querySelector('#keep').hidden = !pairing || installed || !(iphone || android)
document.querySelector('#widget').hidden = !pairing || !iphone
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
    status.textContent = 'Open LimitDeck on the computer, choose Phone and scan the QR code.'
    return
  }
  const seen = plans.children.length ? ' The readings below are old.' : ''
  let body
  try {
    const response = await fetch('/snapshot', {
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(7000),
    })
    if (response.status === 503) {
      status.textContent = 'The computer is still checking your plans…'
      setTimeout(refresh, 2500)
      return
    }
    if (!response.ok) throw Error()
    body = new Uint8Array(await response.arrayBuffer())
  } catch {
    status.textContent =
      'Cannot reach the computer. Check that it is awake, LimitDeck is open and both use the same Wi-Fi.' + seen
    return
  }
  try {
    const plain = gcm(hexToBytes(pairing[1]), body.slice(0, 12)).decrypt(body.slice(12))
    display(JSON.parse(new TextDecoder().decode(plain)))
    stored.set(pairing[0])
  } catch {
    stored.set('')
    status.textContent = 'This link is out of date. Choose Phone in LimitDeck on the computer and scan the new code.' + seen
  }
}
if (pairing)
  document.querySelector('#pair').href =
    'scriptable:///run/LimitDeck%20WiFi?pair=' + encodeURIComponent(link)
document.querySelector('#refresh').onclick = refresh
setInterval(refresh, 60000)
// Phones stop timers in the background, so check again when the page comes back.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refresh()
})
refresh()
