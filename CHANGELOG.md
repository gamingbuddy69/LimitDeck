# Changelog

## Unreleased

- All motion on Windows is smooth now. The plans unfold, the views and dialogs change and the card moves at the full frame rate of your screen. LimitDeck draws its card in one clear window that never changes its size, and clicks beside the card reach the program below it.
- The iPhone widget shows all your plans in each size, also Gemini, Copilot, Cursor and DeepSeek. Before, the small and medium sizes showed one plan. Tap the widget to open the full list. Your phone keeps the old widget until you [download it again](README.md#extra-an-iphone-home-screen-widget).
- The widget for Tailscale also shows all your plans in each size. It is now built from the same template as the other iPhone widgets, so its file moved from the main folder to **dist/LimitDeck-Tailscale.scriptable**. A widget that is already on your phone continues to work. To see all plans, [get the new file](docs/advanced.md#optional-private-browser-sharing-for-windows-and-iphone).
- The phone page also shows Gemini, Copilot, Cursor and DeepSeek.
- On a Mac, **Update the widget** replaces an older LimitDeck widget in Scriptable.
- After an update, **Start on Windows.cmd** and **Start on Mac.command** also build the new phone page and widget. Before, the phone kept the version from the first start.
- LimitDeck on Windows tells you when an older LimitDeck still runs in the background. The local server now also stops when the Task Manager ends the app.
- **Connect** now uses your normal browser. The built-in LimitDeck window is only an extra option under **Other ways to connect**.
- OpenCode Go works with the `OPENCODE_API_KEY` that OpenCode itself uses. You can also paste a key in LimitDeck.
- **Phone** replaces **Devices**: one button shows the QR code, and LimitDeck tells you when the phone arrives or what to check when it does not.
- The phone page works on iPhone and Android and shows how to keep it on the Home Screen of each.
- The dashboard buttons of Gemini, Copilot, Cursor and DeepSeek now open in the Windows app.
- The cat now talks in small pixel speech bubbles: it greets you, comments on the bar you point at and welcomes each new tool. Turn this off with **Settings → Cat talks**.
- Stroke the cat with the mouse for hearts, or give it a fish (**T**). A row of hearts shows how loved it feels.
- The cat also naps on the edge of the full view. It wakes when you move and reacts to a tap.
- Usage bars fill smoothly, a paw marks the bar you point at, and buttons, tabs and switches have pixel details. All of this respects reduced motion.
- **Sign in with browser** connects Claude and ChatGPT with one click in your normal browser.
- Claude now works with only the Claude desktop app: LimitDeck finds the Claude Code copy inside it on Windows and reads plan usage from Claude Code itself. The terminal status line is now a fallback.
- Fixed OpenCode detection. Current OpenCode versions have no JSON sign-in list, so LimitDeck reads the sign-in file and uses the saved Go key.
- On Windows, LimitDeck no longer starts app aliases, where `claude` can open the Claude desktop app.
- The widget appears at once and shows each tool as soon as its check ends. Before, it waited for the slowest tool.
- Focusing the widget no longer restarts every command-line tool, and hidden sign-in pages close between checks.
- Google, Apple and Microsoft buttons in the Windows sign-in window can open their own window.
- Added Gemini CLI, GitHub Copilot, Cursor and DeepSeek API. **Connect all** finds and connects every signed-in AI tool; tools that are not installed stay hidden.
- Start on Windows.cmd now opens the tray widget instead of the browser.
- A damaged `manual.json` no longer stops LimitDeck from starting, and readings are now saved in one step.
- The controls under the cat stay inside the card in the browser version.
- The Windows app no longer misses the first window size from the page.
- Fixed the macOS build: `lipo -verify_arch` now gets the helper path before the architecture list.
- Added a **Cat name** setting. The cat accepts any name up to 32 characters, emoji included.
- Added five cat animations: sneeze and play bow join the tap tricks; the cat yawns and watches a butterfly at rest; it looks worried when the first plan has 15% or less left.

## 1.4.1

- Fixed macOS packaging by combining the Intel and Apple silicon Node runtimes in a universal executable. The build verifies the signed bundle before packaging.
- Added a GitHub Actions workflow that builds desktop downloads from a tagged commit, checks the archives and prepares a release with checksums.

## 1.4.0

- Added the Windows tray app with a current-user installer, a portable build, optional startup at sign-in and explicit Quit.
- Added account-free local Wi-Fi pairing for Windows and macOS, a read-only phone dashboard, a Scriptable widget and an iOS 17 WidgetKit project.
- Added **Connect** for ChatGPT via Codex alongside Claude and OpenCode Go. Usage-page readers resume on launch and mark older readings as cached.
- Added pairing revocation, local privacy controls, build scripts and automated tests.

The desktop packages are experimental. The Windows installer is unsigned. The Mac app has an ad-hoc signature and has not been notarized. The iOS project needs developer signing for installation. Apple controls Home Screen placement and refresh timing.
