import { gcm } from '@noble/ciphers/aes.js'
import { hexToBytes } from '@noble/ciphers/utils.js'

// The private link of the phone page, known after the first good reading.
export let page = ''
export const advice = 'Check pairing or Wi-Fi'
export async function load() {
  const id = 'LimitDeck.wifi.v1'
  const incoming = config.runsInApp && args.queryParameters?.pair
  let link = incoming || (Keychain.contains(id) ? Keychain.get(id) : '')
  if (!link && config.runsInApp) {
    const dialog = new Alert()
    dialog.title = 'Pair LimitDeck'
    dialog.message = 'Scan the desktop QR in Camera and tap Pair Scriptable, or paste the private link here.'
    dialog.addTextField('Private link')
    dialog.addAction('Pair')
    dialog.addCancelAction('Close')
    if ((await dialog.presentAlert()) < 0) throw Error()
    link = dialog.textFieldValue(0).trim()
  }
  const match =
    /^(http:\/\/((?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)[\d.]+):4732)\/#ld=([a-f0-9]{64})$/.exec(link)
  if (
    !match ||
    match[2].split('.').length !== 4 ||
    match[2].split('.').some((s) => !/^(?:0|[1-9]\d{0,2})$/.test(s) || Number(s) > 255)
  )
    throw Error()
  const request = new Request(match[1] + '/snapshot')
  request.timeoutInterval = 6
  request.onRedirect = () => null
  const data = new Uint8Array((await request.load()).getBytes())
  const plain = gcm(hexToBytes(match[3]), data.slice(0, 12)).decrypt(data.slice(12))
  const record = JSON.parse(Data.fromBytes(Array.from(plain)).toRawString())
  if (record.format !== 'limitdeck-icloud-v1') throw Error()
  Keychain.set(id, link)
  page = link
  return record
}
