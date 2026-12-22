// LimitDeck iCloud widget v1
// Variables used by Scriptable.
// icon-color: dark-gray; icon-glyph: cat;

// iOS does not let a widget scroll. So each size shows all plans at once, with the detail that fits,
// and a tap opens the full list.
const widget = new ListWidget()
widget.backgroundColor = new Color('#060606')
widget.setPadding(12, 14, 12, 14)
widget.refreshAfterDate = new Date(Date.now() + 900000)
widget.url = URLScheme.forRunningScript()
const large = config.runsInApp || /large/i.test(config.widgetFamily)
const small = !large && config.widgetFamily !== 'medium'

// The room for the plans in points. A script cannot read the size of its widget, so this list has
// the smallest widgets for each screen width: [screen, height of small and medium, width, height of large].
const sizes = [
  [428, 170, 364, 382],
  [414, 157, 348, 357],
  [390, 158, 338, 354],
  [375, 148, 321, 324],
  [360, 155, 329, 345],
  [0, 141, 292, 305],
]
const display = Device.screenSize()
const screen = Device.isPad() ? 0 : Math.min(display.width, display.height)
const [, short, wide, tall] = sizes.find(([least]) => screen >= least)
const room = { width: (small ? short : wide) - 28, height: (large ? tall : short) - 48 }

// A part is a text, a bar, a space, or a row or column of parts. Its size is known before it is drawn,
// because all letters of the monospaced font have the same width.
const white = new Color('#ffffff')
const muted = new Color('#ffffff', 0.65)
const letter = 0.62
const say = (text, size, color = white, bold = false) => ({ text, size, color, bold })
const bar = (left, width, height) => ({ left, width, height })
const space = (length) => ({ length }) // Without a length it takes the free room, but at least 8 points.
const row = (...parts) => ({ parts })
const column = (parts, between, width) => ({ parts, between, width, vertical: true })
function sizeOf(part) {
  if (part.text != null) return { width: part.text.length * part.size * letter, height: part.size * 1.2 }
  if (part.height) return part
  if (!part.parts) return { width: part.length ?? 8, height: 0 }
  const sizes = part.parts.map(sizeOf)
  const sum = (side) => sizes.reduce((total, size) => total + size[side], 0)
  const most = (side) => Math.max(...sizes.map((size) => size[side]))
  return part.vertical
    ? { width: most('width'), height: sum('height') + part.between * (sizes.length - 1) }
    : { width: sum('width'), height: most('height') }
}
function draw(parent, part) {
  if (part.text != null) {
    const text = parent.addText(part.text)
    text.font = part.bold
      ? Font.boldMonospacedSystemFont(part.size)
      : Font.regularMonospacedSystemFont(part.size)
    text.textColor = part.color
    text.lineLimit = 1
    text.minimumScaleFactor = 0.68
  } else if (part.height) {
    const canvas = new DrawContext()
    canvas.size = new Size(part.width, part.height)
    canvas.opaque = false
    canvas.respectScreenScale = true
    const filled = (part.width * part.left) / 100
    canvas.setFillColor(new Color('#ffffff', 0.25))
    canvas.fillRect(new Rect(filled, 0, part.width - filled, part.height))
    canvas.setFillColor(white)
    canvas.fillRect(new Rect(0, 0, filled, part.height))
    parent.addImage(canvas.getImage()).imageSize = canvas.size
  } else if (part.parts) {
    const stack = parent.addStack()
    if (part.vertical) stack.layoutVertically()
    else if (!part.top) stack.centerAlignContent()
    if (part.between) stack.spacing = part.between
    if (part.width) stack.size = new Size(part.width, 0)
    for (const item of part.parts) draw(stack, item)
  } else parent.addSpacer(part.length ?? null)
}

