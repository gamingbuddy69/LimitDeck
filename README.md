# LimitDeck

A little black-and-white cat that keeps your AI usage limits in sight. Hover over the cat to unfold all your plans. Pick a plan to pin it, or tap the yarn for a break.

![Animated preview of the LimitDeck pet and usage meters with sample data](docs/LimitDeck-cat.gif)

[Downloads](https://github.com/gamingbuddy69/LimitDeck/releases) · [Provider setup](docs/advanced.md#connect-each-provider-on-your-host) · [iOS source](ios) · [Privacy](SECURITY.md) · [Contributing](CONTRIBUTING.md)

## Get started

| Device | Setup |
| --- | --- |
| Windows x64 | Open **LimitDeck-Setup.exe** to install for the current user. For a portable copy, extract **LimitDeck-Windows.zip** and open **LimitDeck.exe**. Closing the window sends it to the system tray. Right-click the tray cat for **Launch on sign in** or **Quit LimitDeck**. |
| macOS 13+ | Extract **LimitDeck-Mac.zip**, open **LimitDeck.app** and choose **Install**. Supports Apple silicon and Intel. Quit the old version before updating. |
| iPhone | On your computer choose **Devices → Start sharing & show QR**. Scan in Camera to open the live dashboard on the same trusted Wi-Fi. No shared Apple ID or LimitDeck account required. |

These are experimental builds. Windows downloads are unsigned and the Mac build is ad-hoc signed without Apple notarization. Your OS may block them. You can [run from source](#run-from-source) with Node.js.

## Connect your plans

Choose **Full view → Connections → Connect all**. LimitDeck finds every supported AI tool that is signed in on the computer and connects it, with no other steps. Tools that are not on the computer stay hidden. If Claude or ChatGPT is not signed in yet, choose **Connect → Sign in with browser** and approve the sign-in in your normal browser. If the tool has no command-line copy on this computer, choose the website button instead, sign in inside the separate window and open the matching usage page. LimitDeck checks recognized pages again roughly every five minutes.

| Provider | Usage page | What you can see |
| --- | --- | --- |
| ChatGPT via Codex | [Codex usage](https://chatgpt.com/codex/settings/usage) | Codex five-hour and weekly allowances when available. Ordinary ChatGPT messages and API billing are separate. |
| Claude | [Settings → Usage](https://claude.ai/settings/usage) | Current session and weekly limits. Works with the Claude desktop app (open its **Code** tab once) or Claude Code. If your version does not report usage, LimitDeck turns on the Claude Code status line once, unless you have a custom one. |
| OpenCode | [Console](https://opencode.ai/console) → Go subscription | Go five-hour, weekly and monthly windows. A Go key saved with `/connect` in OpenCode is found automatically. |
| Gemini CLI | Sign in with **Login with Google** in `gemini` | Daily Pro and Flash quotas for Gemini Code Assist sign-ins. LimitDeck does not renew the sign-in; run `gemini` when it asks. API-key and Vertex sign-ins have no quota. |
| GitHub Copilot | `gh auth login` (GitHub CLI) | Monthly premium requests, and chat if your plan limits it. |
| Cursor | Sign in to the Cursor app | Monthly plan usage. |
| DeepSeek API | Paste an API key in **Connections → DeepSeek**, or set `DEEPSEEK_API_KEY` | Account balance. |

Existing browser sessions stay in your browser. A connected provider may omit a plan name or quota. English usage-page formats can change, and some sign-in methods block embedded browsers. **Paste usage text** imports a one-time reading if needed. **Stop page sync** removes that override and restores automatic CLI discovery.

**Sessions** counts local sessions started today, using Codex and Claude Code file creation times and OpenCode’s session database. There is no estimate of prompts left. Separate computers keep independent histories.

<details>
<summary>See all three plans on desktop and phone with example readings</summary>

<img alt="Expanded desktop cat with all three plans" width="450" src="docs/desktop.png">
<img alt="Paired iPhone dashboard" width="240" src="docs/phone.png">

</details>

## Add an iPhone Home Screen widget

The QR immediately opens a read-only dashboard in Safari. For a Home Screen widget, [iOS requires a manual Add Widget step](https://support.apple.com/en-us/118610).

1. Install [Scriptable](https://apps.apple.com/app/scriptable/id1405459188) and open **LimitDeck-WiFi.scriptable** from the release or the QR dashboard in Scriptable. Keep the name **LimitDeck WiFi**.
2. Scan the computer’s QR in Camera. In **Add an iPhone widget**, tap **Pair Scriptable**. Allow local network access when prompted.
3. Hold an empty area of the Home Screen and choose **Edit → Add Widget → Scriptable**. Edit that widget and select **LimitDeck WiFi**. Choose large for all plans.

Keep the computer awake with LimitDeck running. iOS controls widget refresh times. If you change networks or the computer’s IP address changes, show a new QR and pair again. You can also build the [native WidgetKit companion](ios/README.md) with Xcode or use [Scriptable via iCloud](docs/advanced.md#optional-mac-and-icloud-setup) on Mac.

## Privacy

The desktop dashboard listens on loopback by default. Wi-Fi sharing is opt-in. A separate listener on the selected private address serves a viewer and an AES-256-GCM encrypted summary. The QR contains the decryption key. **Keep the QR and URL private.** Choose **Stop sharing & revoke QR** to invalidate the connection. The Safari viewer loads over HTTP, so use a trusted network. See the [security notes](SECURITY.md) for details.

## Run from source

Use Node.js 22.13 or later and npm. From the project directory run

```sh
npm ci
npm start
```

On Windows, **Start on Windows.cmd** (or `npm run widget`) opens the tray widget. `npm start` still serves the browser dashboard at [the local dashboard](http://127.0.0.1:4731) on any system. Chrome and Edge can float the pet above other windows. The browser version supports CLI discovery, usage text import and Wi-Fi pairing. Embedded sign-in windows are available in the desktop apps.

| Command | Purpose |
| --- | --- |
| `npm test` | Build phone assets and run the local test suite |
| `npm run build:windows` | Package a Windows x64 ZIP using Python 3.11+ with the `python3` command. Install NSIS 3 for the setup EXE |
| `npm run build:mac` | Build the [universal Mac app](macOS/BUILD.md) on macOS with Xcode Command Line Tools |
| `npm run build:phone` | Generate the phone viewer, local QR renderer and Scriptable widget |

Build outputs go in `dist/`. Read the [user guide](docs/advanced.md) for shortcuts, CLI setup, SwiftBar and optional Tailscale access.

## License

[MIT](LICENSE). Bundled fonts, icons, libraries and runtimes retain their respective [licenses](licenses). LimitDeck is independent of the providers whose usage it displays.
