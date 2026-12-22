// The dashboard on the computer, known after the first good reading. This link has no token.
export let page = ''
// What to do when there is no reading. Each step of `load` sets the advice for its own failure.
export let advice = 'Pair in Scriptable'
export async function load() {
  const id = 'LimitDeck.host.v1'
  let link = Keychain.contains(id) ? Keychain.get(id) : ''
  if (config.runsInApp) {
    const dialog = new Alert()
    dialog.title = 'LimitDeck'
    dialog.message =
      'Paste the private pairing link printed by your host.' + (link ? ' Leave blank to keep the current host.' : '')
    dialog.addSecureTextField('https://…/#pair=…')
    dialog.addAction('Connect')
    dialog.addCancelAction('Cancel')
    if ((await dialog.presentAlert()) >= 0) link = dialog.textFieldValue(0).trim() || link
  }
  if (link) advice = 'Check pairing link'
  const match = /^(https:\/\/[a-zA-Z0-9.-]+\.ts\.net)\/#pair=([a-f0-9]{64})$/.exec(link)
  if (!match) throw Error()
  const request = new Request(match[1] + '/usage')
  request.headers = { Authorization: 'Bearer ' + match[2] }
  request.timeoutInterval = 16
  request.onRedirect = () => null
  advice = 'Check Tailscale'
  const { remote, summary } = await request.loadJSON()
  advice = 'Check pairing link'
  if (!remote) throw Error()
  if (config.runsInApp) Keychain.set(id, link)
  // The server of an older LimitDeck sends no summary.
  advice = 'Update LimitDeck'
  if (!summary) throw Error()
  page = match[1] + '/?overview'
  return summary
}
