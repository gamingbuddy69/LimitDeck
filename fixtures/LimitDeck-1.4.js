// Scriptable widget for small, medium and large iPhone Home Screen slots.
// The only secret stored here is a read-only pairing link in the iOS Keychain.
const key = 'LimitDeck.host.v1'
const widget = new ListWidget()
widget.backgroundColor = new Color('#000000')
widget.setPadding(13, 15, 13, 15)
widget.refreshAfterDate = new Date(Date.now() + 15 * 60000)
const large = config.widgetFamily === 'large'
const small = config.widgetFamily === 'small'
const names = ['ChatGPT', 'Claude', 'OpenCode']
const muted = '#aaaaaa'
function text(parent, string, size, color, bold = false) {
  const t = parent.addText(string)
  t.font = bold ? Font.boldMonospacedSystemFont(size) : Font.regularMonospacedSystemFont(size)
  t.textColor = new Color(color)
  t.lineLimit = 1
  t.minimumScaleFactor = 0.7
  return t
}
function reading(w) {
  return w && (!w.reset || w.reset > Date.now()) ? w.left + '%' : '—'
}
function reset(w) {
  if (!w || !w.reset) return ''
  const m = Math.ceil((w.reset - Date.now()) / 60000)
  if (m <= 0) return 'Update due'
  return new Date(w.reset).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})
}
async function setup() {
  let link = Keychain.contains(key) ? Keychain.get(key) : ''
  if (config.runsInApp) {
    const a = new Alert()
    a.title = 'LimitDeck'
    a.message = 'Paste the private pairing link printed by your host.' + (link ? ' Leave blank to keep the current host.' : '')
    a.addSecureTextField('https://…/#pair=…')
    a.addAction('Connect')
    a.addCancelAction('Cancel')
    if (await a.presentAlert() < 0) return
    link = a.textFieldValue(0).trim() || link
  }
  const parts = link.match(/^(https:\/\/[a-zA-Z0-9.-]+\.ts\.net)\/#pair=([a-f0-9]{64})$/)
  if (!parts) throw Error('Run LimitDeck in Scriptable to pair.')
  const req = new Request(parts[1] + '/usage')
  req.headers = {Authorization:'Bearer ' + parts[2]}
  req.timeoutInterval = 16
  req.onRedirect = () => null
  const result = await req.loadJSON()
  if (!result.remote || !result.data) throw Error('Check the pairing link in Scriptable.')
  if (config.runsInApp) Keychain.set(key,link)
  widget.url = parts[1] + '/?overview'
  const order = ['codex','claude','go']
  const active = order.filter(id=>{
    const item=result.data[id]
    return item?.connected || item?.windows?.length || item?.budget || item?.links?.length
  })
  if(!active.length) {
    text(widget,'=^.^=  LimitDeck',14,'#ffffff',true)
    widget.addSpacer()
    text(widget,'Sign in to a provider on the host.',12,muted)
    return
  }
  const label=id=>[names[order.indexOf(id)],result.data[id].plan].filter(Boolean).join(' ')
  if(!large){
    const param = typeof args === 'undefined' ? '' : String(args.widgetParameter || '').trim().toLowerCase()
    const selected = {chatgpt:'codex',opencode:'go'}[param] || param
    const id=active.includes(selected)?selected:active.find(k=>result.data[k].windows?.length || result.data[k].budget)||active[0]
    const i=order.indexOf(id)
    const item = result.data[id]
    const meters = item.windows || []
    const stale = item.error || !item.updated || Date.now()-item.updated > 3600000
    const count = item.count != null && new Date(item.updated).toDateString() === new Date().toDateString() ? item.count : item.sessions?.length
    const top = widget.addStack()
    text(top, '=^.^=', 13, '#ffffff', true)
    top.addSpacer()
    if(active.length>1)text(top, '[+'+(active.length-1)+']', 11, muted)
    widget.addSpacer()
    const heading = widget.addStack()
    text(heading, label(id), small?13:15, '#ffffff', true)
    if (!small && count!=null) {
      heading.addSpacer()
      text(heading, count + (count===1?' session':' sessions'), 11, muted)
    }
    widget.addSpacer()
    if (!meters.length) {
      if(item.budget){
        text(widget,'Budget '+reading(item.budget)+' left',13,'#ffffff',true)
        text(widget,reset(item.budget)?'Reset '+reset(item.budget):'Console budget',11,muted)
      }else{
        text(widget,item.links?.map(p=>p.name).join(' · ')||'No quota reported',12,muted)
        text(widget,'Check Connections',11,muted)
      }
      return
    }
    const n = reading(meters[0])
    text(widget, '5h  ' + n + ' left', small?14:16, '#ffffff', true)
    const size = small ? 14 : 32
    const filled = n==='—'?0:Math.round(meters[0].left / 100 * size)
    text(widget,'['+'█'.repeat(filled)+'░'.repeat(size-filled)+']',12,'#eeeeee')
    widget.addSpacer()
    text(widget, 'Weekly ' + reading(meters[1]) + (i===2 && !small ? '   Month ' + reading(meters[2]):''),11,muted)
    if(stale) text(widget,'Check readings',10,muted)
    else if(item.source==='Manual') text(widget,'Manual',10,muted)
    else if(reset(meters[0])) text(widget,'Reset ' + reset(meters[0]),10,muted)
    return
  }
  const title = widget.addStack()
  text(title, '>_ Session status', 14, '#ffffff', true)
  title.addSpacer()
  text(title, '[left]', 11, muted)
  widget.addSpacer()
  function row(values, color, bold) {
    const r = widget.addStack()
    values.forEach((s,j) => {
      if (j) r.addSpacer()
      const cell = r.addStack()
      cell.size = new Size([86,44,55,54][j],18)
      text(cell, s, bold ? 13 : 11, color, bold)
    })
  }
  row(['Plan','5h','Weekly','Today'],muted,false)
  let incomplete = false
  for (const id of active) {
    const i=order.indexOf(id)
    const item = result.data[id]
    const meters = item.windows || []
    const count = item.count != null && new Date(item.updated).toDateString() === new Date().toDateString() ? item.count : item.sessions?.length
    const stale = item.error || !item.updated || Date.now()-item.updated>3600000
    incomplete = incomplete || stale
    widget.addSpacer()
    row([label(id)+(stale?'*':''),reading(meters[0]),reading(meters[1]),count==null?'—':String(count)], '#ffffff', true)
    if (large) {
      widget.addSpacer(3)
      const amount = reading(meters[0])
      if (amount !== '—') {
        const filled = Math.round(meters[0].left / 100 * 32)
        text(widget, '[' + '█'.repeat(filled) + '░'.repeat(32-filled) + ']', 12, '#eeeeee')
        widget.addSpacer(3)
      }
      text(widget, (reset(meters[0])?'5h reset '+reset(meters[0]):'No reset time') + (item.budget?'   Budget '+reading(item.budget):'')+(i===2 && meters.length?'   Month '+reading(meters[2]):'') + (item.source==='Manual'?' · Manual':''), 11, muted)
    }
  }
  widget.addSpacer()
  const month = reading(result.data.go.windows?.[2])
  text(widget, (large?'Sessions today':'Go month '+month)+'  ·  '+(incomplete?'* Check readings':new Date().toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})), 10, muted)
}
try { await setup() } catch(e) {
  text(widget, '>_ LimitDeck', 15, '#ffffff', true)
  widget.addSpacer(10)
  const msg = String(e.message || '')
  const warning = widget.addText(msg.startsWith('Run LimitDeck') || msg.startsWith('Check the pairing') ? msg : 'Host unavailable. Check Tailscale and run LimitDeck in Scriptable to reconnect.')
  warning.font = Font.regularMonospacedSystemFont(13)
  warning.textColor = new Color(muted)
}
Script.setWidget(widget)
if (config.runsInApp) await widget.presentMedium()
Script.complete()