function when(time) {
  const hours = Math.abs(time - Date.now()) / 3600000
  const format =
    hours < 20
      ? { hour: 'numeric', minute: '2-digit' }
      : hours < 140
        ? { weekday: 'short' }
        : { month: 'short', day: 'numeric' }
  return new Date(time).toLocaleString([], format)
}
// All limits of a plan. After its reset a limit is full again, so the old percentage says nothing.
function limits(plan) {
  const short = { Monthly: 'Mo', Premium: 'Prem' }
  const names = plan.labels || ['5h', '7d', 'Mo']
  const list = plan.windows.map((w, i) => w && { ...w, name: short[names[i]] || names[i] || '' })
  list.push(plan.budget && { ...plan.budget, name: '$' })
  return list
    .filter(Boolean)
    .map(({ name, left, reset }) =>
      reset && reset <= Date.now() ? { name, left: null } : { name, left, reset },
    )
}
const lowest = (list, count) => [...list].sort((a, b) => (a.left ?? 101) - (b.left ?? 101)).slice(0, count)
const percent = ({ left }, size, length) =>
  say((left == null ? '—' : left + '%').padStart(length), size, white, left != null && left <= 15)
const money = ({ balance }) => balance && balance.amount.toFixed(2) + ' ' + balance.currency
const brand = (plan) => plan.name.split(' ')[0]

