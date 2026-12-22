import { build } from 'esbuild'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
await mkdir('generated', { recursive: true })
await mkdir('dist', { recursive: true })
const opts = { bundle: true, minify: true, legalComments: 'inline', target: 'safari16' }
await build({ ...opts, entryPoints: ['mobile/viewer.js'], outfile: 'generated/viewer.js' })
await build({
  ...opts,
  entryPoints: ['qrcode'],
  platform: 'node',
  target: 'node22',
  outfile: 'generated/qr.cjs',
})
const helper = await build({
  ...opts,
  entryPoints: ['mobile/scriptable.js'],
  globalName: 'wifi',
  format: 'iife',
  write: false,
})
const template = JSON.parse(await readFile('LimitDeck.scriptable', 'utf8'))
const widget = (await readFile('macOS/iPhone.js', 'utf8'))
  .replace('// LimitDeck iCloud widget v1', '// LimitDeck Wi-Fi widget v1')
  .replace(
    /  const fm = FileManager\.iCloud\(\)[\s\S]*?const record = JSON\.parse\(fm\.readString\(path\)\)/,
    '  const record = await wifi.load()\n  widget.url = wifi.page',
  )
  .replace('Waiting for iCloud', 'Check pairing or Wi-Fi')
  .replaceAll('Mac', 'computer')
if (!widget.includes('await wifi.load()')) throw Error('Widget template changed')
const script = helper.outputFiles[0].text + '\n' + widget
const output = JSON.stringify({ ...template, name: 'LimitDeck WiFi', script })
await writeFile('dist/LimitDeck-WiFi.scriptable', output)
await writeFile('generated/LimitDeck-WiFi.scriptable', output)
