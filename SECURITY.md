# Security and privacy

## Reporting a problem

Use GitHub’s private **Report a vulnerability** option under the repository’s Security tab if available. If it is unavailable, open a public issue requesting a private contact channel without including exploit details, private links, screenshots of QR codes, logs, account identifiers or credentials.

## Data boundaries

- The local dashboard uses 127.0.0.1 port 4731. Local programs can read it. Do not expose this port publicly. Dashboard changes require a same-origin JSON request. Optional Tailscale access has separate setup and exposes a fuller dashboard, including session start times.
- The app runs supported provider tools as the current user. Only install trusted command-line tools. The optional Go key belongs in a local environment file. It stays out of the browser and pairing payload.
- Provider windows use the embedded browser’s own sign-in storage. A page reader checks allowlisted HTTPS usage pages and returns numbers. Stopping page sync removes the reading and saved URL, while the provider session may remain signed in. Sign out in the provider window to end that session.
- Manual readings, the Claude summary, and Wi-Fi pairing preferences live in the current user’s `.limitdeck` folder. Wi-Fi pairing saves the selected address and a random 32-byte key in `wifi.json`. Protect the computer account and its backups.
- With Wi-Fi sharing enabled, the selected private IPv4 address listens on TCP 4732. The read-only summary contains plan labels, counts, percentages, account balances, reset times, timestamps and status flags. The computer keeps only the type of the last phone, such as iPhone or Android, and its time in memory. The summary excludes session start lists, prompts, account names, provider tokens and cookies.
- The QR carries the key in the URL fragment. Anyone with the link and network access can read the summary. Browser history, synced tabs, screenshots and clipboard copies may retain the link. The phone page also keeps the key in that browser’s storage, so the Home Screen icon works, and removes it when it no longer fits. The Scriptable widget keeps it in Keychain and in its tap link, which opens the phone page. The native iOS app uses protected App Group files. The wire format is a fresh 12-byte nonce, AES-256-GCM ciphertext and 16-byte tag. The encrypted snapshot is independent of the HTTP request.
- The Safari page and its code load over plain HTTP. An active network attacker could change the viewer and obtain the key. Use a trusted private network and restrict firewall access to that network. The native client uses bundled code. Cached snapshots can outlive revocation. Check reading timestamps before relying on them.
- **Stop sharing with phones** shuts the listener and deletes its key. Starting again generates a different key. Unpair the phone or remove its local script and cached data when retiring a device. Optional iCloud sync is independent and has its own Stop sync control.