// The ways to show a plan. Each gives a column, or nothing if the plan needs more width.
// The name of the plan above one line for each limit, or only for the `most` lowest limits.
function full(plan, { size, resets, most }, width, star) {
  const wide = width > 200
  const all = limits(plan)
  const list = all.filter((w) => lowest(all, most).includes(w))
  const lines = [title(plan, size, width, star, wide)]
  if (!list.length) lines.push(row(say(money(plan) || 'No reading', size), space()))
  const timed = resets && list.some((w) => w.reset)
  const label = Math.max(0, ...list.map((w) => w.name.length))
  const long = Math.floor(width - (label + 5 + (wide && timed ? 16 : 0)) * size * letter - 8)
  if (!lines[0] || (list.length && long < 18)) return null
  for (const w of list) {
    const reset = timed && w.reset ? 'Reset ' + when(w.reset) : ''
    const line = [
      say(w.name, size, muted),
      space(),
      bar(w.left ?? 0, long, Math.round(size * 0.75)),
      percent(w, size, 5),
    ]
    if (wide && timed) line.push(say(reset.padStart(16), size, muted))
    lines.push(row(...line))
    if (!wide && reset) lines.push(row(say(reset, size - 1, muted), space()))
  }
  return column(lines, 2, width)
}
// The name of the plan above its two lowest limits side by side.
function pair(plan, { size }, width, star) {
  const all = limits(plan)
  const list = all.filter((w) => lowest(all, 2).includes(w))
  if (!list.length) return full(plan, { size }, width, star)
  const part = Math.floor((width - 8 * (list.length - 1)) / list.length)
  const cells = list.map((w) =>
    column(
      [row(say(w.name + ' ', size - 1, muted), percent(w, size - 1, 0), space()), bar(w.left ?? 0, part, 3)],
      1,
      part,
    ),
  )
  return column(
    [title(plan, size, width, star), row(...cells.flatMap((cell, i) => (i ? [space(), cell] : [cell])))],
    2,
    width,
  )
}
// One line with the name and the lowest limit.
function line(plan, { size, thin }, width, star) {
  const [w] = lowest(limits(plan), 1)
  const end = w ? [say(w.name + ' ', size, muted), percent(w, size, 3)] : [say(money(plan) || '—', size)]
  const text = row(say(brand(plan) + star, size, white, true), space(), ...end)
  return column(thin && w ? [text, bar(w.left ?? 0, width, 3)] : [text], 2, width)
}
function title(plan, size, width, star, wide) {
  const level = plan.name.slice(brand(plan).length)
  const sessions =
    plan.count == null || !wide ? '' : plan.count + (plan.count === 1 ? ' session' : ' sessions')
  const fits = (plan.name + star + sessions).length * size * letter + 8 <= width
  // Large letters are only for names that fit. Small letters leave out what does not fit.
  if (!fits && size > 12) return null
  const parts = [say(brand(plan), size, white, true)]
  if (fits && level) parts.push(say(level, size, muted))
  if (star) parts.push(say(star, size))
  parts.push(space())
  if (fits && sessions) parts.push(say(sessions, size - 1, muted))
  return row(...parts)
}
// From the most detail to the least. `gap` is the smallest space between two plans.
const styles = [
  ...[14, 13, 12, 11, 10].map((size) => ({ card: full, size, gap: 6, resets: true })),
  ...[12, 11, 10].map((size) => ({ card: full, size, gap: 6 })),
  ...[11, 10].map((size) => ({ card: pair, size, gap: 4 })),
  ...[11, 10].map((size) => ({ card: full, size, gap: 4, most: 1 })),
  ...[12, 11, 10].map((size) => ({ card: line, size, gap: 4, thin: true })),
  ...[12, 11, 10, 9].map((size) => ({ card: line, size, gap: 1 })),
]
function drawPlans(plans, star) {
  const count = plans.length
  const columns = small
    ? 1
    : large
      ? count > 5
        ? 2
        : 1
      : Math.min(count, count === 4 || room.width < 290 ? 2 : 3)
  const width = (room.width - 16 * (columns - 1)) / columns
  let rows, free
  for (const style of styles) {
    const cards = plans.map((plan) => style.card(plan, style, width, star(plan)))
    if (cards.includes(null)) continue
    // Empty columns keep the last row in line with the others.
    while (cards.length % columns) cards.push(column([row(say(' ', style.size), space())], 0, width))
    rows = []
    for (let i = 0; i < cards.length; i += columns)
      rows.push({
        ...row(...cards.slice(i, i + columns).flatMap((part, j) => (j ? [space(), part] : [part]))),
        top: true,
      })
    free = room.height - rows.reduce((sum, part) => sum + sizeOf(part).height, 0)
    if (free >= style.gap * (rows.length - 1) && cards.every((part) => sizeOf(part).width <= width + 0.01))
      break
  }
  // With enough room the spaces share it. Without, they are fixed, because iOS can ask for more than 0 points.
  const loose = free >= 8 * rows.length
  rows.forEach((part, i) => {
    if (i) widget.addSpacer(loose ? null : Math.max(0, free / (rows.length - 1)))
    draw(widget, part)
  })
  if (loose) widget.addSpacer()
}
async function render() {
  const fm = FileManager.iCloud()
  const path = fm.joinPath(fm.documentsDirectory(), 'LimitDeck-status.json')
  await fm.downloadFileFromiCloud(path)
  const record = JSON.parse(fm.readString(path))
  if (record.format !== 'limitdeck-icloud-v1') throw Error()
  const all = [...record.plans, ...(record.more || [])]
  // The widget setting "Parameter" selects one plan by its name or its number. The instructions of the first
  // Tailscale widget had the names "codex" and "go".
  const setting = String(args.widgetParameter || '')
    .trim()
    .toLowerCase()
  const wanted = { codex: 'chatgpt', go: 'opencode' }[setting] || setting
  const one = wanted && (all[wanted - 1] || all.find((plan) => plan.name.toLowerCase().startsWith(wanted)))
  const plans = one ? [one] : all
  const old = (time) => time && Date.now() - time > 3600000
  const star = (plan) => (!old(record.updated) && (plan.cached || old(plan.updated)) ? ' *' : '')
  const synced = when(record.updated)
  const note = old(record.updated)
    ? (small ? 'old ' : 'Last sync · ') + synced
    : plans.some(star)
      ? small
        ? '* old'
        : '* old reading'
      : small
        ? '% left'
        : '% left · ' + synced
  draw(widget, row(say(small ? '=^.^=' : '=^.^=  LimitDeck', 13, white, true), space(), say(note, 10, muted)))
  widget.addSpacer()
  if (plans.length) drawPlans(plans, star)
  else draw(widget, say('Sign in on your Mac', 12, muted))
}
try {
  await render()
} catch {
  draw(widget, say('=^.^=  LimitDeck', 13, white, true))
  widget.addSpacer()
  draw(widget, say('Waiting for iCloud', 12))
  draw(widget, say('Open LimitDeck on Mac', 11, muted))
}
Script.setWidget(widget)
if (config.runsInApp) await widget.presentLarge()
Script.complete()
