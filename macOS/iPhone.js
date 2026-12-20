// LimitDeck iCloud widget v1
// Variables used by Scriptable.
// icon-color: dark-gray; icon-glyph: cat;
const widget = new ListWidget()
widget.backgroundColor = new Color('#060606')
widget.setPadding(13, 14, 13, 14)
widget.refreshAfterDate = new Date(Date.now() + 900000)
const small = config.widgetFamily === 'small'
const large = config.widgetFamily === 'large'
function text(parent, value, size = 12, color = '#ffffff', bold = false) {
  const t = parent.addText(value)
  t.font = bold ? Font.boldMonospacedSystemFont(size) : Font.regularMonospacedSystemFont(size)
  t.textColor = new Color(color)
  t.lineLimit = 1
  t.minimumScaleFactor = 0.68
}
function left(w) {
  return w && (!w.reset || w.reset > Date.now()) ? w.left : null
}
function meter(parent, w, title, length) {
  const n = left(w)
  if (n == null) {
    text(parent, title + '  —', 12, '#888888')
    return
  }
  const full = Math.round((n * length) / 100)
  text(parent, title + ' [' + '█'.repeat(full) + '░'.repeat(length - full) + '] ' + n + '%', small ? 11 : 12)
}
async function render() {
  const fm = FileManager.iCloud()
  const path = fm.joinPath(fm.documentsDirectory(), 'LimitDeck-status.json')
  await fm.downloadFileFromiCloud(path)
  const record = JSON.parse(fm.readString(path))
  if (record.format !== 'limitdeck-icloud-v1') throw Error()
  const old = Date.now() - record.updated > 3600000
  const head = widget.addStack()
  text(head, '=^.^=  LimitDeck', 13, '#ffffff', true)
  if (!small) {
    head.addSpacer()
    text(head, old ? 'Last sync · ' + new Date(record.updated).toLocaleDateString() : '% left', 11, '#aaaaaa')
  }
  widget.addSpacer()
  if (!record.plans.length) {
    text(widget, 'Sign in on your Mac', 12, '#aaaaaa')
    return
  }
  const param = String(args.widgetParameter || '').toLowerCase()
  const first =
    record.plans.find((p) => param && p.name.toLowerCase().startsWith(param)) ||
    record.plans.find((p) => p.windows.length || p.budget) ||
    record.plans[0]
  const plans = large ? record.plans : [first]
  for (const plan of plans) {
    const row = widget.addStack()
    const stale = old || plan.cached || Date.now() - plan.updated > 3600000
    text(row, plan.name + (stale ? ' *' : ''), small ? 13 : 14, '#fff', true)
    if (!small && plan.count != null) {
      row.addSpacer()
      text(row, plan.count + ' session' + (plan.count === 1 ? '' : 's'), 11, '#aaa')
    }
    widget.addSpacer(4)
    const len = small ? 8 : 22
    if (plan.windows.length) {
      meter(widget, plan.windows[0], '5h', len)
      meter(widget, plan.windows[1], '7d', len)
      if (plan.windows[2]) meter(widget, plan.windows[2], 'Mo', len)
    } else if (plan.budget) meter(widget, plan.budget, 'Mo', len)
    else text(widget, 'No quota reported', 11, '#aaaaaa')
    if (!large) {
      const reset = plan.windows[0]?.reset
      const info = stale
        ? 'Check Mac for updates'
        : plan.manual
          ? 'Manual'
          : reset && reset > Date.now()
            ? 'Reset ' + new Date(reset).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
            : 'Updated ' +
              new Date(record.updated).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
      text(widget, info, 10, '#aaaaaa')
    }
    widget.addSpacer()
  }
  if (large) text(widget, '* Check Mac for updates', 10, '#aaaaaa')
}
try {
  await render()
} catch {
  text(widget, '=^.^=  LimitDeck', 13, '#ffffff', true)
  widget.addSpacer()
  text(widget, 'Waiting for iCloud', 12)
  text(widget, 'Open LimitDeck on Mac', 11, '#aaa')
}
Script.setWidget(widget)
if (config.runsInApp) await widget.presentLarge()
Script.complete()
