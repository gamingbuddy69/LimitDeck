# LimitDeck user guide

[Start here](../README.md) for desktop downloads and account-free pairing.

## Optional Mac and iCloud setup

1. Download **LimitDeck-Mac.zip** for macOS 13 or later. Unzip it, open **LimitDeck** and click **Install**. It copies itself to your user Applications folder. The universal app includes its runtime and works with the existing CLI sign-ins described below. No separate Node installation is required for this build. This development build is ad hoc signed and lacks Apple notarization. macOS may block the first launch.
2. For an iPhone widget, use iCloud Drive on both devices with the same Apple Account. Open **Phone → iPhone widget through iCloud** in LimitDeck, scan the QR code to install Scriptable, open it on the phone and click **Install iPhone widget** on the Mac.
3. On the iPhone Home Screen, hold an empty area, tap **Edit → Add Widget → Scriptable** and add a widget. Hold that widget, choose **Edit Widget → Script** and select **LimitDeck**. Each size shows all plans, and a tap opens a large view. To show only one plan, set the widget Parameter to its number or its name, such as 2 or claude. After an update of LimitDeck, choose **Update the widget** in the same dialog on the Mac to get the new version.

Keep the Mac app running for automatic refreshes. The Mac updates the iCloud snapshot every five minutes. The widget requests an update every 15 minutes and iOS controls the actual timing. This setup needs no Tailscale or pairing link. Only after you choose Install does LimitDeck add the Scriptable widget and a summary of usage, counts, plan names, account balances, reset dates and refresh times to your iCloud Drive. **Stop sync** stops future uploads and leaves the last files in your Scriptable folder. The animated cat runs in the Mac app. iOS widgets display a still snapshot.

The Wi-Fi QR option in [the quick start](../README.md) works independently of iCloud.

## Pet view

LimitDeck opens with one plan. The cat sleeps above its meters. Hover over the cat or readings to wake it and see the other plans. Move away to fold them back up. On a touchscreen, tap the cat or plan to toggle and tap outside to close. Select a second plan to put it first. Your browser remembers this choice. In Automatic mode the first connection with readings appears first. If a pinned provider disappears, the widget switches to another available provider. A single plan expands to show its details.

Stroke the cat with the mouse for hearts, or tap the fish or press **T** to feed it. The row of hearts shows how loved the cat feels. It loses one heart every three hours. Point at a bar and the cat comments on it. Set a name in **Settings → Cat name**, and turn the speech bubbles off with **Settings → Cat talks**.

Tap the cat a few times to see it knead with hearts, wave a paw, hop, sneeze and drop into a play bow. Tap the ball of yarn or press **Y** to start a chase. When awake, the cat follows the mouse with its eyes. At rest it twitches an ear, flicks its tail, washes a paw, yawns and sometimes watches a butterfly. When the first plan has 15% or less left, the cat flattens its ears and sweats. The animations run in the browser and floating window. The iPhone Home Screen widget shows a still cat.

Press **C** or choose **full view** to open the full dashboard. **C** returns to the cat. In pet view use **↑** or **↓** to browse, **Enter** to select, and **Esc** to fold up. The numbers in parentheses show the time until each reset. Enable local reset times in settings if you prefer. The pet respects your device’s reduced motion setting.

## Browser version on Mac or Windows

