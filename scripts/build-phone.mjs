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

// Each phone widget is the iCloud widget with another source for its record. A source is a module with `load`, which
// gets the record, `page`, which opens after a tap, and `advice`, which the widget shows without a record.
const template = await readFile('macOS/iPhone.js', 'utf8')
async function widget(source, file, title) {
  const helper = await build({ ...opts, entryPoints: [file], globalName: source, format: 'iife', write: false })
  const script = template
    .replace('// LimitDeck iCloud widget v1', `// LimitDeck ${title} widget v1`)
    .replace(
      /  const fm = FileManager\.iCloud\(\)[\s\S]*?const record = JSON\.parse\(fm\.readString\(path\)\)/,
      `  const record = await ${source}.load()\n  widget.url = ${source}.page`,
    )
    .replace("'Waiting for iCloud'", source + '.advice')
    .replaceAll('Mac', 'computer')
  if (!script.includes(`await ${source}.load()`)) throw Error('Widget template changed')
  return helper.outputFiles[0].text + '\n' + script
}
// The file that Scriptable opens. `name` is the name of the script on the phone.
const pack = (name, script) =>
  JSON.stringify({
    name,
    script,
    icon: { glyph: 'terminal', color: 'dark-gray' },
    always_run_in_app: false,
    share_sheet_inputs: [],
    show_when_run: false,
  })
const wifi = pack('LimitDeck WiFi', await widget('wifi', 'mobile/scriptable.js', 'Wi-Fi'))
await writeFile('dist/LimitDeck-WiFi.scriptable', wifi)
await writeFile('generated/LimitDeck-WiFi.scriptable', wifi)
const tailscale = await widget('tailscale', 'mobile/tailscale.js', 'Tailscale')
await writeFile('dist/LimitDeck-Tailscale.scriptable', pack('LimitDeck', tailscale))
// The same script as text, for a phone that cannot open the file.
await writeFile('dist/LimitDeck-Tailscale.js', tailscale)
