# LimitDeck

A little black-and-white cat that keeps your AI usage limits in sight. Hover over the cat to unfold all your plans. Pick a plan to pin it. Then stroke the cat, give it a fish or tap the yarn for a break.

<img alt="The LimitDeck cat wakes up, unfolds three plans, gets stroked, comments on a usage bar, eats a fish and chases yarn. Sample data." width="500" src="docs/LimitDeck-cat.gif">

[Downloads](https://github.com/gamingbuddy69/LimitDeck/releases) · [Meet the cat](#meet-the-cat) · [Provider setup](docs/advanced.md#connect-each-provider-on-your-host) · [iOS source](ios) · [Privacy](SECURITY.md) · [Contributing](CONTRIBUTING.md)

## Get started

| Device | Setup |
| --- | --- |
| Windows x64 | Open **LimitDeck-Setup.exe** to install for the current user. For a portable copy, extract **LimitDeck-Windows.zip** and open **LimitDeck.exe**. Closing the window sends it to the system tray. Right-click the tray cat for **Launch on sign in** or **Quit LimitDeck**. |
| macOS 13+ | Extract **LimitDeck-Mac.zip**, open **LimitDeck.app** and choose **Install**. Supports Apple silicon and Intel. Quit the old version before updating. |
| iPhone and Android | On your computer choose **Phone → Show the QR code**. Scan it with the phone’s camera on the same trusted Wi-Fi. The phone needs no app and no account. |

These are experimental builds. Windows downloads are unsigned and the Mac build is ad-hoc signed without Apple notarization. Your OS may block them. You can [run from source](#run-from-source) with Node.js.

## Connect your plans

Choose **Full view → Connections → Connect all**. LimitDeck finds every supported AI tool that is signed in on the computer and connects it, with no other steps. Tools that are not on the computer stay hidden. If Claude or ChatGPT is not signed in yet, choose **Connect → Sign in with browser** and approve the sign-in in your normal browser. If the tool has no command-line copy on this computer, LimitDeck opens the usage page in your normal browser: copy the page and choose **Paste usage text**. For OpenCode Go, paste an API key instead.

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

## Meet the cat

<table>
<tr>
<td width="50%" valign="top"><img alt="The cat purrs and hearts float up while the pointer strokes it" width="400" src="docs/cat/stroke.gif"><br><b>Stroke it.</b> Move the mouse over the cat. It purrs and hearts float up.</td>
<td width="50%" valign="top"><img alt="A pixel fish goes to the cat, and the cat eats it" width="400" src="docs/cat/feed.gif"><br><b>Feed it.</b> Tap the fish or press <b>T</b>.</td>
</tr>
<tr>
<td width="50%" valign="top"><img alt="The cat runs after a ball of yarn" width="400" src="docs/cat/yarn.gif"><br><b>Play.</b> Tap the yarn or press <b>Y</b> to start a chase.</td>
<td width="50%" valign="top"><img alt="The cat comments on two usage bars in a speech bubble" width="400" src="docs/cat/talk.gif"><br><b>Ask it.</b> Point at a bar. A paw marks the level and the cat tells you how much is left.</td>
</tr>
</table>

The row of hearts shows how loved your cat feels. Hearts fade slowly, so come back to play.

Tap the cat for a trick. At rest it does some on its own, and it looks worried when your first plan has 15% or less left.

<table>
<tr>
<td align="center"><img alt="The cat waves a paw and says mew" width="210" src="docs/cat/wave.gif"><br>Wave</td>
<td align="center"><img alt="The cat sneezes" width="210" src="docs/cat/sneeze.gif"><br>Sneeze</td>
<td align="center"><img alt="The cat drops into a play bow" width="210" src="docs/cat/bow.gif"><br>Play bow</td>
</tr>
<tr>
<td align="center"><img alt="The cat yawns" width="210" src="docs/cat/yawn.gif"><br>Yawn</td>
<td align="center"><img alt="The cat watches a butterfly" width="210" src="docs/cat/flutter.gif"><br>Butterfly</td>
<td align="center"><img alt="The cat flattens its ears and sweats" width="210" src="docs/cat/worry.gif"><br>Low on usage</td>
</tr>
</table>

Press **C** for the full view. The cat naps on its edge while you read.

<img alt="Full view with all plans, the sessions tab and the small cat on the bottom edge" width="600" src="docs/cat/full.gif">

| Key | Action | Key | Action |
| :---: | --- | :---: | --- |
| **C** | Pet view or full view | **R** | Check usage again |
| **T** | Give a fish | **S** | Settings |
| **Y** | Throw the yarn | **Esc** | Fold up |

In **Settings** you can give your cat a name and turn off **Cat talks** for a quiet cat. If your device asks for reduced motion, the cat stays still.

## Use it on your phone

1. Connect the phone to the same Wi-Fi as the computer. Turn off any VPN on the phone.
2. On the computer choose **Phone → Show the QR code** and scan the code with the phone’s camera. LimitDeck says when the phone is connected.
3. Keep the page on the Home Screen. On iPhone, in Safari: **Share → Add to Home Screen**. On Android, in Chrome: **⋮ → Add to Home screen**.

If the page does not open, choose **The page does not open** under the QR code. The usual causes are a guest Wi-Fi, mobile data, a VPN or the Windows firewall.

## Extra: an iPhone Home Screen widget

The QR immediately opens a read-only dashboard in Safari. For a Home Screen widget, [iOS requires a manual Add Widget step](https://support.apple.com/en-us/118610).

1. Install [Scriptable](https://apps.apple.com/app/scriptable/id1405459188) and open **LimitDeck-WiFi.scriptable** from the release or the QR dashboard in Scriptable. Keep the name **LimitDeck WiFi**.
2. Scan the computer’s QR in Camera. In **Extra: a widget on the iPhone Home Screen**, tap **Pair Scriptable**. Allow local network access when prompted.
3. Hold an empty area of the Home Screen and choose **Edit → Add Widget → Scriptable**. Edit that widget and select **LimitDeck WiFi**.

Each size shows all your plans. A larger size shows more detail. iOS does not let a widget scroll, so tap the widget to open the phone page with the full list. To swipe up and down between plans, add one widget of the same size for each plan and set **Edit Widget → Parameter** to 1, 2, 3 or to a name such as claude. Then drag the widgets onto each other to make a stack.

If your widget shows only one plan, it is an older version. Delete **LimitDeck WiFi** in Scriptable, then do steps 1 and 3 again. The pairing stays.

Keep the computer awake with LimitDeck running. iOS controls widget refresh times. If you change networks or the computer’s IP address changes, show a new QR and pair again. You can also build the [native WidgetKit companion](ios/README.md) with Xcode or use [Scriptable via iCloud](docs/advanced.md#optional-mac-and-icloud-setup) on Mac.

## Privacy

The desktop dashboard listens on loopback by default. Wi-Fi sharing is opt-in. A separate listener on the selected private address serves a viewer and an AES-256-GCM encrypted summary. The QR contains the decryption key. **Keep the QR and URL private.** Choose **Stop sharing with phones** to invalidate the connection. The Safari viewer loads over HTTP, so use a trusted network. See the [security notes](SECURITY.md) for details.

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
| `npm run build:phone` | Generate the phone viewer, local QR renderer and Scriptable widgets |

Build outputs go in `dist/`. Read the [user guide](docs/advanced.md) for shortcuts, CLI setup, SwiftBar and optional Tailscale access.

## License

[MIT](LICENSE). Bundled fonts, icons, libraries and runtimes retain their respective [licenses](licenses). LimitDeck is independent of the providers whose usage it displays.