1. Install [Node.js](https://nodejs.org/) 22.13 or newer. Extract the whole ZIP into a permanent folder. Keep the files together.
2. Open **Start on Mac.command** or **Start on Windows.cmd**. On Windows the launcher opens the tray widget instead; the first start downloads Electron once. If your system blocks a downloaded launcher, open Terminal or PowerShell in the extracted folder and run the command below. Leave the window open. Stop with Control+C.

   ```sh
   npm ci
   npm start
   ```

3. Open [the dashboard](http://127.0.0.1:4731/) in a desktop Chrome or Edge tab. LimitDeck checks for signed-in providers on launch. Open **Connections** to see what was detected, finish the one-time Claude setup or check again. Leave the browser open for automatic updates. If updating an existing installation, replace all program files and keep your private .env file. Remove old manual readings in Connections to resume automatic readings.
4. Click **f float** or press **F**. Keep the original tab open. Move the floating window by dragging its title bar. It shows one plan and reveals other connections on hover. Short windows show the five-hour readings side by side with each plan name. Press **C** for pet or full view and **R** to refresh. Use **←** and **→** to switch tabs, **S** for settings and **Esc** to close dialogs. Settings lets you change the polling interval and show local reset times. Browser support for always-on-top windows varies.
5. Optional on Mac with [SwiftBar](https://swiftbar.app/) installed, copy **LimitDeck.5m.sh** to its plugins directory. If needed, run `chmod +x LimitDeck.5m.sh`. It needs Node on PATH and checks the local host every five minutes. The menu bar displays one plan. Click it to see all connections. To choose a plan, set LIMITDECK_PLAN to codex, claude or go in the SwiftBar plugin environment.

The hosted preview starts with **Demo data**. Entries there stay in that browser, separate from the local app. The local app starts with personal data and shows missing readings as unavailable. A reset that has passed is shown as due until a new reading arrives. The displayed check time is when the browser contacted the host. Each provider shows its own reading age. The host caches checks for 30 seconds.

## Desktop app and browser connections

Quit an older copy before opening LimitDeck 1.4. Choose **Update** if it finds an existing copy in your user Applications folder. Hover over the cat or click **All providers**. A provider without a reading has a **Connect** row. If a provider already shows a plan but lacks limits, open **Full view → Connections** and select it.

**Connect** uses your normal browser. As an extra option for Codex, Claude and OpenCode, choose **Other ways to connect → Use the LimitDeck window** in the provider dialog. This opens the provider site in a separate desktop window with its own sign-in session. Go to **Codex → Settings → Usage** for ChatGPT, **Settings → Usage** in Claude or **Go subscription** in OpenCode. When recognized, the window closes and the widget checks again every five minutes. These page readers are experimental. They depend on English limit labels and percentages. They can miss a reading if the layout changes, and some sign-in methods block embedded browsers.

The app uses an isolated browser script to read the usage page. Only numeric tier, percentage and relative reset fields pass to the widget. The embedded browser manages its own sign-in session. The app remembers the usage page location without query parameters so it can resume on launch. **Stop page sync** removes that saved location and the page reading. It does not sign you out of the provider. Readings older than 12 minutes show as cached.

If sign-in is unavailable, copy the limit labels and percentages from your regular browser or desktop app. Use **Paste usage text** and check the calculated percentages before saving. Only the parsed readings are saved. This is a one-time snapshot. Avoid including personal details. Page and pasted readings take precedence over CLI readings until removed. Session counts still come from local development tools.

## Automatic discovery

Use the same computer, operating system account and terminal environment that runs your provider apps. The launchers check common installation paths. If a provider is missing, open the terminal where its CLI works and run LimitDeck there. On Windows, software installed only inside WSL is separate from the native Windows environment.

The local dashboard checks on startup, when focus returns after more than a minute, and every five minutes by default. Press **R** or choose **Check again** on the host to request a new scan. The host reads the active account of each supported CLI. A browser login alone is invisible to this app. It does not search browser cookies. For Gemini CLI, GitHub Copilot, Cursor and OpenCode it uses the sign-in that the tool already saved on this computer (for Copilot, through `gh auth token`). It sends each sign-in only to that tool’s own service and never to the dashboard page or a paired phone. A provider may report a connection without a tier or without usage. The app leaves unknown tiers unlabeled and missing readings unavailable.

The host supplies plan names and readings to your paired devices. The preview uses sample plans and cannot scan your computer. Sign in directly through the provider's tools on the host. Never enter a provider key into the preview.

**Optional manual fallback.** In Connections, select the provider and choose **Enter manually**. Enter percentages left. A manual entry takes priority until you select **Remove manual readings**. Manual daily session counts are optional.

## Connect each provider on your host

### ChatGPT through Codex

Install the [Codex CLI](https://developers.openai.com/codex/cli/), run `codex login` with ChatGPT and verify `codex --version` works from the terminal you use to start LimitDeck. The [Codex app server](https://developers.openai.com/codex/app-server/) reports the active account and quota through `account/read` and `account/rateLimits/read`. For example, a Business workspace and a Plus account can have different tier labels. It reads five-hour and weekly Codex windows when supplied. These readings do not measure ordinary ChatGPT conversations, separate model limits or API credits. On Windows, run Codex and LimitDeck under the same user and OS environment.

### Claude through Claude Code

Choose **Connections → Claude → Sign in with browser**, or run `claude auth login`. On Windows and Mac, LimitDeck also finds the Claude Code copy that the Claude desktop app installs when you open its **Code** tab. LimitDeck reads the subscription type from [Claude Code](https://code.claude.com/docs/en/cli-reference) using `claude auth status`. Pro, Max and other known tiers appear when reported. It then runs `claude -p "/usage"` at most once every two minutes. Claude Code answers this command itself, without a model request, and no session file is kept.

**Fallback for versions that do not print plan usage.** LimitDeck turns on a status line once, if you have no custom one, and respects its removal. You can also select **Enable usage** under **Connections → Claude → Command-line setup**, or run this command in the LimitDeck folder.

```sh
node claude.mjs install
```

Restart Claude Code and send a message. The [Claude Code status line](https://code.claude.com/docs/en/statusline) supplies five-hour and seven-day percentages after activity. The collector saves only those numbers, reset times and the reading time. After switching accounts, send a new message to update the snapshot. The status line does not identify the account, so an old reading can persist across a host restart. If you use Claude in another app, this snapshot may be old until Claude Code receives another update.

The installer adds a statusLine command to your user Claude settings. It leaves an existing custom status line untouched. If you already have one, use its script to pass a copy of the original status JSON via stdin to `node "/absolute/path/to/LimitDeck/claude.mjs"` and discard that command’s stdout. In Bash with the raw status JSON in a variable named input, add `printf '%s' "$input" | node "/absolute/path/to/LimitDeck/claude.mjs" >/dev/null` to your existing script. Substitute your path. Run `node claude.mjs remove` before moving or deleting an installed copy.

### OpenCode Go and Console

Use `/connect` in [OpenCode](https://opencode.ai/docs/providers) to sign in to OpenCode. LimitDeck reads the names of linked providers from OpenCode’s sign-in file, `~/.local/share/opencode/auth.json`, and uses only a saved OpenCode key, only with opencode.ai. For versions with a JSON command it also uses `opencode auth list --format json`. It shows integration names only. A linked AI provider can be a pay-as-you-go connection with no subscription quota.

With a compatible OpenCode CLI, LimitDeck asks the local service for [workspace limits](https://github.com/anomalyco/opencode/blob/dev/packages/protocol/src/groups/usage.ts) through `opencode api GET /api/experimental/usage/limits`. This can start the OpenCode background service. The endpoint is experimental. It supplies Go allowance windows and may also supply a monthly Console budget. Budget shows the lowest percentage remaining across all-service budgets, including shared ones. Model-specific budgets are excluded. A Zen connection alone provides no verified Go allowance or prepaid balance.

**API key for Go.** LimitDeck uses the first key that it finds: OPENCODE_GO_API_KEY, a key pasted in **Connections → OpenCode**, the key in OpenCode’s sign-in file, then OPENCODE_API_KEY. A pasted key stays in `.limitdeck/keys.json` on this computer. To use the .env file instead: If your CLI lacks these commands, update OpenCode or use a Go API key. When specified, the key takes priority over the CLI for Go readings and the app skips the workspace budget lookup. Copy **.env.example** to **.env** in this folder. On Mac press Command+Shift+period in Finder to show hidden files. Alternatively, from the folder run `cp .env.example .env` on Mac or `Copy-Item .env.example .env` in PowerShell. Set OPENCODE_GO_API_KEY to your own Go API key from the [OpenCode Console](https://opencode.ai/console). Save as plain text and restart the launcher. The server sends the key to the [Go usage endpoint](https://opencode.ai/docs/console/go/) to read five-hour, weekly and monthly usage. Protect .env like a password. Do not share it or enter keys into the preview.

### What counts as a session

**Sessions** counts local activity that started today, using midnight on the host. Codex and Claude Code use the creation times of local session files, without reading conversation text. Imports and copies can change those timestamps. OpenCode counts top-level sessions in the local SQLite session table across models and providers. Set OPENCODE_DB in .env if the database is elsewhere. Missing history appears as unavailable. These are estimates of sessions started on the host, separate from plan percentages. This version does not merge histories across computers or estimate how many more prompts fit into a quota. Manual daily counts override local counts until the day changes.

## Optional private browser sharing for Windows and iPhone

The dashboard is loopback-only by default. The Wi-Fi QR option uses a separate read-only listener. To share privately, keep your host online and awake. These steps assume the host has no existing Tailscale Serve site on HTTPS port 443. Check `tailscale serve status` first and keep existing services intact.

1. Install [Tailscale](https://tailscale.com/download) on the host and receiving devices. Sign in to your private network. On the host, use [Tailscale Serve](https://tailscale.com/docs/reference/tailscale-cli/serve) to expose port 4731 only to your network. Follow any HTTPS setup prompt.

   ```sh
   tailscale serve --bg 4731
   ```

2. In .env add `LIMITDECK_SHARE=https://your-computer.your-tailnet.ts.net` using the actual HTTPS address from Serve. Omit the trailing slash. Restart LimitDeck. Keep the printed pairing link private. It grants read-only access to the dashboard, including session times.
3. Open the full pairing link in Safari on the iPhone and Chrome or Edge on your other computer. The link stores a pairing key in that browser and removes it from the address bar. The floating view is available in supported desktop browsers. Use the host directly to change readings.
4. For an iPhone Home Screen widget, install [Scriptable](https://scriptable.app/). Each start of LimitDeck puts the current **LimitDeck-Tailscale.scriptable** in the **dist** folder. The release also has this file. AirDrop it to the phone or transfer it through Files, then open it with Scriptable. The script has the name **LimitDeck**. Keep this name. If import is unavailable, create a script named LimitDeck, paste the contents of **dist/LimitDeck-Tailscale.js**, and save. Run the script in Scriptable, paste the full private pairing link and select **Connect**. It stores the link in the iOS Keychain.
5. Long-press the Home Screen, choose **Edit → Add Widget → Scriptable**, and add a widget of any size. Long-press the widget, select **Edit Widget** and set Script to **LimitDeck**. Each size shows all plans. A larger size shows more detail. To show only one plan, set the widget Parameter to its number or its name, such as 2 or claude. Tap to see all connections in the full dashboard in your paired browser. The Home Screen widget is static between iOS updates. The widget requests updates every 15 minutes. iOS decides when to refresh. An asterisk flags a reading that is more than an hour old or that the last check did not renew. A displayed snapshot can stay on screen between refreshes.

   If your small or medium widget shows only one plan and you did not set a Parameter, it is an older version. It continues to work. To update it, delete **LimitDeck** in Scriptable, then do steps 4 and 5 again. The pairing stays, so you do not need the link again. The older Parameter names codex and go also stay valid.

6. To disconnect, remove LIMITDECK_SHARE from .env and restart. If you configured Serve solely for this widget, disable that route with `tailscale serve --https=443 off`. To revoke pairing links before enabling sharing again, stop the server and delete the **pairing-key** file inside your user home’s **.limitdeck** directory. The next sharing session creates a new key.

## Local data and checks

The host stores manual readings, a Claude snapshot and an optional pairing key in **.limitdeck** under the current user’s home folder. Anyone able to access your local server directly can read your usage. Keep loopback access private and avoid public tunnels. The host never sends provider credentials or transcript text to the widget. It uses no third-party analytics or remote fonts. See **licenses** for JetBrains Mono, Lucide and LobeHub icons. Provider names and marks belong to their owners.

Run `npm test` for deterministic adapter and settings tests. Run `node server.mjs --preview` for a sample-only server on port 3000 without local collectors. The optional preview download uses LimitDeck.zip from the parent directory.
