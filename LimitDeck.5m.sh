#!/bin/bash
# <xbar.title>LimitDeck</xbar.title>
# <xbar.version>1.0</xbar.version>
# <xbar.desc>Five-hour usage remaining on a local LimitDeck host.</xbar.desc>
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
node --input-type=module <<'JS'
try {
  const {data}=await (await fetch('http://127.0.0.1:4731/usage')).json()
  const pct=w=>!w||w.reset&&w.reset<=Date.now()?'—':w.left+'%'
  const order=['codex','claude','go']
  const active=order.filter(id=>data[id].connected||data[id].windows?.length||data[id].budget||data[id].links?.length)
  const title=id=>[['ChatGPT','Claude','OpenCode'][order.indexOf(id)],data[id].plan].filter(Boolean).join(' ')
  const id=active.includes(process.env.LIMITDECK_PLAN)?process.env.LIMITDECK_PLAN:active.find(k=>data[k].windows?.length||data[k].budget)||active[0]
  const selected=data[id]
  console.log(id?'=^.^= '+title(id)+' '+pct(selected.windows?.[0]||selected.budget)+(selected.error?'*':''):'=^.^=  Connect a provider')
  console.log('---')
  active.forEach(id=>{
    const r=data[id]
    console.log(title(id)+'  ·  '+(r.source||'Linked'))
    if(r.budget) console.log('  Console budget  '+pct(r.budget)+' left')
    if(r.links?.length) console.log('  '+r.links.map(p=>p.name).join(' · '))
    r.windows?.forEach((w,j)=>console.log('  '+['5h','Weekly','Monthly'][j]+'   '+pct(w)+' left'+(w?.reset?'   ·   '+new Date(w.reset).toLocaleString():'')))
    if(r.error)console.log('  * Check connection')
  })
} catch {
  console.log('LimitDeck offline\n---')
}
console.log('Open dashboard | href=http://127.0.0.1:4731/?overview')
console.log('Refresh | refresh=true')
JS
