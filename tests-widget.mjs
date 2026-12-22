import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { snapshot } from './phone.mjs'
import { seal } from './pairing.mjs'
import { lines, date } from './mobile/plan.js'

// A small model of Scriptable: only what its documentation lists, so a wrong name fails here and not on the phone.
const fixed = Object.preventExtensions
class Stack {
  items = []
  size = { width: 0, height: 0 }
  spacing = 0
  padding = [0, 0, 0, 0]
  vertical = false
  align = 'top'
  add(item) {
    this.items.push(fixed(item))
    return item
  }
  addText(text) {
    if (typeof text !== 'string') throw TypeError('Text expected')
    return this.add({ text, font: null, textColor: null, lineLimit: 0, minimumScaleFactor: 1 })
  }
  addImage(image) {
    return this.add({ image, imageSize: null })
  }
  addStack() {
    return this.add(new Stack())
  }
  addSpacer(length = null) {
    this.add({ length })
  }
  setPadding(...sides) {
    this.padding = sides
  }
  layoutVertically() {
    this.vertical = true
  }
  layoutHorizontally() {
    this.vertical = false
  }
  centerAlignContent() {
    this.align = 'center'
  }
}
class ListWidget extends Stack {
  vertical = true
  backgroundColor = null
  refreshAfterDate = null
  url = null
  presented = null
  constructor() {
    super()
    fixed(this)
  }
  async presentMedium() {
    this.presented = 'medium'
  }
  async presentLarge() {
    this.presented = 'large'
  }
}
// The link that opens the script of the widget in Scriptable.
const running = 'scriptable:///run/LimitDeck'
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
async function run(script, { family, screen = [393, 852], parameter = null, inApp = false, more = {} }) {
  let shown
  const world = {
    config: { widgetFamily: inApp ? null : family, runsInApp: inApp, runsInWidget: !inApp },
    args: { widgetParameter: parameter, queryParameters: {} },
    ListWidget,
    Color: class {
      constructor(hex, alpha = 1) {
        if (!/^#[0-9a-f]{6}$/i.test(hex)) throw TypeError('Color expected')
        Object.assign(this, { hex, alpha })
      }
    },
    Rect: class {
      constructor(x, y, width, height) {
        Object.assign(this, { x, y, width, height })
      }
    },
    DrawContext: class {
      rects = []
      size = null
      opaque = true
      respectScreenScale = false
      color = null
      constructor() {
        fixed(this)
      }
      setFillColor(color) {
        this.color = color
      }
      fillRect(rect) {
        this.rects.push({ ...rect, color: this.color })
      }
      getImage() {
        return { size: this.size, rects: this.rects }
      }
    },
    Size: class {
      constructor(width, height) {
        Object.assign(this, { width, height })
      }
    },
    Font: {
      boldMonospacedSystemFont: (size) => ({ size, bold: true }),
      regularMonospacedSystemFont: (size) => ({ size, bold: false }),
    },
    Device: { screenSize: () => ({ width: screen[0], height: screen[1] }), isPad: () => false },
    Script: { setWidget: (widget) => (shown = widget), complete() {} },
    URLScheme: { forRunningScript: () => running },
    ...more,
  }
  await new AsyncFunction(...Object.keys(world), `'use strict'\n${script}`)(...Object.values(world))
  return shown
}
const icloud = (record) => ({
  FileManager: {
    iCloud: () => ({
      documentsDirectory: () => '',
      joinPath: (a, b) => a + '/' + b,
      downloadFileFromiCloud: async () => {},
      readString: () => JSON.stringify(record),
    }),
  },
})
// The text of each line, and the pictures.
const isText = (item) => 'text' in item
const texts = (item) =>
  isText(item)
    ? [item.text]
    : !item.items
      ? []
      : !item.vertical && item.items.some(isText)
        ? [
            item.items
              .filter(isText)
              .map((part) => part.text)
              .join(''),
          ]
        : item.items.flatMap(texts)
const bars = (item) => (item.image ? [item] : (item.items || []).flatMap(bars))

// Size of an element in points. One letter of the iOS monospaced font is 0.62 of the font size wide.
// A flexible spacer keeps at least 8 points.
function measure(item) {
  if ('text' in item) return { width: item.text.length * item.font.size * 0.62, height: item.font.size * 1.2 }
  if (item.image) return item.imageSize ?? item.image.size
  if (!item.items) return { width: item.length ?? 8, height: item.length ?? 8 }
  const [top, left, bottom, right] = item.padding
  const sizes = item.items.map((child) => {
    const size = measure(child)
    if ('length' in child) size[item.vertical ? 'width' : 'height'] = 0
    return size
  })
  const sum = (side) => sizes.reduce((n, size) => n + size[side], 0) + item.spacing * Math.max(0, sizes.length - 1)
  const most = (side) => Math.max(0, ...sizes.map((size) => size[side]))
  return {
    width: (item.vertical ? most('width') : sum('width')) + left + right,
    height: (item.vertical ? sum('height') : most('height')) + top + bottom,
  }
}
// Lines that need more room than their column has.
function tight(item, room) {
  if (!item.items) return []
  const inner = (item.size.width > 0 ? item.size.width : room) - item.padding[1] - item.padding[3]
  const parts = item.vertical ? item.items : [item]
  return [
    ...parts.filter((part) => measure(part).width > inner + 0.01).map((part) => texts(part).join(' ') || 'picture'),
    ...item.items.flatMap((part) => tight(part, inner)),
  ]
}

const hour = 3600000
const now = Date.now()
const reading = (left, hours) => ({ left, reset: hours ? now + hours * hour : null })
const data = {
  codex: {
    connected: true,
    plan: 'Business',
    updated: now,
    sessions: [1, 2, 3],
    windows: [reading(92, 2), reading(61, 90)],
  },
  claude: {
    connected: true,
    plan: 'Max 20×',
    updated: now,
    sessions: [1],
    windows: [reading(100, 4), reading(28, 50)],
  },
  go: { connected: true, plan: 'Go', updated: now, windows: [reading(88, 1), reading(90, 100), reading(75, 400)] },
  gemini: {
    connected: true,
    plan: 'Gemini Code Assist for individuals',
    updated: now,
    windows: [reading(80, 9), reading(100, 9)],
    labels: ['Pro', 'Flash'],
  },
  copilot: { connected: true, plan: 'Pro+', updated: now, windows: [reading(41, 300)], labels: ['Premium'] },
  cursor: { connected: true, plan: 'Pro', updated: now, windows: [reading(7, 500)], labels: ['Monthly'] },
  deepseek: {
    connected: true,
    plan: 'API',
    updated: now,
    windows: [],
    labels: [],
    balance: { amount: 12.4, currency: 'USD' },
  },
}
const names = ['ChatGPT', 'Claude', 'OpenCode', 'Gemini', 'Copilot', 'Cursor', 'DeepSeek']
const some = (count) => Object.fromEntries(Object.entries(data).slice(0, count))
const first = (count) => snapshot(some(count))

// Widget sizes from Apple's Human Interface Guidelines: screen, then small, medium and large.
const screens = [
  [320, 568, [141, 141], [292, 141], [292, 311]],
  [375, 667, [148, 148], [321, 148], [321, 324]],
  [360, 780, [155, 155], [329, 155], [329, 345]],
  [375, 812, [155, 155], [329, 155], [329, 345]],
  [390, 844, [158, 158], [338, 158], [338, 354]],
  [393, 852, [158, 158], [338, 158], [338, 354]],
  [414, 736, [159, 159], [348, 157], [348, 357]],
  [414, 896, [169, 169], [360, 169], [360, 379]],
  [430, 932, [170, 170], [364, 170], [364, 382]],
]
const families = ['small', 'medium', 'large']
const template = await readFile('macOS/iPhone.js', 'utf8')

// The lowest limit of each plan, in the order of `names`.
const lowest = ['61%', '28%', '75%', '80%', '41%', ' 7%', '12.40 USD']

for (const [index, family] of families.entries()) {
  test(`the ${family} widget shows every plan and its lowest limit`, async () => {
    for (let count = 1; count <= names.length; count++) {
      const lines = texts(await run(template, { family, more: icloud(first(count)) }))
      const about = `${count} plans: ${lines.join(' | ')}`
      assert.deepEqual(
        names.filter((name) => lines.some((line) => line.startsWith(name))),
        names.slice(0, count),
        about,
      )
      for (const limit of lowest.slice(0, count))
        assert.ok(
          lines.some((line) => line.includes(limit)),
          limit + ' with ' + about,
        )
    }
  })
  test(`the text of the ${family} widget fits on every iPhone`, async () => {
    for (const screen of screens)
      for (let count = 1; count <= names.length; count++) {
        const widget = await run(template, { family, screen, more: icloud(first(count)) })
        const [width, height] = screen[2 + index]
        const about = `${count} plans on ${screen[0]}×${screen[1]}`
        const needs = measure(widget).height
        assert.ok(needs <= height, `${about} need ${needs.toFixed(1)} of ${height} points`)
        assert.deepEqual(tight(widget, width), [], about)
      }
  })
}

const shownIn = (widget) => names.filter((name) => texts(widget).some((line) => line.startsWith(name)))
test('the widget parameter selects one plan by its name or its number', async () => {
  const show = async (parameter) => shownIn(await run(template, { family: 'small', parameter, more: icloud(first(7)) }))
  assert.deepEqual(await show('claude'), ['Claude'])
  assert.deepEqual(await show(' Gem '), ['Gemini'])
  assert.deepEqual(await show('2'), ['Claude'])
  assert.deepEqual(await show('7'), ['DeepSeek'])
  // A wrong name must not hide the plans.
  assert.deepEqual(await show('mistral'), names)
  assert.deepEqual(await show('9'), names)
})
test('a tap on the iCloud widget runs it in the app, which shows every plan', async () => {
  const widget = await run(template, { family: 'small', more: icloud(first(7)) })
  assert.equal(widget.url, running)
  const list = await run(template, { inApp: true, more: icloud(first(7)) })
  assert.equal(list.presented, 'large')
  assert.deepEqual(shownIn(list), names)
})
test('the Wi-Fi widget shows every plan and a tap opens the phone page', async () => {
  const key = Buffer.alloc(32, 7)
  const link = 'http://192.168.10.4:4732/#ld=' + key.toString('hex')
  const script = JSON.parse(await readFile('dist/LimitDeck-WiFi.scriptable', 'utf8')).script
  const phone = (load) => ({
    Keychain: { contains: () => true, get: () => link, set() {} },
    Data: { fromBytes: (bytes) => ({ toRawString: () => Buffer.from(bytes).toString() }) },
    Request: class {
      load = load
    },
  })
  const answer = async () => ({ getBytes: () => Array.from(seal(key, data)) })
  for (const family of families) {
    const widget = await run(script, { family, more: phone(answer) })
    assert.deepEqual(shownIn(widget), names)
    assert.equal(widget.url, link)
  }
  // Without the computer the page cannot open, so the tap goes to the script and its pairing.
  const alone = await run(script, { family: 'small', more: phone(() => Promise.reject(Error('offline'))) })
  assert.match(texts(alone).join(' '), /Check pairing or Wi-Fi/)
  assert.equal(alone.url, running)
})

// The Tailscale widget asks the server of the computer. The test of the server in tests-discovery.mjs has the same
// answer: all fields for the right token, and none without it.
const host = 'https://computer.example.ts.net'
const token = '5e'.repeat(32)
const computer = (data) => (request) =>
  request.url === host + '/usage' && request.headers.Authorization === 'Bearer ' + token
    ? { remote: true, data, summary: snapshot(data) }
    : {}
const pairing = host + '/#pair=' + token
// A phone with its Keychain. In the dialog the user types a link, or chooses Cancel if `typed` is null.
function tailnet(answer, { saved = pairing, typed = null } = {}) {
  const keychain = new Map(saved ? [['LimitDeck.host.v1', saved]] : [])
  const phone = { keychain, dialogs: 0 }
  phone.world = {
    Keychain: {
      contains: (name) => keychain.has(name),
      get: (name) => keychain.get(name),
      set: (name, value) => void keychain.set(name, value),
    },
    Request: class {
      headers = {}
      timeoutInterval = 60
      onRedirect = null
      constructor(url) {
        this.url = url
        fixed(this)
      }
      async loadJSON() {
        return JSON.parse(JSON.stringify(await answer(this)))
      }
    },
    Alert: class {
      title = ''
      message = ''
      constructor() {
        fixed(this)
      }
      addSecureTextField() {}
      addAction() {}
      addCancelAction() {}
      async presentAlert() {
        phone.dialogs++
        return typed === null ? -1 : 0
      }
      textFieldValue() {
        return typed
      }
    },
  }
  return phone
}
// The script of LimitDeck 1.4 that is on the phones now. Do not change this file.
const older = await readFile('fixtures/LimitDeck-1.4.js', 'utf8')
const tailscale = JSON.parse(await readFile('dist/LimitDeck-Tailscale.scriptable', 'utf8')).script
for (const family of families)
  test(`the ${family} Tailscale widget shows every plan, and a tap opens the dashboard`, async () => {
    for (let count = 1; count <= names.length; count++) {
      const widget = await run(tailscale, { family, more: tailnet(computer(some(count))).world })
      const about = `${count} plans: ${texts(widget).join(' | ')}`
      assert.deepEqual(shownIn(widget), names.slice(0, count), about)
      assert.equal(widget.url, host + '/?overview')
    }
  })
test('a Tailscale widget from an older LimitDeck still reads the answer of the server', async () => {
  for (const family of families) {
    const widget = await run(older, { family, more: tailnet(computer(data)).world })
    const about = texts(widget).join(' | ')
    assert.deepEqual(shownIn(widget), names.slice(0, family === 'large' ? 3 : 1), about)
    for (const limit of ['92%', '61%']) assert.ok(about.includes(limit), limit + ' in ' + about)
    assert.equal(widget.url, host + '/?overview')
  }
})
test('the Tailscale widget replaces the older script on the phone', async () => {
  const { name, script } = JSON.parse(await readFile('dist/LimitDeck-Tailscale.scriptable', 'utf8'))
  // The widgets on the Home Screen find their script by its name.
  assert.equal(name, 'LimitDeck')
  // If Scriptable cannot open the file, the user pastes this text.
  assert.equal(await readFile('dist/LimitDeck-Tailscale.js', 'utf8'), script)
})
test('an update of the Tailscale widget keeps the pairing', async () => {
  const phone = tailnet(computer(data), { saved: null, typed: pairing })
  await run(older, { inApp: true, more: phone.world })
  assert.deepEqual(shownIn(await run(tailscale, { family: 'small', more: phone.world })), names)
  assert.equal(phone.dialogs, 1)
})
test('the Tailscale widget asks for the link in the app and saves it only if the computer accepts it', async () => {
  const pair = async (saved, typed) => {
    const phone = tailnet(computer(data), { saved, typed })
    const widget = await run(tailscale, { inApp: true, more: phone.world })
    assert.deepEqual([phone.dialogs, widget.presented], [1, 'large'])
    return [phone.keychain.get('LimitDeck.host.v1'), shownIn(widget).length]
  }
  const wrong = host + '/#pair=' + '00'.repeat(32)
  assert.deepEqual(await pair(null, ` ${pairing}\n`), [pairing, 7])
  assert.deepEqual(await pair(wrong, pairing), [pairing, 7])
  // A wrong link does not replace the good one.
  for (const typed of [wrong, 'https://computer.example.com/#pair=' + token, token])
    assert.deepEqual(await pair(pairing, typed), [pairing, 0], typed)
  // An empty field and Cancel keep the link.
  for (const typed of ['', null]) assert.deepEqual(await pair(pairing, typed), [pairing, 7])
  assert.deepEqual(await pair(null, null), [undefined, 0])
})
test('the Tailscale widget sends its token only to the computer', async () => {
  let sent
  const { world } = tailnet((request) => computer(data)((sent = request)))
  await run(tailscale, { family: 'small', more: world })
  assert.equal(sent.url, host + '/usage')
  assert.equal(sent.onRedirect(), null)
})
test('without a reading the Tailscale widget says what to do, and a tap opens the script', async () => {
  const says = async (answer, saved) => {
    const phone = tailnet(answer, { saved })
    const widget = await run(tailscale, { family: 'small', more: phone.world })
    // iOS shows no dialog for a widget.
    assert.equal(phone.dialogs, 0)
    assert.equal(widget.url, running)
    return texts(widget)[1]
  }
  assert.equal(await says(computer(data), null), 'Pair in Scriptable')
  for (const link of [host, host + '/#pair=' + '00'.repeat(32)])
    assert.equal(await says(computer(data), link), 'Check pairing link')
  assert.equal(await says(() => Promise.reject(Error('offline'))), 'Check Tailscale')
  // The server of an older LimitDeck sends no summary.
  assert.equal(await says(() => ({ remote: true, data })), 'Update LimitDeck')
})
test('a widget keeps its plan if its parameter has a name from the first instructions', async () => {
  const show = async (parameter) =>
    shownIn(await run(tailscale, { family: 'small', parameter, more: tailnet(computer(data)).world }))
  assert.deepEqual(await show('codex'), ['ChatGPT'])
  assert.deepEqual(await show('claude'), ['Claude'])
  assert.deepEqual(await show('Go'), ['OpenCode'])
})
test('the widget reads the summary of an older LimitDeck', async () => {
  const { more, ...old } = first(7)
  assert.deepEqual(shownIn(await run(template, { family: 'medium', more: icloud(old) })), names.slice(0, 3))
})
test('limits keep the names that their tool gives them', async () => {
  const large = texts(await run(template, { family: 'large', more: icloud(first(7)) })).join('\n')
  for (const line of [
    /^5h .*92%/m,
    /^7d .*61%/m,
    /^Mo .*75%/m,
    /^Pro .*80%/m,
    /^Flash .*100%/m,
    /^Prem .*41%/m,
    /^Mo .* 7%/m,
  ])
    assert.match(large, line)
})
test('the white part of a bar is as long as the percentage', async () => {
  const levels = [0, 7, 61, 100]
  const record = snapshot({
    codex: { ...data.codex, windows: [reading(0), reading(61)] },
    claude: { ...data.claude, windows: [reading(7), reading(100)] },
  })
  const found = bars(await run(template, { family: 'large', more: icloud(record) })).map(({ image, imageSize }) => {
    assert.deepEqual(imageSize, image.size)
    const white = image.rects.filter((rect) => rect.color.alpha === 1)
    assert.ok(white.every((rect) => rect.x === 0 && rect.height === image.size.height))
    return Math.round((white.reduce((sum, rect) => sum + rect.width, 0) / image.size.width) * 100)
  })
  assert.deepEqual(
    found.sort((a, b) => a - b),
    levels,
  )
})
test('an account balance has no bar, because it has no limit', async () => {
  const record = snapshot({ deepseek: data.deepseek })
  // Seven of the same plan: every way to show a plan is used on some screen.
  for (const screen of screens)
    for (const family of families)
      for (let count = 1; count <= 7; count++) {
        const more = Array(count).fill(record.more[0])
        assert.deepEqual(bars(await run(template, { family, screen, more: icloud({ ...record, more }) })), [])
      }
})
test('an old reading has a mark, and a limit that has started again shows no old number', async () => {
  const old = snapshot({
    codex: { ...data.codex, windows: [reading(4, -1), reading(61, 90)] },
    claude: { ...data.claude, error: 'Last synced reading.' },
    // This tool is connected but has never sent a reading.
    go: { connected: true, plan: 'Go', updated: null, windows: [] },
  })
  for (const family of families) {
    const lines = texts(await run(template, { family, more: icloud(old) }))
    const about = lines.join(' | ')
    assert.match(lines[0], /\* old/, about)
    assert.match(
      lines.find((line) => line.startsWith('Claude')),
      / \*/,
      about,
    )
    for (const name of ['ChatGPT', 'OpenCode'])
      assert.doesNotMatch(
        lines.find((line) => line.startsWith(name)),
        /\*/,
        about,
      )
    assert.doesNotMatch(about, /\b4%/)
    assert.match(about, /61%/)
  }
})
test('a summary from hours ago says so', async () => {
  const record = { ...first(2), updated: now - 7 * hour }
  for (const family of families)
    assert.match(
      texts(await run(template, { family, more: icloud(record) }))[0],
      family === 'small' ? /old \d/ : /Last sync · \d/,
    )
})
test('the phone page gives each limit its own name, and also the budget and the balance', () => {
  const show = (item) => lines(snapshot(item).plans[0] ?? snapshot(item).more[0], now)
  assert.deepEqual(show({ go: { ...data.go, budget: reading(40) } }), [
    { text: '5h     [███████████░] 88% left', reset: now + hour },
    { text: '7d     [███████████░] 90% left', reset: now + 100 * hour },
    { text: 'Mo     [█████████░░░] 75% left', reset: now + 400 * hour },
    { text: 'Budget [█████░░░░░░░] 40% left', reset: null },
  ])
  assert.deepEqual(
    show({ gemini: data.gemini }).map((line) => line.text),
    ['Pro   [██████████░░] 80% left', 'Flash [████████████] 100% left'],
  )
  assert.deepEqual(show({ deepseek: data.deepseek }), [{ text: 'Balance 12.40 USD', reset: null }])
  // After its reset the old percentage says nothing.
  assert.deepEqual(show({ copilot: { ...data.copilot, windows: [reading(3, -1)] } }), [
    { text: 'Premium Refresh due', reset: null },
  ])
  assert.deepEqual(show({ codex: { connected: true, plan: 'Plus' } }), [{ text: 'Quota unavailable', reset: null }])
})
test('the phone page shows the day of the week for a near time, and the date for a time that is far away', () => {
  const as = (time, options) => new Date(time).toLocaleString([], { hour: 'numeric', minute: '2-digit', ...options })
  assert.equal(date(now + 90 * hour, now), as(now + 90 * hour, { weekday: 'short' }))
  assert.equal(date(now - 90 * hour, now), as(now - 90 * hour, { weekday: 'short' }))
  assert.equal(date(now + 400 * hour, now), as(now + 400 * hour, { month: 'short', day: 'numeric' }))
})
